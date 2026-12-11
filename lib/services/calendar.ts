import { randomUUID } from "crypto";
import { and, eq, gte, gt, inArray, isNull, lt, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { calendarEntries, capacityExceptions, dayLeaves, meetings, members } from "../db/schema";
import { addDays, addWeeks, isCivilDate, isWeekday, parseCivil, scheduleCalendarWeeks, todayInSeoul, weekdayIndex, weekSpan, weekStartOf } from "../domain/weeks";
import { canViewMemberCalendar, listActiveMembers } from "./catalog";

export const DAY_START_MINUTE = 6 * 60;
export const DAY_END_MINUTE = 24 * 60;
export const SLOT_MINUTES = 30;

export function calendarSlots() {
  const slots: number[] = [];
  for (let minute = DAY_START_MINUTE; minute < DAY_END_MINUTE; minute += SLOT_MINUTES) slots.push(minute);
  return slots;
}

export function calendarHours() {
  const hours: number[] = [];
  for (let minute = DAY_START_MINUTE; minute < DAY_END_MINUTE; minute += 60) hours.push(minute);
  return hours;
}

export function calendarWindow(today = todayInSeoul()) {
  const weeks = scheduleCalendarWeeks(today);
  return {
    today,
    current: weekStartOf(today),
    weeks,
    firstDate: weeks[0],
    lastDate: addDays(weeks[weeks.length - 1], 6),
  };
}

export const CALENDAR_PAST_WEEKS = 1;
export const CALENDAR_FUTURE_WEEKS = 10;

export function calendarEditWindow(today = todayInSeoul()) {
  const current = weekStartOf(today);
  const weeks = weekSpan(addWeeks(current, -CALENDAR_PAST_WEEKS), CALENDAR_PAST_WEEKS + CALENDAR_FUTURE_WEEKS);
  return {
    today,
    current,
    minOffset: -CALENDAR_PAST_WEEKS,
    maxOffset: CALENDAR_FUTURE_WEEKS - 1,
    firstDate: weeks[0],
    lastDate: addDays(weeks[weeks.length - 1], 6),
  };
}

export function weekOffsetOf(date: string, today = todayInSeoul()) {
  const current = parseCivil(weekStartOf(today)).getTime();
  const start = parseCivil(weekStartOf(date)).getTime();
  return Math.round((start - current) / (7 * 24 * 60 * 60 * 1000));
}

export function daysOf(weekStart: string) {
  return [0, 1, 2, 3, 4, 5, 6].map((offset) => addDays(weekStart, offset));
}

export const WORK_CATEGORIES = ["내부", "포트", "LP", "자문", "투자", "기업", "행사", "점심", "저녁", "출장", "기타"] as const;
export const PERSONAL_CATEGORIES = ["연차", "반차1", "반차2", "개인"] as const;
export const SCHEDULE_CATEGORIES = [...WORK_CATEGORIES, ...PERSONAL_CATEGORIES] as const;

export function isPersonalCategory(category: string) {
  return (PERSONAL_CATEGORIES as readonly string[]).includes(category);
}

export const WORK_RECORD_START = 9 * 60;
export const WORK_RECORD_END = 18 * 60;

export function listMemberWorkRecords(
  viewer: { id: string; role: string; name: string },
  today = todayInSeoul(),
  scope: "visible" | "department" = "visible",
) {
  const current = weekStartOf(today);
  const weeks = weekSpan(addWeeks(current, -1), 10);
  const people = scope === "department" ? listActiveMembers() : listActiveMembers().filter((person) => canViewMemberCalendar(viewer, person));
  const allowed = new Set(people.map((person) => person.id));
  const rows = getDb()
    .select({
      memberId: calendarEntries.memberId,
      date: calendarEntries.date,
      startMinute: calendarEntries.startMinute,
      endMinute: calendarEntries.endMinute,
      category: calendarEntries.category,
    })
    .from(calendarEntries)
    .where(
      and(
        eq(calendarEntries.kind, "work"),
        gte(calendarEntries.date, weeks[0]),
        lte(calendarEntries.date, addDays(weeks[weeks.length - 1], 6)),
      ),
    )
    .all();
  const tally = new Map<string, Map<string, Map<string, number>>>();
  for (const row of rows) {
    if (!allowed.has(row.memberId) || isPersonalCategory(row.category)) continue;
    const minutes = row.endMinute - row.startMinute;
    if (minutes <= 0) continue;
    const week = weekStartOf(row.date);
    const category = (WORK_CATEGORIES as readonly string[]).includes(row.category) ? row.category : "내부";
    const byWeek = tally.get(row.memberId) ?? new Map<string, Map<string, number>>();
    const byCategory = byWeek.get(week) ?? new Map<string, number>();
    byCategory.set(category, (byCategory.get(category) ?? 0) + minutes / 60);
    byWeek.set(week, byCategory);
    tally.set(row.memberId, byWeek);
  }
  return {
    current,
    weeks,
    rows: people.map((person) => ({
      member: person,
      cells: weeks.map((weekStart) => {
        const byCategory = tally.get(person.id)?.get(weekStart);
        const categories = WORK_CATEGORIES.flatMap((category) => {
          const hours = byCategory?.get(category) ?? 0;
          return hours > 0 ? [{ category, hours }] : [];
        });
        return {
          weekStart,
          hours: categories.reduce((sum, item) => sum + item.hours, 0),
          categories,
        };
      }),
    })),
  };
}

export const ASSIGN_WEEK_HOURS = 52;

function weekdayWindowMinutes(date: string, startMinute: number, endMinute: number) {
  if (!isWeekday(date)) return 0;
  const start = Math.max(startMinute, WORK_RECORD_START);
  const end = Math.min(endMinute, WORK_RECORD_END);
  return Math.max(0, end - start);
}

export function listMemberOpenHours(today = todayInSeoul(), weeks = weekSpan(addWeeks(weekStartOf(today), -3), 10)) {
  const current = weekStartOf(today);
  const first = weeks[0];
  const last = addDays(weeks[weeks.length - 1], 6);
  const people = listActiveMembers();
  const entries = getDb()
    .select({
      memberId: calendarEntries.memberId,
      date: calendarEntries.date,
      startMinute: calendarEntries.startMinute,
      endMinute: calendarEntries.endMinute,
      kind: calendarEntries.kind,
      category: calendarEntries.category,
    })
    .from(calendarEntries)
    .where(and(gte(calendarEntries.date, first), lte(calendarEntries.date, last)))
    .all();
  const work = new Map<string, number>();
  const personal = new Map<string, number>();
  for (const row of entries) {
    const key = `${row.memberId}|${weekStartOf(row.date)}`;
    if (row.kind === "private" || isPersonalCategory(row.category)) {
      const minutes = weekdayWindowMinutes(row.date, row.startMinute, row.endMinute);
      if (minutes <= 0) continue;
      personal.set(key, (personal.get(key) ?? 0) + minutes / 60);
      continue;
    }
    const minutes = row.endMinute - row.startMinute;
    if (minutes <= 0) continue;
    work.set(key, (work.get(key) ?? 0) + minutes / 60);
  }
  return {
    current,
    weeks,
    rows: people.map((person) => ({
      id: person.id,
      name: person.name,
      work: weeks.map((week) => work.get(`${person.id}|${week}`) ?? 0),
      personal: weeks.map((week) => personal.get(`${person.id}|${week}`) ?? 0),
      available: weeks.map((week) => {
        const workHours = work.get(`${person.id}|${week}`) ?? 0;
        const personalHours = personal.get(`${person.id}|${week}`) ?? 0;
        return ASSIGN_WEEK_HOURS - workHours - personalHours;
      }),
    })),
  };
}

export function scheduleLabel(category: string, title: string) {
  if (isPersonalCategory(category)) return category || "개인";
  return title || category;
}

const DAY_NOTE_CATEGORY = { 연차: "annual", 반차1: "half1", 반차2: "half2", 출장: "trip" } as const;
const DAY_NOTE_LABEL = { leave: "휴가", annual: "연차", half1: "반차1", half2: "반차2", trip: "출장" } as const;

export function departmentDayNotes(
  viewer: { id: string; role: string; name: string },
  weekStart: string,
  scope: "visible" | "department" = "visible",
) {
  const days = daysOf(weekStart);
  const people = scope === "department" ? listActiveMembers() : listActiveMembers().filter((person) => canViewMemberCalendar(viewer, person));
  const allowed = new Set(people.map((person) => person.id));
  const order = new Map(people.map((person, index) => [person.name, index]));
  const buckets = new Map(
    days.map((date) => [date, { leave: [] as string[], annual: [] as string[], half1: [] as string[], half2: [] as string[], trip: [] as string[] }]),
  );
  const specific = new Set<string>();
  const addName = (date: string, field: keyof typeof DAY_NOTE_LABEL, memberId: string, name: string, marksDay: boolean) => {
    const bucket = buckets.get(date);
    if (!bucket || bucket[field].includes(name)) return;
    bucket[field].push(name);
    if (marksDay) specific.add(`${memberId}|${date}`);
  };
  const daily = getDb()
    .select({ memberId: dayLeaves.memberId, name: members.name, date: dayLeaves.date, kind: dayLeaves.kind })
    .from(dayLeaves)
    .innerJoin(members, eq(members.id, dayLeaves.memberId))
    .where(and(gte(dayLeaves.date, days[0]), lte(dayLeaves.date, days[6]), eq(members.active, true)))
    .all();
  for (const row of daily) {
    if (!allowed.has(row.memberId) || !buckets.has(row.date)) continue;
    addName(row.date, row.kind, row.memberId, row.name, true);
  }
  const booked = getDb()
    .select({ memberId: calendarEntries.memberId, name: members.name, date: calendarEntries.date, category: calendarEntries.category })
    .from(calendarEntries)
    .innerJoin(members, eq(members.id, calendarEntries.memberId))
    .where(and(gte(calendarEntries.date, days[0]), lte(calendarEntries.date, days[6]), eq(members.active, true)))
    .all();
  for (const row of booked) {
    if (!allowed.has(row.memberId)) continue;
    const field = DAY_NOTE_CATEGORY[row.category as keyof typeof DAY_NOTE_CATEGORY];
    if (!field) continue;
    addName(row.date, field, row.memberId, row.name, field !== "trip");
  }
  const weekly = getDb()
    .select({ memberId: capacityExceptions.memberId, name: members.name })
    .from(capacityExceptions)
    .innerJoin(members, eq(members.id, capacityExceptions.memberId))
    .where(and(eq(capacityExceptions.weekStart, weekStart), eq(capacityExceptions.reason, "leave"), eq(members.active, true)))
    .all();
  for (const date of days) {
    if (!isWeekday(date)) continue;
    for (const row of weekly) {
      if (!allowed.has(row.memberId) || specific.has(`${row.memberId}|${date}`)) continue;
      addName(date, "leave", row.memberId, row.name, false);
    }
  }
  const sortNames = (names: string[]) => [...names].sort((left, right) => (order.get(left) ?? 0) - (order.get(right) ?? 0));
  return new Map(
    days.map((date) => {
      const bucket = buckets.get(date)!;
      const lines = (Object.keys(DAY_NOTE_LABEL) as (keyof typeof DAY_NOTE_LABEL)[])
        .map((field) => {
          const names = sortNames(bucket[field]);
          return names.length > 0 ? `${DAY_NOTE_LABEL[field]}: ${names.join(", ")}` : "";
        })
        .filter(Boolean);
      return [date, lines.join("\n")];
    }),
  );
}

const entrySchema = z.object({
  date: z.string(),
  startMinute: z.number().int(),
  endMinute: z.number().int(),
  category: z.enum(SCHEDULE_CATEGORIES),
  title: z.string(),
});

export function listDepartmentEntries(firstDate: string, lastDate: string) {
  return getDb()
    .select({
      id: calendarEntries.id,
      memberId: calendarEntries.memberId,
      memberName: members.name,
      date: calendarEntries.date,
      startMinute: calendarEntries.startMinute,
      endMinute: calendarEntries.endMinute,
      kind: calendarEntries.kind,
      category: calendarEntries.category,
      title: calendarEntries.title,
    })
    .from(calendarEntries)
    .innerJoin(members, eq(members.id, calendarEntries.memberId))
    .where(
      and(
        eq(members.active, true),
        gte(calendarEntries.date, firstDate),
        lte(calendarEntries.date, lastDate),
      ),
    )
    .all();
}

export function listCalendarEntries(memberId: string, firstDate: string, lastDate: string) {
  return getDb()
    .select()
    .from(calendarEntries)
    .where(
      and(eq(calendarEntries.memberId, memberId), gte(calendarEntries.date, firstDate), lte(calendarEntries.date, lastDate)),
    )
    .all();
}

function onGrid(minute: number) {
  return minute >= DAY_START_MINUTE && minute <= DAY_END_MINUTE && minute % SLOT_MINUTES === 0;
}

type SlotWriter = {
  insert: (table: typeof calendarEntries) => {
    values: (value: typeof calendarEntries.$inferInsert) => { run: () => void };
  };
};

function writeSlots(
  tx: SlotWriter,
  memberId: string,
  date: string,
  from: number,
  to: number,
  category: string,
  title: string,
  meetingId: string | null = null,
) {
  if (from >= to) return;
  const kind = isPersonalCategory(category) ? "private" : "work";
  for (let minute = from; minute + SLOT_MINUTES <= to; minute += SLOT_MINUTES) {
    tx.insert(calendarEntries)
      .values({
        id: randomUUID(),
        memberId,
        date,
        startMinute: minute,
        endMinute: minute + SLOT_MINUTES,
        kind,
        category,
        title,
        meetingId,
      })
      .run();
  }
}

type CalendarTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

export function clearMeetingCalendar(tx: CalendarTx, meetingId: string) {
  tx.delete(calendarEntries).where(eq(calendarEntries.meetingId, meetingId)).run();
}

function occupySpan(
  tx: CalendarTx,
  memberId: string,
  date: string,
  startMinute: number,
  endMinute: number,
  category: string,
  title: string,
  meetingId: string | null,
) {
  const overlapping = tx
    .select()
    .from(calendarEntries)
    .where(
      and(
        eq(calendarEntries.memberId, memberId),
        eq(calendarEntries.date, date),
        lt(calendarEntries.startMinute, endMinute),
        gt(calendarEntries.endMinute, startMinute),
      ),
    )
    .all();
  for (const entry of overlapping) {
    tx.delete(calendarEntries).where(eq(calendarEntries.id, entry.id)).run();
    writeSlots(tx, memberId, date, entry.startMinute, Math.min(entry.endMinute, startMinute), entry.category, entry.title, entry.meetingId);
    writeSlots(tx, memberId, date, Math.max(entry.startMinute, endMinute), entry.endMinute, entry.category, entry.title, entry.meetingId);
  }
  writeSlots(tx, memberId, date, startMinute, endMinute, category, title, meetingId);
}

export function placeMeetingOnCalendars(
  tx: CalendarTx,
  input: { meetingId: string; attendeeIds: string[]; date: string; startMinute: number; endMinute: number; category: string; title: string },
) {
  clearMeetingCalendar(tx, input.meetingId);
  const category = input.category || "내부";
  for (const memberId of input.attendeeIds) {
    occupySpan(tx, memberId, input.date, input.startMinute, input.endMinute, category, input.title, input.meetingId);
  }
}

export function writeWeeklyInternalWork(input: {
  title: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  attendeeIds: string[];
}) {
  const title = input.title.trim();
  if (!title) return { ok: false as const, error: "제목을 입력하세요." };
  if (![1, 2, 3, 4, 5].includes(input.weekday)) return { ok: false as const, error: "평일을 고르세요." };
  if (
    !onGrid(input.startMinute) ||
    !onGrid(input.endMinute) ||
    input.startMinute < 9 * 60 ||
    input.endMinute > 20 * 60 ||
    input.endMinute - input.startMinute < SLOT_MINUTES
  ) {
    return { ok: false as const, error: "시간은 09:00부터 20:00 사이로, 30분 단위로 고르세요." };
  }
  const active = new Set(listActiveMembers().map((person) => person.id));
  const attendees = [...new Set(input.attendeeIds)].filter((id) => active.has(id));
  if (attendees.length === 0) return { ok: false as const, error: "참석자를 고르세요." };
  const today = todayInSeoul();
  const first = addDays(today, (input.weekday - weekdayIndex(today) + 7) % 7);
  const dates = Array.from({ length: 52 }, (_, index) => addDays(first, index * 7));
  getDb().transaction((tx) => {
    for (const date of dates) {
      for (const memberId of attendees) occupySpan(tx, memberId, date, input.startMinute, input.endMinute, "내부", title, null);
    }
  });
  return { ok: true as const, firstDate: first, weeks: dates.length };
}

function placePersonalEntry(
  tx: CalendarTx,
  memberId: string,
  date: string,
  startMinute: number,
  endMinute: number,
  category: string,
  title: string,
) {
  const overlapping = tx
    .select()
    .from(calendarEntries)
    .where(
      and(
        eq(calendarEntries.memberId, memberId),
        eq(calendarEntries.date, date),
        lt(calendarEntries.startMinute, endMinute),
        gt(calendarEntries.endMinute, startMinute),
      ),
    )
    .all();
  for (const entry of overlapping) {
    tx.delete(calendarEntries).where(eq(calendarEntries.id, entry.id)).run();
    writeSlots(tx, memberId, date, entry.startMinute, Math.min(entry.endMinute, startMinute), entry.category, entry.title, entry.meetingId);
    writeSlots(tx, memberId, date, Math.max(entry.startMinute, endMinute), entry.endMinute, entry.category, entry.title, entry.meetingId);
  }
  writeSlots(tx, memberId, date, startMinute, endMinute, category, title);
}

export function saveCalendarEntry(
  memberId: string,
  input: { date: string; startMinute: number; endMinute: number; category: string; title: string; weekly?: boolean },
) {
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "일정을 확인하세요." };
  const value = parsed.data;
  const window = calendarEditWindow();
  if (!isCivilDate(value.date) || value.date < window.firstDate || value.date > window.lastDate) {
    return { ok: false as const, error: "지난주부터 앞으로 10주 사이에만 적을 수 있습니다." };
  }
  if (!onGrid(value.startMinute) || !onGrid(value.endMinute) || value.endMinute <= value.startMinute) {
    return { ok: false as const, error: "시간은 06:00부터 24:00 사이로, 30분 단위로 고르세요." };
  }
  const title = value.title.trim();
  const dates = input.weekly ? Array.from({ length: 10 }, (_, week) => addDays(value.date, week * 7)) : [value.date];

  getDb().transaction((tx) => {
    for (const date of dates) {
      placePersonalEntry(tx, memberId, date, value.startMinute, value.endMinute, value.category, title);
    }
  });
  return { ok: true as const, weeks: dates.length };
}

export function deleteCalendarEntry(actor: { id: string; role: string }, entryId: string) {
  const db = getDb();
  const entry = db.select().from(calendarEntries).where(eq(calendarEntries.id, entryId)).get();
  if (!entry || entry.memberId !== actor.id) return { ok: false as const, error: "일정을 찾지 못했습니다." };
  if (entry.meetingId) {
    const meeting = db.select().from(meetings).where(eq(meetings.id, entry.meetingId)).get();
    if (!meeting || meeting.proposerId !== actor.id) {
      return { ok: false as const, error: "이 일정을 저장한 멤버만 지울 수 있습니다." };
    }
    if (meeting.status !== "cancelled") return { ok: true as const, date: entry.date, meetingId: meeting.id };
    db.delete(calendarEntries).where(eq(calendarEntries.meetingId, meeting.id)).run();
    return { ok: true as const, date: entry.date };
  }
  const sameDay = db
    .select()
    .from(calendarEntries)
    .where(and(eq(calendarEntries.memberId, actor.id), eq(calendarEntries.date, entry.date)))
    .all();
  const block = mergeCalendarEntries(sameDay).find(
    (item) =>
      item.category === entry.category &&
      item.kind === entry.kind &&
      item.title === entry.title &&
      item.startMinute <= entry.startMinute &&
      item.endMinute > entry.startMinute,
  );
  const startMinute = block?.startMinute ?? entry.startMinute;
  const endMinute = block?.endMinute ?? entry.endMinute;
  const weekday = weekdayIndex(entry.date);
  const matches = db
    .select()
    .from(calendarEntries)
    .where(
      and(
        eq(calendarEntries.kind, entry.kind),
        eq(calendarEntries.category, entry.category),
        eq(calendarEntries.title, entry.title),
        isNull(calendarEntries.meetingId),
        gte(calendarEntries.startMinute, startMinute),
        lt(calendarEntries.startMinute, endMinute),
      ),
    )
    .all()
    .filter((row) => weekdayIndex(row.date) === weekday);
  const shared = matches.some((row) => row.date === entry.date && row.memberId !== actor.id);
  const ownSeries = !shared || actor.role === "manager";
  const memberIds = new Set(shared && actor.role === "manager" ? matches.map((row) => row.memberId) : [actor.id]);
  const ids = matches
    .filter((row) => memberIds.has(row.memberId) && (ownSeries || row.date === entry.date))
    .map((row) => row.id);
  if (ids.length > 0) db.delete(calendarEntries).where(inArray(calendarEntries.id, ids)).run();
  return { ok: true as const, date: entry.date };
}

export function mergeCalendarEntries<
  T extends {
    date: string;
    memberId: string;
    kind: string;
    category: string;
    title: string;
    startMinute: number;
    endMinute: number;
  },
>(entries: T[]): T[] {
  const sorted = [...entries].sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      left.memberId.localeCompare(right.memberId) ||
      left.startMinute - right.startMinute ||
      left.endMinute - right.endMinute,
  );
  const blocks: T[] = [];
  for (const entry of sorted) {
    const last = blocks[blocks.length - 1];
    if (
      last &&
      last.date === entry.date &&
      last.memberId === entry.memberId &&
      last.kind === entry.kind &&
      last.category === entry.category &&
      last.title === entry.title &&
      last.endMinute === entry.startMinute
    ) {
      last.endMinute = entry.endMinute;
    } else {
      blocks.push({ ...entry });
    }
  }
  return blocks;
}
