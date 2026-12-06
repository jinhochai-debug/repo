import { weekdaysInRange, weeksTouchingRange, weekStartOf } from "./weeks";

export type AllocationMode = "weekly_fixed" | "spread_total" | "manual_weeks";
export type WeekHours = { weekStart: string; hours: number };

export type AllocationInput = {
  mode: AllocationMode;
  startDate: string;
  endDate: string;
  weeklyHours?: number | null;
  totalHours?: number | null;
  manualWeeks?: WeekHours[];
  completedOn?: string | null;
};

export function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

function expandRaw(input: AllocationInput): WeekHours[] {
  if (input.mode === "weekly_fixed") {
    const weekly = input.weeklyHours ?? 0;
    return weeksTouchingRange(input.startDate, input.endDate).map((weekStart) => ({
      weekStart,
      hours: roundHours(weekly),
    }));
  }

  if (input.mode === "spread_total") {
    const days = weekdaysInRange(input.startDate, input.endDate);
    const total = input.totalHours ?? 0;
    if (days.length === 0 || total <= 0) return [];
    const perDay = total / days.length;
    const grouped = new Map<string, number>();
    for (const day of days) {
      const week = weekStartOf(day);
      grouped.set(week, (grouped.get(week) ?? 0) + perDay);
    }
    const entries = [...grouped.entries()];
    const totalCents = Math.round(total * 100);
    let consumedCents = 0;
    return entries.map(([weekStart, raw], index) => {
      if (index === entries.length - 1) {
        return { weekStart, hours: (totalCents - consumedCents) / 100 };
      }
      const cents = Math.round(raw * 100);
      consumedCents += cents;
      return { weekStart, hours: cents / 100 };
    });
  }

  const allowed = new Set(weeksTouchingRange(input.startDate, input.endDate));
  return (input.manualWeeks ?? [])
    .filter((row) => allowed.has(row.weekStart) && row.hours > 0)
    .map((row) => ({ weekStart: row.weekStart, hours: roundHours(row.hours) }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Done work keeps hours through the week of `completedOn` and drops later weeks. */
export function expandAllocations(input: AllocationInput): WeekHours[] {
  let rows = expandRaw(input).filter((row) => row.hours > 0);
  if (input.completedOn) {
    const keepUntil = weekStartOf(input.completedOn);
    rows = rows.filter((row) => row.weekStart <= keepUntil);
  }
  return rows;
}
