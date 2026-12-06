import { addDays, addWeeks, todayInSeoul, weekdayIndex, weekStartOf } from "../domain/weeks";
import { formatWeekLabel } from "../format";
import { listActiveMembers } from "./catalog";
import {
  daysOf,
  departmentDayNotes,
  isPersonalCategory,
  listDepartmentEntries,
  listMemberWorkRecords,
  mergeCalendarEntries,
} from "./calendar";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const DEPARTMENT = { id: "department-board", role: "manager", name: "부문" };

function dayLabel(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${WEEKDAY[weekdayIndex(date)]}`;
}

function workLabel(category: string, title: string) {
  const name = title.trim();
  return name && name !== category ? `${category} ${name}` : category;
}

function workOnDates(weekStart: string) {
  const entries = listDepartmentEntries(weekStart, addDays(weekStart, 6)).filter(
    (entry) => entry.kind === "work" && !isPersonalCategory(entry.category),
  );
  const seen = new Set<string>();
  const byDate = new Map<string, string[]>();
  const blocks = mergeCalendarEntries(entries).sort(
    (left, right) => left.date.localeCompare(right.date) || left.startMinute - right.startMinute || left.endMinute - right.endMinute,
  );
  for (const block of blocks) {
    const label = workLabel(block.category, block.title);
    const key = `${block.date}|${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byDate.get(block.date) ?? [];
    list.push(label);
    byDate.set(block.date, list);
  }
  return byDate;
}

export function boardFortnight(today = todayInSeoul()) {
  const current = weekStartOf(today);
  const starts = [current, addWeeks(current, 1)];
  return {
    today,
    current,
    weeks: starts.map((weekStart) => {
      const notes = departmentDayNotes(DEPARTMENT, weekStart, "department");
      const work = workOnDates(weekStart);
      return {
        weekStart,
        range: formatWeekLabel(weekStart),
        days: daysOf(weekStart).map((date) => ({
          date,
          label: dayLabel(date),
          note: notes.get(date) ?? "",
          work: work.get(date) ?? [],
        })),
      };
    }),
  };
}

export function boardWorkHours(today = todayInSeoul()) {
  const records = listMemberWorkRecords(DEPARTMENT, today, "department");
  const weeks = records.weeks.slice(0, 4);
  const people = new Map(listActiveMembers().map((person) => [person.id, person.name]));
  return {
    current: records.current,
    weeks,
    rows: records.rows
      .filter((row) => people.has(row.member.id))
      .map((row) => ({
        id: row.member.id,
        name: row.member.name,
        hours: row.cells.slice(0, 4).map((cell) => cell.hours),
      })),
  };
}
