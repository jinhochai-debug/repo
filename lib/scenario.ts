import { isCivilDate, weekStartOf } from "./domain/weeks";

export type Scenario = {
  title: string;
  categoryId: string;
  tagIds: string[];
  startDate: string;
  endDate: string;
  mode: "weekly_fixed" | "spread_total";
  weeklyHours: number | null;
  totalHours: number | null;
};

export function scenarioFromSearch(search: Record<string, string | string[] | undefined>): Scenario | null {
  const one = (key: string) => {
    const value = search[key];
    return Array.isArray(value) ? value[0] ?? "" : value ?? "";
  };
  const title = one("title").trim();
  const categoryId = one("categoryId");
  const startDate = one("startDate");
  const endDate = one("endDate");
  const mode = one("mode") === "spread_total" ? "spread_total" : "weekly_fixed";
  if (!title || !categoryId || !isCivilDate(startDate) || !isCivilDate(endDate) || endDate < startDate) return null;
  const weeklyHours = Number(one("weeklyHours"));
  const totalHours = Number(one("totalHours"));
  const tags = search.tagIds;
  const tagIds = (Array.isArray(tags) ? tags : tags ? [tags] : []).filter(Boolean);
  return {
    title,
    categoryId,
    tagIds,
    startDate,
    endDate,
    mode,
    weeklyHours: mode === "weekly_fixed" && Number.isFinite(weeklyHours) ? weeklyHours : null,
    totalHours: mode === "spread_total" && Number.isFinite(totalHours) ? totalHours : null,
  };
}

export function scenarioFromForm(form: FormData): Scenario | null {
  const search: Record<string, string | string[]> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string") continue;
    if (key === "tagIds") {
      const current = search.tagIds;
      search.tagIds = [...(Array.isArray(current) ? current : current ? [current] : []), value];
    } else {
      search[key] = value;
    }
  }
  return scenarioFromSearch(search);
}

export function scenarioToQuery(scenario: Scenario, extra: Record<string, string | string[]> = {}): string {
  const params = new URLSearchParams();
  params.set("title", scenario.title);
  params.set("categoryId", scenario.categoryId);
  params.set("startDate", scenario.startDate);
  params.set("endDate", scenario.endDate);
  params.set("mode", scenario.mode);
  if (scenario.weeklyHours != null) params.set("weeklyHours", String(scenario.weeklyHours));
  if (scenario.totalHours != null) params.set("totalHours", String(scenario.totalHours));
  for (const tag of scenario.tagIds) params.append("tagIds", tag);
  for (const [key, value] of Object.entries(extra)) {
    if (Array.isArray(value)) for (const item of value) params.append(key, item);
    else params.set(key, value);
  }
  return params.toString();
}

export function scenarioWeekStarts(startDate: string, endDate: string): string[] {
  const weeks: string[] = [];
  let cursor = weekStartOf(startDate);
  const last = weekStartOf(endDate);
  while (cursor <= last) {
    weeks.push(cursor);
    const next = new Date(`${cursor}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 7);
    cursor = next.toISOString().slice(0, 10);
  }
  return weeks;
}
