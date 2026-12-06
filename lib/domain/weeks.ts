/** Civil dates in Asia/Seoul. Korea has no DST, so calendar math uses UTC fields. */

export function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function parseCivil(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatCivil(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: string, days: number): string {
  const value = parseCivil(date);
  value.setUTCDate(value.getUTCDate() + days);
  return formatCivil(value);
}

export function weekdayIndex(date: string): number {
  return parseCivil(date).getUTCDay();
}

export function isWeekday(date: string): boolean {
  const day = weekdayIndex(date);
  return day !== 0 && day !== 6;
}

/** Monday of the week that contains `date`. */
export function weekStartOf(date: string): string {
  const day = weekdayIndex(date);
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(date, diff);
}

export function weekdaysInRange(startDate: string, endDate: string): string[] {
  if (endDate < startDate) return [];
  const days: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    if (isWeekday(cursor)) days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

/** Weeks that contain at least one weekday inside the inclusive range. */
export function weeksTouchingRange(startDate: string, endDate: string): string[] {
  const weeks: string[] = [];
  for (const day of weekdaysInRange(startDate, endDate)) {
    const week = weekStartOf(day);
    if (weeks[weeks.length - 1] !== week) weeks.push(week);
  }
  return weeks;
}

export function addWeeks(weekStart: string, count: number): string {
  return addDays(weekStart, count * 7);
}

export function weekSpan(startWeek: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addWeeks(startWeek, index));
}

/** Previous week plus the current week and the three weeks after it. */
export function scheduleCalendarWeeks(today: string): string[] {
  return weekSpan(addWeeks(weekStartOf(today), -1), 5);
}

/** A week belongs to the month of its Monday, so a boundary week is counted once. */
export function weeksOfMonth(year: number, month: number): string[] {
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const first = `${monthKey}-01`;
  let cursor = weekStartOf(first);
  if (cursor.slice(0, 7) < monthKey) cursor = addDays(cursor, 7);
  const weeks: string[] = [];
  while (cursor.slice(0, 7) === monthKey) {
    weeks.push(cursor);
    cursor = addDays(cursor, 7);
  }
  return weeks;
}

export function todayInSeoul(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function seoulDateTime(date: string, minuteOfDay: number): string {
  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;
  return `${date}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00+09:00`;
}

export function slotDate(slotStart: string): string {
  return slotStart.slice(0, 10);
}

/** The next five weekdays, starting today when today is a weekday. */
export function upcomingWorkWindow(today = todayInSeoul()): { start: string; end: string } {
  let start = today;
  while (!isWeekday(start)) start = addDays(start, 1);
  let end = start;
  let seen = 1;
  while (seen < 5) {
    end = addDays(end, 1);
    if (isWeekday(end)) seen += 1;
  }
  return { start, end };
}
