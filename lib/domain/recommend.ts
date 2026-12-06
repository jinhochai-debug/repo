import { roundHours, type WeekHours } from "./allocation";

export type RecommendWeek = {
  weekStart: string;
  capacity: number;
  currentLoad: number;
  needed: number;
};

export type Recommendation = {
  memberId: string;
  name: string;
  feasible: boolean;
  tightestRemaining: number;
  tagMatches: number;
  tagRequired: number;
  sameCategoryActive: boolean;
  reason: string;
  weeks: {
    weekStart: string;
    before: number;
    after: number;
    needed: number;
    capacity: number;
  }[];
};

function formatShort(weekStart: string): string {
  const [, month, day] = weekStart.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function formatHours(value: number): string {
  const rounded = roundHours(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export function assessMember(input: {
  memberId: string;
  name: string;
  weeks: RecommendWeek[];
  memberTagIds: string[];
  requiredTagIds: string[];
  sameCategoryActive: boolean;
}): Recommendation {
  const neededWeeks = input.weeks.filter((week) => week.needed > 0);
  const tightest = [...neededWeeks].sort((a, b) => {
    const remainingA = a.capacity - a.currentLoad;
    const remainingB = b.capacity - b.currentLoad;
    if (Math.abs(remainingA - remainingB) > 1e-9) return remainingA - remainingB;
    return a.weekStart.localeCompare(b.weekStart);
  })[0];

  const feasible =
    neededWeeks.length > 0 &&
    neededWeeks.every((week) => {
      const remaining = week.capacity - week.currentLoad;
      return week.capacity > 0 && remaining + 1e-9 >= week.needed;
    });

  const tagMatches = input.requiredTagIds.filter((tag) => input.memberTagIds.includes(tag)).length;
  const leaveWeeks = input.weeks.filter((week) => week.capacity <= 0).map((week) => week.weekStart);
  const sentences = [
    tightest
      ? `가장 빡빡한 주 ${formatShort(tightest.weekStart)} 잔여 ${formatHours(tightest.capacity - tightest.currentLoad)}시간, 그 주 필요 ${formatHours(tightest.needed)}시간`
      : "배정할 주가 없음",
    input.requiredTagIds.length === 0 ? "태그 조건 없음" : `태그 ${tagMatches}/${input.requiredTagIds.length}`,
    input.sameCategoryActive ? "같은 분류 업무 있음" : "같은 분류 업무 없음",
  ];
  if (leaveWeeks.length > 0) sentences.push(`${leaveWeeks.map(formatShort).join(", ")} 주 휴가`);

  return {
    memberId: input.memberId,
    name: input.name,
    feasible,
    tightestRemaining: tightest ? tightest.capacity - tightest.currentLoad : Number.NEGATIVE_INFINITY,
    tagMatches,
    tagRequired: input.requiredTagIds.length,
    sameCategoryActive: input.sameCategoryActive,
    reason: `${sentences.join(". ")}.`,
    weeks: input.weeks.map((week) => ({
      weekStart: week.weekStart,
      before: roundHours(week.currentLoad),
      after: roundHours(week.currentLoad + week.needed),
      needed: roundHours(week.needed),
      capacity: week.capacity,
    })),
  };
}

export function rankRecommendations(rows: Recommendation[]): Recommendation[] {
  return [...rows].sort((a, b) => {
    if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
    if (Math.abs(a.tightestRemaining - b.tightestRemaining) > 1e-9) {
      return b.tightestRemaining - a.tightestRemaining;
    }
    if (a.tagMatches !== b.tagMatches) return b.tagMatches - a.tagMatches;
    if (a.sameCategoryActive !== b.sameCategoryActive) return a.sameCategoryActive ? -1 : 1;
    return a.name.localeCompare(b.name, "ko");
  });
}

export function neededByWeek(rows: WeekHours[]): Map<string, number> {
  return new Map(rows.map((row) => [row.weekStart, row.hours]));
}
