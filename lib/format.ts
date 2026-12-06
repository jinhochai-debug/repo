import { weekStartOf } from "./domain/weeks";

export function formatHours(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export function formatPercent(rate: number | null): string {
  if (rate === null) return "";
  return `${Math.round(rate * 100)}%`;
}

export function formatWeekLabel(weekStart: string): string {
  const end = new Date(`${weekStart}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  const startLabel = `${Number(weekStart.slice(5, 7))}/${Number(weekStart.slice(8, 10))}`;
  const endLabel = `${end.getUTCMonth() + 1}/${end.getUTCDate()}`;
  return `${startLabel}–${endLabel}`;
}

export function formatSlot(slotStart: string): string {
  const date = slotStart.slice(0, 10);
  const time = slotStart.slice(11, 16);
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${time}`;
}

export function monthLabel(year: number, month: number): string {
  return `${year}년 ${month}월`;
}

export const STATUS_LABEL: Record<string, string> = {
  planned: "예정",
  active: "진행",
  blocked: "막힘",
  done: "완료",
};

export const MODE_LABEL: Record<string, string> = {
  weekly_fixed: "매주 고정",
  spread_total: "총시간 균등",
  manual_weeks: "주차별 입력",
};

export const MEETING_STATUS_LABEL: Record<string, string> = {
  draft: "초안",
  collecting: "회신 중",
  scheduled: "확정",
  cancelled: "취소",
};

export const REASON_LABEL: Record<string, string> = {
  leave: "휴가",
  short: "단축",
  other: "기타",
};

export const BAND_CLASS: Record<string, string> = {
  slack: "bg-slack text-slackink",
  ok: "bg-ok text-okink",
  overload: "bg-over text-overink",
  anomaly: "bg-over text-overink",
  leave: "bg-leave text-leaveink",
};

export function weekOfSlot(slotStart: string): string {
  return weekStartOf(slotStart.slice(0, 10));
}
