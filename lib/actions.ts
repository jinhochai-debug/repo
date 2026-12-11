"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getSessionMember, requireManager, requireUser, revokeOtherSessions } from "./auth";
import { isCivilDate, isWeekday, seoulDateTime } from "./domain/weeks";
import { getDb } from "./db";
import { members } from "./db/schema";
import { hashPassword, verifyPassword } from "./password";
import { scenarioFromForm, scenarioToQuery } from "./scenario";
import { confirmScenario } from "./services/assign";
import {
  cancelMeeting,
  confirmMeeting,
  createMeeting,
  deleteNotification,
  markAllRead,
  parsePreferredDays,
  possibleMeetingSlots,
  type MeetingInput,
  reopenMeeting,
  saveReplies,
  sendMeeting,
} from "./services/meetings";
import { deleteCalendarEntry, saveCalendarEntry, weekOffsetOf, writeWeeklyInternalWork } from "./services/calendar";
import { deleteCapacity, renameMember, saveCapacity, updateMemberProfile } from "./services/members";
import { saveTask, type TaskInput } from "./services/tasks";

function text(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

function replyDeadlineFromForm(form: FormData): { ok: true; value: string | null } | { ok: false; error: string } {
  const date = text(form, "replyDate");
  const clock = text(form, "replyTime");
  if (!date && !clock) return { ok: true, value: null };
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock);
  const hour = match ? Number(match[1]) : Number.NaN;
  const minute = match ? Number(match[2]) : Number.NaN;
  if (!isCivilDate(date) || minute % 30 !== 0) return { ok: false, error: "회신 기한은 날짜와 24시간 시각으로 고르세요." };
  return { ok: true, value: seoulDateTime(date, hour * 60 + minute) };
}

function meetingDraftPath(form: FormData, error?: string) {
  const params = new URLSearchParams();
  const category = text(form, "category");
  const title = text(form, "title");
  const duration = text(form, "durationMinutes");
  const week = text(form, "week");
  const days = text(form, "days");
  const who = form.getAll("required").map(String).join(",");
  const pick = form.getAll("slot").map(String).join(",");
  if (category) params.set("category", category);
  if (title) params.set("title", title);
  if (duration) params.set("duration", duration);
  if (who) params.set("who", who);
  if (week) params.set("week", week);
  if (days) params.set("days", days);
  if (pick) params.set("pick", pick);
  if (error) params.set("error", error);
  const query = params.toString();
  return query ? `/meetings/new?${query}` : "/meetings/new";
}

function taskFromForm(form: FormData): TaskInput {
  const mode = text(form, "mode") as TaskInput["mode"];
  const status = text(form, "status") as TaskInput["status"];
  const manual = text(form, "manualWeeks");
  let manualWeeks: { weekStart: string; hours: number }[] = [];
  if (manual) {
    try {
      const parsed = JSON.parse(manual) as { weekStart: string; hours: number }[];
      if (Array.isArray(parsed)) manualWeeks = parsed;
    } catch {
      manualWeeks = [];
    }
  }
  return {
    title: text(form, "title"),
    categoryId: text(form, "categoryId"),
    assigneeId: text(form, "assigneeId"),
    status: status || "planned",
    mode: mode || "weekly_fixed",
    startDate: text(form, "startDate"),
    endDate: text(form, "endDate"),
    weeklyHours: text(form, "weeklyHours") ? Number(text(form, "weeklyHours")) : null,
    totalHours: text(form, "totalHours") ? Number(text(form, "totalHours")) : null,
    completedOn: text(form, "completedOn") || null,
    note: text(form, "note"),
    tagIds: form.getAll("tagIds").map(String),
    manualWeeks,
  };
}

export async function saveTaskAction(form: FormData) {
  await requireManager();
  const id = text(form, "id") || undefined;
  const result = saveTask(taskFromForm(form), id);
  if (!result.ok) redirect(`/tasks/new?error=${encodeURIComponent(result.error)}`);
  redirect(`/tasks/${result.id}`);
}

export async function confirmAssignAction(form: FormData) {
  await requireManager();
  const scenario = scenarioFromForm(form);
  if (!scenario) redirect("/assign?error=입력");
  const memberId = text(form, "memberId");
  const acknowledge = text(form, "acknowledge") === "1";
  const result = confirmScenario(scenario, memberId, acknowledge);
  if (!result.ok && "needAck" in result) {
    redirect(`/assign?${scenarioToQuery(scenario, { needAck: memberId })}`);
  }
  if (!result.ok) redirect(`/assign?${scenarioToQuery(scenario, { error: result.error })}`);
  redirect(`/tasks/${result.id}`);
}

export async function createMeetingAction(form: FormData) {
  const user = await requireUser();
  const attendees: { memberId: string; role: "required" | "optional" }[] = [];
  for (const memberId of form.getAll("required").map(String)) attendees.push({ memberId, role: "required" });
  for (const memberId of form.getAll("optional").map(String)) {
    if (!attendees.some((row) => row.memberId === memberId)) attendees.push({ memberId, role: "optional" });
  }
  const self = attendees.find((row) => row.memberId === user.id);
  if (self) self.role = "required";
  else attendees.unshift({ memberId: user.id, role: "required" });
  const deadline = replyDeadlineFromForm(form);
  if (!deadline.ok) redirect(meetingDraftPath(form, deadline.error));
  const durationMinutes = Number(text(form, "durationMinutes") || 60);
  const days = parsePreferredDays(text(form, "days"));
  const windows = days.flatMap((day) =>
    day.open !== undefined && day.close !== undefined ? [{ date: day.date, start: day.open, end: day.close }] : [],
  );
  const allowed = new Set(
    (days.length === 0
      ? []
      : possibleMeetingSlots(
          attendees.map((row) => row.memberId),
          days[0].date,
          days[days.length - 1].date,
          durationMinutes,
          windows,
        )
    ).map((slot) => `${slot.date}@${slot.minute}`),
  );
  const chosen = form
    .getAll("slot")
    .map(String)
    .map((value) => {
      const [date, minuteText] = value.split("@");
      const minute = Number(minuteText);
      if (!isCivilDate(date) || !isWeekday(date) || !Number.isInteger(minute) || minute % 30 !== 0) return null;
      if (!allowed.has(`${date}@${minute}`)) return null;
      return { date, minute };
    })
    .filter((slot): slot is { date: string; minute: number } => slot !== null)
    .sort((left, right) => left.date.localeCompare(right.date) || left.minute - right.minute);
  if (chosen.length === 0) redirect(meetingDraftPath(form, "가능한 시간을 한 칸 이상 고르세요."));
  const result = createMeeting(user.id, {
    category: text(form, "category") as MeetingInput["category"],
    title: text(form, "title"),
    agenda: text(form, "agenda"),
    durationMinutes,
    windowStartDate: chosen[0].date,
    windowEndDate: chosen[chosen.length - 1].date,
    dayStartMinute: Math.min(...chosen.map((slot) => slot.minute)),
    dayEndMinute: Math.max(...chosen.map((slot) => slot.minute + durationMinutes)),
    slots: chosen.map((slot) => seoulDateTime(slot.date, slot.minute)),
    replyDeadline: deadline.value,
    autoConfirm: form.get("autoConfirm") === "on",
    attendees,
  });
  if (!result.ok) redirect(meetingDraftPath(form, result.error));
  if (text(form, "send") === "1") {
    const sent = await sendMeeting(result.id, user.id);
    if (!sent.ok) redirect(`/meetings/${result.id}?error=${encodeURIComponent(sent.error)}`);
  }
  redirect(`/meetings/${result.id}`);
}

export async function repeatWeeklyInternalAction(form: FormData) {
  const user = await requireManager();
  const title = text(form, "title");
  const attendees = form.getAll("required").map(String);
  if (!attendees.includes(user.id)) attendees.unshift(user.id);
  const back = new URLSearchParams({ category: "내부", repeat: "1" });
  if (title) back.set("title", title);
  if (attendees.length > 0) back.set("who", attendees.join(","));
  const result = writeWeeklyInternalWork({
    title,
    weekday: Number(text(form, "weekday")),
    startMinute: Number(text(form, "start")),
    endMinute: Number(text(form, "end")),
    attendeeIds: attendees,
  });
  if (!result.ok) {
    back.set("error", result.error);
    redirect(`/meetings/new?${back}`);
  }
  redirect(`/department?week=${weekOffsetOf(result.firstDate)}`);
}

export async function sendMeetingAction(form: FormData) {
  const user = await requireUser();
  const id = text(form, "id");
  const result = await sendMeeting(id, user.id);
  if (!result.ok) redirect(`/meetings/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/meetings/${id}`);
}

export async function saveRepliesAction(form: FormData) {
  const user = await requireUser();
  const id = text(form, "id");
  const chosen = new Set(form.getAll("slot").map(String));
  const replies = form.getAll("candidate").map((value) => {
    const slotStart = String(value);
    return { slotStart, response: chosen.has(slotStart) ? ("available" as const) : ("unavailable" as const) };
  });
  const result = await saveReplies(id, user.id, replies);
  if (!result.ok) redirect(`/meetings/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/meetings/${id}`);
}

export async function confirmMeetingAction(form: FormData) {
  const user = await requireUser();
  const id = text(form, "id");
  const result = await confirmMeeting(id, user.id, text(form, "slotStart"), text(form, "acknowledge") === "1");
  if (!result.ok && "needAck" in result) redirect(`/meetings/${id}?needAck=${encodeURIComponent(text(form, "slotStart"))}`);
  if (!result.ok) redirect(`/meetings/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/meetings/${id}`);
}

export async function reopenMeetingAction(form: FormData) {
  const user = await requireUser();
  const id = text(form, "id");
  const result = await reopenMeeting(id, user.id);
  if (!result.ok) redirect(`/meetings/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/meetings/${id}`);
}

export async function cancelMeetingAction(form: FormData) {
  const user = await requireUser();
  const id = text(form, "id");
  const result = await cancelMeeting(id, user.id);
  if (!result.ok) redirect(`/meetings/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/meetings/${id}`);
}

export async function renameMemberAction(form: FormData) {
  const user = await requireManager();
  const result = renameMember(user.id, text(form, "id"), text(form, "rank"), text(form, "given"));
  if (!result.ok) redirect(`/members?error=${encodeURIComponent(result.error)}`);
  redirect("/members?saved=1");
}

export async function updateMemberAction(form: FormData) {
  await requireManager();
  const id = text(form, "id");
  const result = updateMemberProfile(id, {
    name: text(form, "name"),
    email: text(form, "email"),
    weeklyHours: Number(text(form, "weeklyHours")),
    active: form.get("active") === "on",
  });
  if (!result.ok) redirect(`/members/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/members/${id}`);
}

export async function saveCapacityAction(form: FormData) {
  await requireManager();
  const id = text(form, "id");
  const result = saveCapacity(id, text(form, "weekStart"), Number(text(form, "hours")), text(form, "reason") as "leave" | "short" | "other");
  if (!result.ok) redirect(`/members/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/members/${id}`);
}

export async function deleteCapacityAction(form: FormData) {
  await requireManager();
  const id = text(form, "id");
  const result = deleteCapacity(id, text(form, "weekStart"));
  if (!result.ok) redirect(`/members/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/members/${id}`);
}

const passwordSchema = z.object({
  current: z.string().min(1).max(128),
  next: z.string().min(8, "새 비밀번호는 8자 이상으로 하세요.").max(128, "비밀번호가 너무 깁니다."),
  confirm: z.string().max(128),
});

export async function changePasswordAction(form: FormData) {
  const user = await getSessionMember();
  if (!user) redirect("/login");
  const parsed = passwordSchema.safeParse({
    current: String(form.get("current") ?? ""),
    next: String(form.get("next") ?? ""),
    confirm: String(form.get("confirm") ?? ""),
  });
  if (!parsed.success) {
    redirect(`/account?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "비밀번호를 확인하세요.")}`);
  }
  if (parsed.data.next !== parsed.data.confirm) {
    redirect(`/account?error=${encodeURIComponent("새 비밀번호가 서로 다릅니다.")}`);
  }
  if (parsed.data.next === parsed.data.current) {
    redirect(`/account?error=${encodeURIComponent("지금 비밀번호와 다른 비밀번호로 바꾸세요.")}`);
  }
  const db = getDb();
  const member = db.select().from(members).where(eq(members.id, user.id)).get();
  if (!member || !verifyPassword(parsed.data.current, member.passwordHash)) {
    redirect(`/account?error=${encodeURIComponent("현재 비밀번호가 맞지 않습니다.")}`);
  }
  db.update(members).set({ passwordHash: hashPassword(parsed.data.next) }).where(eq(members.id, user.id)).run();
  await revokeOtherSessions(user.id);
  redirect("/account?saved=1");
}

function calendarPath(date: string, error?: string) {
  const params = new URLSearchParams();
  if (isCivilDate(date)) {
    const offset = weekOffsetOf(date);
    if (offset !== 0) params.set("week", String(offset));
  }
  if (error) params.set("error", error);
  const query = params.toString();
  return query ? `/calendar?${query}` : "/calendar";
}

export async function saveCalendarAction(form: FormData) {
  const user = await requireUser();
  const date = text(form, "date");
  const result = saveCalendarEntry(user.id, {
    date,
    startMinute: Number(text(form, "startMinute")),
    endMinute: Number(text(form, "endMinute")),
    category: text(form, "category"),
    title: String(form.get("title") ?? ""),
    weekly: text(form, "repeat") === "1",
  });
  if (!result.ok) redirect(calendarPath(date, result.error));
  redirect(calendarPath(date));
}

export async function deleteCalendarAction(form: FormData) {
  const user = await requireUser();
  const result = deleteCalendarEntry(user, text(form, "id"));
  if (!result.ok) redirect(`/calendar?error=${encodeURIComponent(result.error)}`);
  if (result.meetingId) {
    const cancelled = await cancelMeeting(result.meetingId, user.id);
    if (!cancelled.ok) redirect(calendarPath(result.date, cancelled.error));
  }
  redirect(calendarPath(result.date));
}

export async function markAllReadAction() {
  const user = await requireUser();
  markAllRead(user.id);
  redirect("/inbox");
}

export async function deleteNotificationAction(form: FormData) {
  const user = await requireUser();
  const result = deleteNotification(text(form, "id"), user.id);
  if (!result.ok) redirect(`/inbox?error=${encodeURIComponent(result.error)}`);
  redirect("/inbox");
}
