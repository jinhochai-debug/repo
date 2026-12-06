import { expandAllocations } from "../domain/allocation";
import { assessMember, rankRecommendations, type Recommendation } from "../domain/recommend";
import { weeksTouchingRange } from "../domain/weeks";
import type { Scenario } from "../scenario";
import { listActiveMembers, memberTagMap } from "./catalog";
import { loadFigures } from "./load";
import { activeCategoryAssignees, saveTask, type TaskInput } from "./tasks";

export function scenarioAllocations(scenario: Scenario) {
  return expandAllocations({
    mode: scenario.mode,
    startDate: scenario.startDate,
    endDate: scenario.endDate,
    weeklyHours: scenario.weeklyHours,
    totalHours: scenario.totalHours,
  });
}

export function recommendScenario(scenario: Scenario): Recommendation[] {
  const rows = scenarioAllocations(scenario);
  const needed = new Map(rows.map((row) => [row.weekStart, row.hours]));
  const weeks = weeksTouchingRange(scenario.startDate, scenario.endDate);
  const figures = loadFigures(weeks);
  const tags = memberTagMap();
  const same = activeCategoryAssignees(scenario.categoryId);
  const ranked = listActiveMembers().map((member) =>
    assessMember({
      memberId: member.id,
      name: member.name,
      weeks: weeks.map((weekStart) => {
        const figure = figures.get(`${member.id}|${weekStart}`);
        return {
          weekStart,
          capacity: figure?.capacity ?? member.weeklyHours,
          currentLoad: figure?.load ?? 0,
          needed: needed.get(weekStart) ?? 0,
        };
      }),
      memberTagIds: tags.get(member.id) ?? [],
      requiredTagIds: scenario.tagIds,
      sameCategoryActive: same.has(member.id),
    }),
  );
  return rankRecommendations(ranked);
}

export function confirmScenario(scenario: Scenario, memberId: string, acknowledgeOverload: boolean) {
  const ranked = recommendScenario(scenario);
  const row = ranked.find((item) => item.memberId === memberId);
  if (!row) return { ok: false as const, error: "담당을 찾지 못했습니다." };
  if (!row.feasible && !acknowledgeOverload) return { ok: false as const, needAck: true };
  const input: TaskInput = {
    title: scenario.title,
    categoryId: scenario.categoryId,
    assigneeId: memberId,
    status: "active",
    mode: scenario.mode,
    startDate: scenario.startDate,
    endDate: scenario.endDate,
    weeklyHours: scenario.weeklyHours,
    totalHours: scenario.totalHours,
    completedOn: null,
    note: "",
    tagIds: scenario.tagIds,
    manualWeeks: [],
    assignedDespiteOverload: !row.feasible,
  };
  return saveTask(input);
}
