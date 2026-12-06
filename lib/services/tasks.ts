import { randomUUID } from "crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { tasks, taskSkillTags, taskWeekAllocations } from "../db/schema";
import { expandAllocations, type AllocationMode } from "../domain/allocation";
import { isCivilDate, weekStartOf } from "../domain/weeks";
import { loadFigures } from "./load";

const taskSchema = z.object({
  title: z.string().trim().min(1, "제목을 입력하세요."),
  categoryId: z.string().min(1, "분류를 고르세요."),
  assigneeId: z.string().min(1, "담당을 고르세요."),
  status: z.enum(["planned", "active", "blocked", "done"]),
  mode: z.enum(["weekly_fixed", "spread_total", "manual_weeks"]),
  startDate: z.string().refine(isCivilDate, "시작일이 올바르지 않습니다."),
  endDate: z.string().refine(isCivilDate, "종료일이 올바르지 않습니다."),
  weeklyHours: z.number().nullable(),
  totalHours: z.number().nullable(),
  completedOn: z.string().nullable(),
  note: z.string(),
  tagIds: z.array(z.string()),
  manualWeeks: z.array(z.object({ weekStart: z.string(), hours: z.number() })),
  assignedDespiteOverload: z.boolean().optional(),
});

export type TaskInput = z.infer<typeof taskSchema>;

export function parseTaskInput(input: TaskInput): { ok: true; value: TaskInput } | { ok: false; error: string } {
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "입력을 확인하세요." };
  const value = parsed.data;
  if (value.endDate < value.startDate) return { ok: false, error: "종료일이 시작일보다 앞섭니다." };
  if (value.mode === "weekly_fixed" && !(value.weeklyHours != null && value.weeklyHours > 0 && value.weeklyHours <= 60)) {
    return { ok: false, error: "주당 시간은 0보다 크고 60 이하여야 합니다." };
  }
  if (value.mode === "spread_total" && !(value.totalHours != null && value.totalHours > 0)) {
    return { ok: false, error: "총시간을 입력하세요." };
  }
  if (value.status === "done" && !value.completedOn) return { ok: false, error: "완료일을 입력하세요." };
  if (value.completedOn && !isCivilDate(value.completedOn)) return { ok: false, error: "완료일이 올바르지 않습니다." };
  return { ok: true, value };
}

export function previewTask(input: TaskInput) {
  const parsed = parseTaskInput(input);
  if (!parsed.ok) return parsed;
  const rows = expandAllocations({
    mode: parsed.value.mode as AllocationMode,
    startDate: parsed.value.startDate,
    endDate: parsed.value.endDate,
    weeklyHours: parsed.value.weeklyHours,
    totalHours: parsed.value.totalHours,
    manualWeeks: parsed.value.manualWeeks,
    completedOn: parsed.value.status === "done" ? parsed.value.completedOn : null,
  });
  return { ok: true as const, rows };
}

function wouldOverload(assigneeId: string, rows: { weekStart: string; hours: number }[], ignoreTaskId?: string) {
  const weeks = rows.map((row) => row.weekStart);
  const figures = loadFigures(weeks, ignoreTaskId);
  return rows.some((row) => {
    const figure = figures.get(`${assigneeId}|${row.weekStart}`);
    if (!figure) return false;
    return figure.capacity <= 0 || figure.load + row.hours > figure.capacity + 1e-9;
  });
}

export function saveTask(input: TaskInput, existingId?: string) {
  const id = existingId || randomUUID();
  const preview = previewTask(input);
  if (!preview.ok) return preview;
  const db = getDb();
  const overload = input.assignedDespiteOverload || wouldOverload(input.assigneeId, preview.rows, id);
  const now = new Date().toISOString();
  db.transaction((tx) => {
    const existing = tx.select().from(tasks).where(eq(tasks.id, id)).get();
    const values = {
      title: input.title.trim(),
      categoryId: input.categoryId,
      assigneeId: input.assigneeId,
      status: input.status,
      mode: input.mode,
      startDate: input.startDate,
      endDate: input.endDate,
      weeklyHours: input.mode === "weekly_fixed" ? input.weeklyHours : null,
      totalHours: input.mode === "spread_total" ? input.totalHours : null,
      completedOn: input.status === "done" ? input.completedOn : null,
      assignedDespiteOverload: overload,
      note: input.note,
    };
    if (existing) tx.update(tasks).set(values).where(eq(tasks.id, id)).run();
    else tx.insert(tasks).values({ id, ...values, createdAt: now }).run();
    tx.delete(taskSkillTags).where(eq(taskSkillTags.taskId, id)).run();
    for (const tagId of input.tagIds) tx.insert(taskSkillTags).values({ taskId: id, tagId }).run();
    tx.delete(taskWeekAllocations).where(eq(taskWeekAllocations.taskId, id)).run();
    for (const row of preview.rows) {
      tx.insert(taskWeekAllocations)
        .values({
          id: randomUUID(),
          taskId: id,
          memberId: input.assigneeId,
          weekStart: row.weekStart,
          hours: row.hours,
        })
        .run();
    }
  });
  return { ok: true as const, id };
}

export function listTasks() {
  const db = getDb();
  return db.select().from(tasks).all().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getTask(id: string) {
  const db = getDb();
  const task = db.select().from(tasks).where(eq(tasks.id, id)).get();
  if (!task) return null;
  const tags = db.select().from(taskSkillTags).where(eq(taskSkillTags.taskId, id)).all();
  const weeks = db.select().from(taskWeekAllocations).where(eq(taskWeekAllocations.taskId, id)).all();
  return { task, tagIds: tags.map((row) => row.tagId), weeks };
}

export function taskInputFromRecord(id: string): TaskInput | null {
  const found = getTask(id);
  if (!found) return null;
  return {
    title: found.task.title,
    categoryId: found.task.categoryId,
    assigneeId: found.task.assigneeId,
    status: found.task.status,
    mode: found.task.mode,
    startDate: found.task.startDate,
    endDate: found.task.endDate,
    weeklyHours: found.task.weeklyHours,
    totalHours: found.task.totalHours,
    completedOn: found.task.completedOn,
    note: found.task.note,
    tagIds: found.tagIds,
    manualWeeks: found.weeks.map((row) => ({ weekStart: row.weekStart, hours: row.hours })),
    assignedDespiteOverload: found.task.assignedDespiteOverload,
  };
}

export function activeCategoryAssignees(categoryId: string) {
  const db = getDb();
  return new Set(
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.categoryId, categoryId), eq(tasks.status, "active")))
      .all()
      .map((task) => task.assigneeId),
  );
}

export function tasksTouchingWeeks(memberId: string, weekStarts: string[]) {
  if (weekStarts.length === 0) return [];
  const db = getDb();
  const rows = db
    .select()
    .from(taskWeekAllocations)
    .where(and(eq(taskWeekAllocations.memberId, memberId), inArray(taskWeekAllocations.weekStart, weekStarts)))
    .all();
  const taskIds = [...new Set(rows.map((row) => row.taskId))];
  if (taskIds.length === 0) return [];
  const titles = new Map(db.select().from(tasks).where(inArray(tasks.id, taskIds)).all().map((task) => [task.id, task]));
  return rows.map((row) => ({
    ...row,
    title: titles.get(row.taskId)?.title ?? "",
    status: titles.get(row.taskId)?.status ?? "active",
  }));
}

export function weekKey(date: string) {
  return weekStartOf(date);
}
