import { randomUUID } from "crypto";
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import {
  availabilityReplies,
  calendarEntries,
  capacityExceptions,
  dayLeaves,
  meetingAttendees,
  meetingCandidateSlots,
  meetingLoads,
  meetings,
  members,
  notifications,
} from "../db/schema";
import { mergeConflicts, rankSlots, type SlotReply } from "../domain/meeting-rank";
import { transitionMeeting } from "../domain/meeting-state";
import { DURATIONS, generateSlots, rangesOverlap } from "../domain/slots";
import { addDays, isCivilDate, isWeekday, weekStartOf } from "../domain/weeks";
import { deliverEmail, insertNotices, type Notice } from "../notify";
import { clearMeetingCalendar, placeMeetingOnCalendars, WORK_CATEGORIES } from "./calendar";

const meetingSchema = z.object({
  category: z.enum(WORK_CATEGORIES, { message: "업무 구분을 고르세요." }),
  title: z.string().trim().min(1, "제목을 입력하세요."),
  agenda: z.string(),
  durationMinutes: z.number().refine((value) => (DURATIONS as readonly number[]).includes(value), "소요 시간을 고르세요."),
  windowStartDate: z.string().refine(isCivilDate, "창 시작일이 올바르지 않습니다."),
  windowEndDate: z.string().refine(isCivilDate, "창 종료일이 올바르지 않습니다."),
  dayStartMinute: z.number().int().min(0).max(24 * 60),
  dayEndMinute: z.number().int().min(0).max(24 * 60),
  replyDeadline: z.string().nullable(),
  autoConfirm: z.boolean(),
  attendees: z.array(z.object({ memberId: z.string(), role: z.enum(["required", "optional"]) })),
});

export type MeetingInput = z.infer<typeof meetingSchema>;

function daySpan(start: string, end: string) {
  const a = new Date(`${start}T00:00:00Z`).getTime();
  const b = new Date(`${end}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function parseMeeting(input: MeetingInput) {
  const parsed = meetingSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "입력을 확인하세요." };
  const value = parsed.data;
  if (value.windowEndDate < value.windowStartDate) return { ok: false as const, error: "창 종료일이 시작일보다 앞섭니다." };
  if (daySpan(value.windowStartDate, value.windowEndDate) > 31) {
    return { ok: false as const, error: "후보 창은 31일을 넘길 수 없습니다." };
  }
  if (value.dayStartMinute % 30 !== 0 || value.dayEndMinute % 30 !== 0) {
    return { ok: false as const, error: "시간은 30분 단위로 고르세요." };
  }
  if (value.dayEndMinute - value.dayStartMinute < value.durationMinutes) {
    return { ok: false as const, error: "업무 시간 안에 소요 시간이 들어가지 않습니다." };
  }
  const seen = new Set<string>();
  for (const attendee of value.attendees) {
    if (seen.has(attendee.memberId)) return { ok: false as const, error: "참석자가 중복되었습니다." };
    seen.add(attendee.memberId);
  }
  return { ok: true as const, value };
}

function slotsOf(meeting: {
  id: string;
  windowStartDate: string;
  windowEndDate: string;
  dayStartMinute: number;
  dayEndMinute: number;
  durationMinutes: number;
}) {
  const chosen = getDb()
    .select()
    .from(meetingCandidateSlots)
    .where(eq(meetingCandidateSlots.meetingId, meeting.id))
    .all()
    .map((row) => row.slotStart)
    .sort();
  if (chosen.length > 0) return chosen;
  return generateSlots(meeting);
}

function existingConflicts(meetingId: string, attendeeIds: string[], slots: string[], duration: number) {
  const db = getDb();
  const scheduled = db
    .select()
    .from(meetings)
    .where(and(eq(meetings.status, "scheduled"), ne(meetings.id, meetingId)))
    .all();
  if (scheduled.length === 0 || attendeeIds.length === 0) return [];
  const attendance = db
    .select()
    .from(meetingAttendees)
    .where(inArray(meetingAttendees.meetingId, scheduled.map((row) => row.id)))
    .all();
  const conflicts: { memberId: string; slotStart: string }[] = [];
  for (const slot of slots) {
    for (const memberId of attendeeIds) {
      const busy = scheduled.some((meeting) => {
        if (!meeting.decidedSlotStart) return false;
        const attends = attendance.some((row) => row.meetingId === meeting.id && row.memberId === memberId);
        return attends && rangesOverlap(slot, duration, meeting.decidedSlotStart, meeting.durationMinutes);
      });
      if (busy) conflicts.push({ memberId, slotStart: slot });
    }
  }
  return conflicts;
}

function noticeRows(
  recipientIds: string[],
  kind: Notice["kind"],
  title: string,
  body: string,
  href: string,
): Notice[] {
  const db = getDb();
  const people = recipientIds.length
    ? db.select().from(members).where(inArray(members.id, recipientIds)).all()
    : [];
  const byId = new Map(people.map((person) => [person.id, person]));
  return recipientIds.map((id) => ({
    recipientId: id,
    email: byId.get(id)?.email ?? null,
    kind,
    title,
    body,
    href,
  }));
}

const MEETING_DAY_START = 7 * 60;
const MEETING_START_LATEST = 21 * 60;
const MEETING_DAY_END = 24 * 60;
const HALF_DAY_SPLIT = 13 * 60 + 30;
const HALF2_END = 18 * 60;

export type PreferredDay = { date: string; open?: number; close?: number };

export function parsePreferredDays(value: string): PreferredDay[] {
  const rows = new Map<string, PreferredDay>();
  for (const part of value.split(",").map((item) => item.trim()).filter(Boolean)) {
    const [date, span] = part.split("@");
    if (!isCivilDate(date) || !isWeekday(date)) continue;
    if (!span) {
      rows.set(date, { date });
      continue;
    }
    const [openText, closeText] = span.split("-");
    const open = Number(openText);
    const close = Number(closeText);
    rows.set(date, {
      date,
      open: Number.isInteger(open) ? open : undefined,
      close: Number.isInteger(close) ? close : undefined,
    });
  }
  return [...rows.values()].sort((left, right) => left.date.localeCompare(right.date));
}

export function encodePreferredDays(days: PreferredDay[]) {
  return [...days]
    .sort((left, right) => left.date.localeCompare(right.date))
    .map((day) => (day.open !== undefined && day.close !== undefined ? `${day.date}@${day.open}-${day.close}` : day.date))
    .join(",");
}

export function possibleMeetingSlots(
  memberIds: string[],
  startDate: string,
  endDate: string,
  durationMinutes: number,
  dayWindow?: { start: number; end: number } | { date: string; start: number; end: number }[],
) {
  const perDay = Array.isArray(dayWindow) ? new Map(dayWindow.map((row) => [row.date, row])) : null;
  const single = Array.isArray(dayWindow) ? undefined : dayWindow;
  const dayStart = single?.start ?? MEETING_DAY_START;
  const dayEnd = single?.end ?? MEETING_DAY_END;
  if (memberIds.length === 0 || !isCivilDate(startDate) || !isCivilDate(endDate) || endDate < startDate || durationMinutes <= 0) return [];
  if (!perDay && (dayStart < MEETING_DAY_START || dayStart > MEETING_START_LATEST || dayEnd > MEETING_DAY_END || dayEnd - dayStart < durationMinutes || dayStart % 30 !== 0 || dayEnd % 30 !== 0)) {
    return [];
  }
  const db = getDb();
  const entries = db
    .select()
    .from(calendarEntries)
    .where(and(inArray(calendarEntries.memberId, memberIds), gte(calendarEntries.date, startDate), lte(calendarEntries.date, endDate)))
    .all();
  const leaves = db
    .select()
    .from(dayLeaves)
    .where(and(inArray(dayLeaves.memberId, memberIds), gte(dayLeaves.date, startDate), lte(dayLeaves.date, endDate)))
    .all();
  const weeks = new Set<string>();
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) weeks.add(weekStartOf(date));
  const exceptions = db
    .select()
    .from(capacityExceptions)
    .where(
      and(
        inArray(capacityExceptions.memberId, memberIds),
        inArray(capacityExceptions.weekStart, [...weeks]),
        eq(capacityExceptions.reason, "leave"),
      ),
    )
    .all();
  const scheduled = db
    .select()
    .from(meetings)
    .where(eq(meetings.status, "scheduled"))
    .all()
    .filter((meeting) => {
      const date = meeting.decidedSlotStart?.slice(0, 10);
      return Boolean(date && date >= startDate && date <= endDate);
    });
  const attendance = scheduled.length
    ? db
        .select()
        .from(meetingAttendees)
        .where(
          and(
            inArray(meetingAttendees.meetingId, scheduled.map((meeting) => meeting.id)),
            inArray(meetingAttendees.memberId, memberIds),
          ),
        )
        .all()
    : [];
  const busy = new Map<string, [number, number][]>();
  const block = (memberId: string, date: string, start: number, end: number) => {
    const key = `${memberId}|${date}`;
    const rows = busy.get(key) ?? [];
    rows.push([start, end]);
    busy.set(key, rows);
  };
  for (const entry of entries) block(entry.memberId, entry.date, entry.startMinute, entry.endMinute);
  for (const leave of leaves) {
    if (leave.kind === "annual") block(leave.memberId, leave.date, MEETING_DAY_START, MEETING_DAY_END);
    if (leave.kind === "half1") block(leave.memberId, leave.date, MEETING_DAY_START, HALF_DAY_SPLIT);
    if (leave.kind === "half2") block(leave.memberId, leave.date, HALF_DAY_SPLIT, HALF2_END);
  }
  for (const exception of exceptions) {
    for (let offset = 0; offset < 5; offset += 1) {
      const date = addDays(exception.weekStart, offset);
      if (date >= startDate && date <= endDate) block(exception.memberId, date, MEETING_DAY_START, MEETING_DAY_END);
    }
  }
  for (const meeting of scheduled) {
    if (!meeting.decidedSlotStart) continue;
    const date = meeting.decidedSlotStart.slice(0, 10);
    const clock = meeting.decidedSlotStart.slice(11, 16);
    const start = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
    const end = start + meeting.durationMinutes;
    for (const row of attendance) {
      if (row.meetingId === meeting.id) block(row.memberId, date, start, end);
    }
  }
  const slots: { date: string; minute: number }[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    if (!isWeekday(date)) continue;
    const chosen = perDay?.get(date);
    if (perDay && !chosen) continue;
    const start = chosen?.start ?? dayStart;
    const end = chosen?.end ?? dayEnd;
    if (start < MEETING_DAY_START || start > MEETING_START_LATEST || end > MEETING_DAY_END || end - start < durationMinutes || start % 30 !== 0 || end % 30 !== 0) continue;
    for (let minute = start; minute + durationMinutes <= end; minute += 30) {
      const slotEnd = minute + durationMinutes;
      const free = memberIds.every((memberId) => {
        const blocks = busy.get(`${memberId}|${date}`) ?? [];
        return blocks.every(([busyStart, busyEnd]) => slotEnd <= busyStart || minute >= busyEnd);
      });
      if (free) slots.push({ date, minute });
    }
  }
  return slots;
}

export function createMeeting(proposerId: string, input: MeetingInput & { slots?: string[] }) {
  const parsed = parseMeeting(input);
  if (!parsed.ok) return parsed;
  const id = randomUUID();
  getDb()
    .insert(meetings)
    .values({
      id,
      title: parsed.value.title,
      category: parsed.value.category,
      agenda: parsed.value.agenda,
      proposerId,
      status: "draft",
      durationMinutes: parsed.value.durationMinutes,
      windowStartDate: parsed.value.windowStartDate,
      windowEndDate: parsed.value.windowEndDate,
      dayStartMinute: parsed.value.dayStartMinute,
      dayEndMinute: parsed.value.dayEndMinute,
      replyDeadline: parsed.value.replyDeadline,
      autoConfirm: parsed.value.autoConfirm,
      decidedSlotStart: null,
      createdAt: new Date().toISOString(),
    })
    .run();
  for (const attendee of parsed.value.attendees) {
    getDb()
      .insert(meetingAttendees)
      .values({ id: randomUUID(), meetingId: id, memberId: attendee.memberId, role: attendee.role })
      .run();
  }
  const proposerAttends = parsed.value.attendees.some((row) => row.memberId === proposerId);
  for (const slotStart of [...new Set(input.slots ?? [])].sort()) {
    getDb().insert(meetingCandidateSlots).values({ meetingId: id, slotStart }).run();
    if (!proposerAttends) continue;
    getDb()
      .insert(availabilityReplies)
      .values({
        id: randomUUID(),
        meetingId: id,
        memberId: proposerId,
        slotStart,
        response: "available",
        reason: null,
      })
      .run();
  }
  return { ok: true as const, id };
}

export async function sendMeeting(id: string, actorId: string) {
  const db = getDb();
  const meeting = db.select().from(meetings).where(eq(meetings.id, id)).get();
  if (!meeting) return { ok: false as const, error: "미팅을 찾지 못했습니다." };
  if (meeting.proposerId !== actorId) return { ok: false as const, error: "제안자만 문의를 보낼 수 있습니다." };
  const next = transitionMeeting(meeting, "send");
  if ("error" in next) return { ok: false as const, error: next.error };
  const attendees = db.select().from(meetingAttendees).where(eq(meetingAttendees.meetingId, id)).all();
  if (!attendees.some((row) => row.role === "required")) {
    return { ok: false as const, error: "필수 참석자가 한 명은 있어야 합니다." };
  }
  const href = `/meetings/${id}`;
  const rows = noticeRows(
    attendees.map((row) => row.memberId).filter((memberId) => memberId !== meeting.proposerId),
    "meeting_invite",
    `가능 시간 확인: ${meeting.title}`,
    "확인에서 이 제안을 열고, 되는 시간을 여러 개 골라 주세요.",
    href,
  );
  db.transaction((tx) => {
    tx.update(meetings).set({ status: "collecting" }).where(eq(meetings.id, id)).run();
    insertNotices(tx, rows);
  });
  await deliverEmail(rows);
  return { ok: true as const };
}

function clockMinute(slotStart: string) {
  return Number(slotStart.slice(11, 13)) * 60 + Number(slotStart.slice(14, 16));
}

function commitSchedule(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  meeting: { id: string; title: string; durationMinutes: number; proposerId: string; category: string },
  slotStart: string,
  attendeeIds: string[],
) {
  tx.delete(meetingLoads).where(eq(meetingLoads.meetingId, meeting.id)).run();
  const weekStart = weekStartOf(slotStart.slice(0, 10));
  const hours = meeting.durationMinutes / 60;
  const startMinute = clockMinute(slotStart);
  placeMeetingOnCalendars(tx, {
    meetingId: meeting.id,
    attendeeIds,
    date: slotStart.slice(0, 10),
    startMinute,
    endMinute: startMinute + meeting.durationMinutes,
    category: meeting.category,
    title: meeting.title,
  });
  const recipients = new Set(attendeeIds);
  recipients.add(meeting.proposerId);
  for (const memberId of attendeeIds) {
    tx.insert(meetingLoads)
      .values({ id: randomUUID(), meetingId: meeting.id, memberId, weekStart, hours })
      .run();
  }
  tx.update(meetings)
    .set({ status: "scheduled", decidedSlotStart: slotStart })
    .where(eq(meetings.id, meeting.id))
    .run();
  const rows = noticeRows(
    [...recipients],
    "meeting_scheduled",
    `미팅 확정: ${meeting.title}`,
    `${slotStart.slice(0, 16).replace("T", " ")}에 확정되었습니다.`,
    `/meetings/${meeting.id}`,
  );
  insertNotices(tx, rows);
  return rows;
}

export async function saveReplies(
  meetingId: string,
  memberId: string,
  replies: { slotStart: string; response: "available" | "unavailable" }[],
) {
  const db = getDb();
  const meeting = db.select().from(meetings).where(eq(meetings.id, meetingId)).get();
  if (!meeting || meeting.status !== "collecting") return { ok: false as const, error: "회신할 수 없는 미팅입니다." };
  const attendees = db.select().from(meetingAttendees).where(eq(meetingAttendees.meetingId, meetingId)).all();
  if (!attendees.some((row) => row.memberId === memberId)) return { ok: false as const, error: "참석자만 회신할 수 있습니다." };
  const slots = slotsOf(meeting);
  const allowed = new Set(slots);
  const conflicts = existingConflicts(
    meetingId,
    attendees.map((row) => row.memberId),
    slots,
    meeting.durationMinutes,
  );
  const locked = new Set(conflicts.filter((row) => row.memberId === memberId).map((row) => row.slotStart));
  db.transaction((tx) => {
    tx.delete(availabilityReplies)
      .where(and(eq(availabilityReplies.meetingId, meetingId), eq(availabilityReplies.memberId, memberId)))
      .run();
    for (const reply of replies) {
      if (!allowed.has(reply.slotStart)) continue;
      if (locked.has(reply.slotStart)) {
        tx.insert(availabilityReplies)
          .values({
            id: randomUUID(),
            meetingId,
            memberId,
            slotStart: reply.slotStart,
            response: "unavailable",
            reason: "existing_meeting",
          })
          .run();
        continue;
      }
      tx.insert(availabilityReplies)
        .values({
          id: randomUUID(),
          meetingId,
          memberId,
          slotStart: reply.slotStart,
          response: reply.response,
          reason: null,
        })
        .run();
    }
    for (const slot of locked) {
      const already = replies.some((reply) => reply.slotStart === slot);
      if (already) continue;
      tx.insert(availabilityReplies)
        .values({
          id: randomUUID(),
          meetingId,
          memberId,
          slotStart: slot,
          response: "unavailable",
          reason: "existing_meeting",
        })
        .run();
    }
  });

  const stored = db.select().from(availabilityReplies).where(eq(availabilityReplies.meetingId, meetingId)).all();
  const merged = mergeConflicts(
    stored.map((row) => ({
      memberId: row.memberId,
      slotStart: row.slotStart,
      response: row.response,
      reason: row.reason === "existing_meeting" ? "existing_meeting" : null,
    })),
    conflicts,
  );
  const open = rankSlots(slots, attendees, merged).filter(
    (slot) => slot.requiredTotal > 0 && slot.requiredAvailable === slot.requiredTotal && !slot.blockedByExisting,
  );
  if (open.length === 1) {
    const notices = db.transaction((tx) =>
      commitSchedule(
        tx,
        meeting,
        open[0].slotStart,
        attendees.map((row) => row.memberId),
      ),
    );
    await deliverEmail(notices);
    return { ok: true as const, scheduled: true };
  }
  return { ok: true as const, scheduled: false };
}

export async function confirmMeeting(meetingId: string, actorId: string, slotStart: string, acknowledgeConflict: boolean) {
  const db = getDb();
  const meeting = db.select().from(meetings).where(eq(meetings.id, meetingId)).get();
  if (!meeting) return { ok: false as const, error: "미팅을 찾지 못했습니다." };
  if (meeting.proposerId !== actorId) return { ok: false as const, error: "제안자만 확정할 수 있습니다." };
  const next = transitionMeeting(meeting, "confirm", slotStart);
  if ("error" in next) return { ok: false as const, error: next.error };
  const slots = slotsOf(meeting);
  if (!slots.includes(slotStart)) return { ok: false as const, error: "후보에 없는 시간입니다." };
  const attendees = db.select().from(meetingAttendees).where(eq(meetingAttendees.meetingId, meetingId)).all();
  const conflicts = existingConflicts(
    meetingId,
    attendees.map((row) => row.memberId),
    [slotStart],
    meeting.durationMinutes,
  );
  if (conflicts.length > 0 && !acknowledgeConflict) return { ok: false as const, needAck: true };
  const notices = db.transaction((tx) =>
    commitSchedule(
      tx,
      meeting,
      slotStart,
      attendees.map((row) => row.memberId),
    ),
  );
  await deliverEmail(notices);
  return { ok: true as const };
}

export async function reopenMeeting(meetingId: string, actorId: string) {
  const db = getDb();
  const meeting = db.select().from(meetings).where(eq(meetings.id, meetingId)).get();
  if (!meeting) return { ok: false as const, error: "미팅을 찾지 못했습니다." };
  if (meeting.proposerId !== actorId) return { ok: false as const, error: "제안자만 재조정할 수 있습니다." };
  const next = transitionMeeting(meeting, "reopen");
  if ("error" in next) return { ok: false as const, error: next.error };
  const attendees = db.select().from(meetingAttendees).where(eq(meetingAttendees.meetingId, meetingId)).all();
  const recipients = [...new Set([...attendees.map((row) => row.memberId), meeting.proposerId])];
  const rows = noticeRows(recipients, "meeting_reopened", `미팅 재조정: ${meeting.title}`, "확정 시각이 해제되었습니다. 회신은 유지됩니다.", `/meetings/${meetingId}`);
  db.transaction((tx) => {
    tx.delete(meetingLoads).where(eq(meetingLoads.meetingId, meetingId)).run();
    clearMeetingCalendar(tx, meetingId);
    tx.update(meetings).set({ status: "collecting", decidedSlotStart: null }).where(eq(meetings.id, meetingId)).run();
    insertNotices(tx, rows);
  });
  await deliverEmail(rows);
  return { ok: true as const };
}

export async function cancelMeeting(meetingId: string, actorId: string) {
  const db = getDb();
  const meeting = db.select().from(meetings).where(eq(meetings.id, meetingId)).get();
  if (!meeting) return { ok: false as const, error: "미팅을 찾지 못했습니다." };
  if (meeting.proposerId !== actorId) return { ok: false as const, error: "제안자만 취소할 수 있습니다." };
  const next = transitionMeeting(meeting, "cancel");
  if ("error" in next) return { ok: false as const, error: next.error };
  const attendees = db.select().from(meetingAttendees).where(eq(meetingAttendees.meetingId, meetingId)).all();
  const recipients = [...new Set([...attendees.map((row) => row.memberId), meeting.proposerId])];
  const rows =
    meeting.status === "draft"
      ? []
      : noticeRows(recipients, "meeting_cancelled", `미팅 취소: ${meeting.title}`, "미팅이 취소되었습니다.", `/meetings/${meetingId}`);
  db.transaction((tx) => {
    if (next.clearLoads) tx.delete(meetingLoads).where(eq(meetingLoads.meetingId, meetingId)).run();
    clearMeetingCalendar(tx, meetingId);
    tx.update(meetings).set({ status: "cancelled", decidedSlotStart: null }).where(eq(meetings.id, meetingId)).run();
    insertNotices(tx, rows);
  });
  await deliverEmail(rows);
  return { ok: true as const };
}

function canSeeMeeting(actorId: string, meeting: { id: string; proposerId: string; status: string }, attendeeIds: string[]) {
  if (meeting.status === "draft") return meeting.proposerId === actorId;
  const actor = getDb().select().from(members).where(eq(members.id, actorId)).get();
  return actor?.role === "manager" || meeting.proposerId === actorId || attendeeIds.includes(actorId);
}

export function listMeetings(actorId: string) {
  const db = getDb();
  const attendeeRows = db.select().from(meetingAttendees).all();
  const byMeeting = new Map<string, string[]>();
  for (const row of attendeeRows) {
    const list = byMeeting.get(row.meetingId) ?? [];
    list.push(row.memberId);
    byMeeting.set(row.meetingId, list);
  }
  return db
    .select()
    .from(meetings)
    .all()
    .filter((row) => canSeeMeeting(actorId, row, byMeeting.get(row.id) ?? []))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getMeetingDetail(id: string, actorId: string) {
  const db = getDb();
  const meeting = db.select().from(meetings).where(eq(meetings.id, id)).get();
  if (!meeting) return null;
  const attendees = db.select().from(meetingAttendees).where(eq(meetingAttendees.meetingId, id)).all();
  if (!canSeeMeeting(actorId, meeting, attendees.map((row) => row.memberId))) return null;
  const people = db.select().from(members).all();
  const names = new Map(people.map((person) => [person.id, person.name]));
  const slots = meeting.status === "draft" ? [] : slotsOf(meeting);
  const stored = db.select().from(availabilityReplies).where(eq(availabilityReplies.meetingId, id)).all();
  const conflicts = existingConflicts(
    id,
    attendees.map((row) => row.memberId),
    slots,
    meeting.durationMinutes,
  );
  const replies: SlotReply[] = mergeConflicts(
    stored.map((row) => ({
      memberId: row.memberId,
      slotStart: row.slotStart,
      response: row.response as "available" | "unavailable",
      reason: row.reason === "existing_meeting" ? ("existing_meeting" as const) : null,
    })),
    conflicts,
  );
  const ranked = rankSlots(slots, attendees, replies);
  const requiredIds = attendees.filter((row) => row.role === "required").map((row) => row.memberId);
  const unanswered = requiredIds.filter(
    (memberId) => !stored.some((row) => row.memberId === memberId && row.reason !== "existing_meeting"),
  );
  const deadline = meeting.replyDeadline ? new Date(meeting.replyDeadline).getTime() : null;
  const now = Date.now();
  const deadlineState =
    deadline == null ? "none" : now > deadline ? "overdue" : deadline - now <= 24 * 60 * 60 * 1000 ? "soon" : "open";
  return {
    meeting,
    attendees: attendees.map((row) => ({ ...row, name: names.get(row.memberId) ?? row.memberId })),
    ranked,
    replies,
    conflicts,
    unanswered: unanswered.map((memberId) => names.get(memberId) ?? memberId),
    deadlineState,
    candidates: db
      .select()
      .from(meetingCandidateSlots)
      .where(eq(meetingCandidateSlots.meetingId, id))
      .all()
      .map((row) => row.slotStart)
      .sort(),
    isProposer: meeting.proposerId === actorId,
    isAttendee: attendees.some((row) => row.memberId === actorId),
    proposerName: names.get(meeting.proposerId) ?? meeting.proposerId,
  };
}

export function unreadCount(memberId: string) {
  return getDb()
    .select()
    .from(notifications)
    .where(eq(notifications.recipientId, memberId))
    .all()
    .filter((row) => row.readAt == null).length;
}

function meetingIdFromNoticeHref(href: string) {
  const match = /^\/meetings\/([^/?#]+)$/.exec(href);
  return match?.[1] ?? null;
}

function unconfirmedMeetingIds(hrefs: string[]) {
  const ids = [...new Set(hrefs.map(meetingIdFromNoticeHref).filter((id): id is string => id != null))];
  if (ids.length === 0) return new Set<string>();
  return new Set(
    getDb()
      .select({ id: meetings.id, status: meetings.status })
      .from(meetings)
      .where(inArray(meetings.id, ids))
      .all()
      .filter((row) => row.status === "draft" || row.status === "collecting")
      .map((row) => row.id),
  );
}

export function listNotifications(memberId: string) {
  const rows = getDb()
    .select()
    .from(notifications)
    .where(eq(notifications.recipientId, memberId))
    .all()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const blocked = unconfirmedMeetingIds(rows.map((row) => row.href));
  return rows.map((row) => {
    const meetingId = meetingIdFromNoticeHref(row.href);
    return { ...row, deletable: meetingId == null || !blocked.has(meetingId) };
  });
}

export function markNotificationRead(id: string, memberId: string) {
  const db = getDb();
  const row = db.select().from(notifications).where(eq(notifications.id, id)).get();
  if (!row || row.recipientId !== memberId) return null;
  if (!row.readAt) {
    db.update(notifications).set({ readAt: new Date().toISOString() }).where(eq(notifications.id, id)).run();
  }
  return row;
}

export function deleteNotification(id: string, memberId: string) {
  const db = getDb();
  const row = db.select().from(notifications).where(eq(notifications.id, id)).get();
  if (!row || row.recipientId !== memberId) return { ok: false as const, error: "알림을 찾지 못했습니다." };
  const blocked = unconfirmedMeetingIds([row.href]);
  const meetingId = meetingIdFromNoticeHref(row.href);
  if (meetingId != null && blocked.has(meetingId)) {
    return { ok: false as const, error: "일정이 확정되기 전에는 지울 수 없습니다." };
  }
  db.delete(notifications).where(eq(notifications.id, id)).run();
  return { ok: true as const };
}

export function markAllRead(memberId: string) {
  const db = getDb();
  const rows = db.select().from(notifications).where(eq(notifications.recipientId, memberId)).all();
  const now = new Date().toISOString();
  for (const row of rows) {
    if (!row.readAt) db.update(notifications).set({ readAt: now }).where(eq(notifications.id, row.id)).run();
  }
}
