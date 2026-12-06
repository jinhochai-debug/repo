import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { capacityExceptions, meetingLoads, members, memberSkillTags } from "../db/schema";
import { todayInSeoul, weekStartOf } from "../domain/weeks";
import { listTags } from "./catalog";
import { tasksTouchingWeeks } from "./tasks";

const profileSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요."),
  email: z.string(),
  weeklyHours: z.number().min(0).max(60),
  active: z.boolean(),
});

export function updateMemberProfile(
  id: string,
  input: { name: string; email: string; weeklyHours: number; active: boolean },
) {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "입력을 확인하세요." };
  const db = getDb();
  const taken = db.select().from(members).where(eq(members.name, parsed.data.name)).get();
  if (taken && taken.id !== id) return { ok: false as const, error: "같은 이름이 있습니다." };
  db.update(members)
    .set({
      name: parsed.data.name,
      email: parsed.data.email.trim() || null,
      weeklyHours: parsed.data.weeklyHours,
      active: parsed.data.active,
    })
    .where(eq(members.id, id))
    .run();
  return { ok: true as const };
}

const capacitySchema = z.object({
  weekStart: z.string(),
  hours: z.number().min(0).max(60),
  reason: z.enum(["leave", "short", "other"]),
});

export function saveCapacity(memberId: string, weekStart: string, hours: number, reason: "leave" | "short" | "other") {
  const parsed = capacitySchema.safeParse({ weekStart, hours, reason });
  if (!parsed.success) return { ok: false as const, error: "가용 시간을 확인하세요." };
  const current = weekStartOf(todayInSeoul());
  if (weekStart < current) return { ok: false as const, error: "지난 주의 가용은 바꿀 수 없습니다." };
  const db = getDb();
  db.insert(capacityExceptions)
    .values({ id: randomUUID(), memberId, weekStart, hours, reason })
    .onConflictDoUpdate({
      target: [capacityExceptions.memberId, capacityExceptions.weekStart],
      set: { hours, reason },
    })
    .run();
  return { ok: true as const };
}

export function deleteCapacity(memberId: string, weekStart: string) {
  const current = weekStartOf(todayInSeoul());
  if (weekStart < current) return { ok: false as const, error: "지난 주의 가용은 바꿀 수 없습니다." };
  getDb()
    .delete(capacityExceptions)
    .where(and(eq(capacityExceptions.memberId, memberId), eq(capacityExceptions.weekStart, weekStart)))
    .run();
  return { ok: true as const };
}

export function memberDetail(id: string, weekStarts: string[]) {
  const db = getDb();
  const member = db.select().from(members).where(eq(members.id, id)).get();
  if (!member) return null;
  const exceptions = db.select().from(capacityExceptions).where(eq(capacityExceptions.memberId, id)).all();
  const tags = db.select().from(memberSkillTags).where(eq(memberSkillTags.memberId, id)).all();
  const tagNames = new Map(listTags().map((tag) => [tag.id, tag.name]));
  const meetings = weekStarts.length
    ? db.select().from(meetingLoads).where(eq(meetingLoads.memberId, id)).all().filter((row) => weekStarts.includes(row.weekStart))
    : [];
  return {
    member,
    exceptions,
    tagNames: tags.map((row) => tagNames.get(row.tagId) ?? row.tagId),
    tasks: tasksTouchingWeeks(id, weekStarts),
    meetings,
  };
}
