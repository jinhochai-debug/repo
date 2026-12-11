import { addDays, isWeekday, seoulDateTime } from "./weeks";

export const DURATIONS = [30, 60, 90, 120, 150, 180, 210, 240] as const;

export function generateSlots(input: {
  windowStartDate: string;
  windowEndDate: string;
  dayStartMinute: number;
  dayEndMinute: number;
  durationMinutes: number;
}): string[] {
  if (input.windowEndDate < input.windowStartDate) return [];
  if (input.durationMinutes <= 0) return [];
  if (input.dayEndMinute - input.dayStartMinute < input.durationMinutes) return [];

  const slots: string[] = [];
  let date = input.windowStartDate;
  while (date <= input.windowEndDate) {
    if (isWeekday(date)) {
      for (
        let minute = input.dayStartMinute;
        minute + input.durationMinutes <= input.dayEndMinute;
        minute += 30
      ) {
        slots.push(seoulDateTime(date, minute));
      }
    }
    date = addDays(date, 1);
  }
  return slots;
}

export function slotEndMs(slotStart: string, durationMinutes: number): number {
  return new Date(slotStart).getTime() + durationMinutes * 60_000;
}

export function rangesOverlap(startA: string, durationA: number, startB: string, durationB: number): boolean {
  const a0 = new Date(startA).getTime();
  const b0 = new Date(startB).getTime();
  return a0 < slotEndMs(startB, durationB) && b0 < slotEndMs(startA, durationA);
}
