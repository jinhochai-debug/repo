import { and, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "../db";
import { capacityExceptions, meetingLoads, members, taskWeekAllocations } from "../db/schema";

export type LoadFigure = {
  capacity: number;
  taskHours: number;
  meetingHours: number;
  load: number;
};

export function loadFigures(weekStarts: string[], ignoreTaskId?: string): Map<string, LoadFigure> {
  const db = getDb();
  const people = db.select().from(members).all();
  const exceptions = weekStarts.length
    ? db.select().from(capacityExceptions).where(inArray(capacityExceptions.weekStart, weekStarts)).all()
    : [];
  const allocations = weekStarts.length
    ? db
        .select()
        .from(taskWeekAllocations)
        .where(
          ignoreTaskId
            ? and(inArray(taskWeekAllocations.weekStart, weekStarts), ne(taskWeekAllocations.taskId, ignoreTaskId))
            : inArray(taskWeekAllocations.weekStart, weekStarts),
        )
        .all()
    : [];
  const loads = weekStarts.length
    ? db.select().from(meetingLoads).where(inArray(meetingLoads.weekStart, weekStarts)).all()
    : [];

  const exceptionKey = new Map(exceptions.map((row) => [`${row.memberId}|${row.weekStart}`, row.hours]));
  const figures = new Map<string, LoadFigure>();
  for (const person of people) {
    for (const week of weekStarts) {
      const key = `${person.id}|${week}`;
      const capacity = exceptionKey.get(key) ?? person.weeklyHours;
      figures.set(key, { capacity, taskHours: 0, meetingHours: 0, load: 0 });
    }
  }
  for (const row of allocations) {
    const figure = figures.get(`${row.memberId}|${row.weekStart}`);
    if (!figure) continue;
    figure.taskHours += row.hours;
    figure.load += row.hours;
  }
  for (const row of loads) {
    const figure = figures.get(`${row.memberId}|${row.weekStart}`);
    if (!figure) continue;
    figure.meetingHours += row.hours;
    figure.load += row.hours;
  }
  return figures;
}
