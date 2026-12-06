import { eq } from "drizzle-orm";
import { addDays, todayInSeoul, weekStartOf } from "../domain/weeks";
import { hashPassword, INITIAL_PASSWORD } from "../password";
import { getDb } from "./connection";
import {
  availabilityReplies,
  capacityExceptions,
  categories,
  meetingAttendees,
  meetingLoads,
  meetings,
  members,
  memberSkillTags,
  skillTags,
  tasks,
  taskSkillTags,
  taskWeekAllocations,
} from "./schema";

const CATEGORIES = [
  ["cat-plan", "기획"],
  ["cat-dev", "개발"],
  ["cat-ops", "운영"],
  ["cat-research", "조사"],
  ["cat-etc", "기타"],
] as const;

const TAGS = [
  ["tag-analysis", "분석"],
  ["tag-writing", "작성"],
  ["tag-coord", "조율"],
  ["tag-dev", "개발"],
  ["tag-design", "설계"],
  ["tag-customer", "고객"],
] as const;

export function seedIfEmpty() {
  const db = getDb();
  const existing = db.select().from(members).all();
  if (existing.length > 0) return;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(INITIAL_PASSWORD);
  const today = todayInSeoul();
  const thisWeek = weekStartOf(today);
  const nextWeek = addDays(thisWeek, 7);
  const weekAfter = addDays(thisWeek, 14);

  db.transaction((tx) => {
    for (const [id, name] of CATEGORIES) tx.insert(categories).values({ id, name }).run();
    for (const [id, name] of TAGS) tx.insert(skillTags).values({ id, name }).run();

    const memberNames = [
      "파트너 A",
      "파트너 B",
      "파트너 C",
      "파트너 D",
      "상무 가",
      "상무 나",
      "상무 다",
      "수석 01",
      "수석 02",
      "수석 03",
      "수석 04",
      "수석 05",
      "수석 06",
      "수석 07",
      "수석 08",
      "선임 01",
      "선임 02",
    ];
    const people: { id: string; name: string; role: "manager" | "member" }[] = [
      { id: "m-00", name: "부문대표", role: "manager" },
      ...memberNames.map((name, index) => ({
        id: `m-${String(index + 1).padStart(2, "0")}`,
        name,
        role: "member" as const,
      })),
    ];
    for (const person of people) {
      tx.insert(members)
        .values({
          id: person.id,
          name: person.name,
          email: null,
          passwordHash,
          role: person.role,
          weeklyHours: 40,
          active: true,
        })
        .run();
    }

    const tagSets = [
      ["tag-analysis", "tag-writing"],
      ["tag-dev", "tag-design"],
      ["tag-coord", "tag-customer"],
      ["tag-analysis", "tag-coord"],
      ["tag-writing", "tag-customer"],
      ["tag-dev", "tag-analysis"],
    ];
    people.forEach((person, index) => {
      for (const tagId of tagSets[index % tagSets.length]) {
        tx.insert(memberSkillTags).values({ memberId: person.id, tagId }).run();
      }
    });

    tx.insert(capacityExceptions)
      .values({ id: "cap-m04", memberId: "m-04", weekStart: thisWeek, hours: 0, reason: "leave" })
      .run();
    tx.insert(capacityExceptions)
      .values({ id: "cap-m09", memberId: "m-09", weekStart: nextWeek, hours: 24, reason: "short" })
      .run();

    const samples: {
      id: string;
      title: string;
      categoryId: string;
      assigneeId: string;
      status: "planned" | "active" | "blocked" | "done";
      mode: "weekly_fixed" | "spread_total" | "manual_weeks";
      startDate: string;
      endDate: string;
      weeklyHours: number | null;
      totalHours: number | null;
      completedOn: string | null;
      tags: string[];
      weeks: { weekStart: string; hours: number }[];
    }[] = [
      {
        id: "task-ops",
        title: "부문 운영",
        categoryId: "cat-ops",
        assigneeId: "m-00",
        status: "active",
        mode: "weekly_fixed",
        startDate: thisWeek,
        endDate: addDays(weekAfter, 4),
        weeklyHours: 12,
        totalHours: null,
        completedOn: null,
        tags: ["tag-coord"],
        weeks: [thisWeek, nextWeek, weekAfter].map((weekStart) => ({ weekStart, hours: 12 })),
      },
      {
        id: "task-dev",
        title: "기능 개발",
        categoryId: "cat-dev",
        assigneeId: "m-01",
        status: "active",
        mode: "weekly_fixed",
        startDate: thisWeek,
        endDate: addDays(nextWeek, 4),
        weeklyHours: 32,
        totalHours: null,
        completedOn: null,
        tags: ["tag-dev", "tag-design"],
        weeks: [thisWeek, nextWeek].map((weekStart) => ({ weekStart, hours: 32 })),
      },
      {
        id: "task-research",
        title: "자료 조사",
        categoryId: "cat-research",
        assigneeId: "m-02",
        status: "active",
        mode: "weekly_fixed",
        startDate: thisWeek,
        endDate: addDays(nextWeek, 4),
        weeklyHours: 16,
        totalHours: null,
        completedOn: null,
        tags: ["tag-analysis"],
        weeks: [thisWeek, nextWeek].map((weekStart) => ({ weekStart, hours: 16 })),
      },
      {
        id: "task-rush",
        title: "긴급 개발",
        categoryId: "cat-dev",
        assigneeId: "m-03",
        status: "active",
        mode: "weekly_fixed",
        startDate: thisWeek,
        endDate: addDays(thisWeek, 4),
        weeklyHours: 45,
        totalHours: null,
        completedOn: null,
        tags: ["tag-dev"],
        weeks: [{ weekStart: thisWeek, hours: 45 }],
      },
      {
        id: "task-handoff",
        title: "운영 인수",
        categoryId: "cat-ops",
        assigneeId: "m-04",
        status: "planned",
        mode: "weekly_fixed",
        startDate: nextWeek,
        endDate: addDays(nextWeek, 4),
        weeklyHours: 24,
        totalHours: null,
        completedOn: null,
        tags: ["tag-coord"],
        weeks: [{ weekStart: nextWeek, hours: 24 }],
      },
      {
        id: "task-spread",
        title: "운영 정비",
        categoryId: "cat-ops",
        assigneeId: "m-05",
        status: "active",
        mode: "spread_total",
        startDate: thisWeek,
        endDate: addDays(weekAfter, 4),
        weeklyHours: null,
        totalHours: 80,
        completedOn: null,
        tags: ["tag-writing"],
        weeks: [
          { weekStart: thisWeek, hours: 26.67 },
          { weekStart: nextWeek, hours: 26.67 },
          { weekStart: weekAfter, hours: 26.66 },
        ],
      },
      {
        id: "task-plan",
        title: "신규 기획",
        categoryId: "cat-plan",
        assigneeId: "m-06",
        status: "planned",
        mode: "weekly_fixed",
        startDate: nextWeek,
        endDate: addDays(weekAfter, 4),
        weeklyHours: 20,
        totalHours: null,
        completedOn: null,
        tags: ["tag-writing", "tag-analysis"],
        weeks: [nextWeek, weekAfter].map((weekStart) => ({ weekStart, hours: 20 })),
      },
      {
        id: "task-blocked",
        title: "협력 일정",
        categoryId: "cat-etc",
        assigneeId: "m-07",
        status: "blocked",
        mode: "weekly_fixed",
        startDate: thisWeek,
        endDate: addDays(thisWeek, 4),
        weeklyHours: 18,
        totalHours: null,
        completedOn: null,
        tags: ["tag-customer"],
        weeks: [{ weekStart: thisWeek, hours: 18 }],
      },
      {
        id: "task-done",
        title: "지난 조사",
        categoryId: "cat-research",
        assigneeId: "m-08",
        status: "done",
        mode: "weekly_fixed",
        startDate: addDays(thisWeek, -14),
        endDate: addDays(thisWeek, 4),
        weeklyHours: 10,
        totalHours: null,
        completedOn: addDays(thisWeek, -1),
        tags: ["tag-analysis"],
        weeks: [
          { weekStart: addDays(thisWeek, -14), hours: 10 },
          { weekStart: addDays(thisWeek, -7), hours: 10 },
        ],
      },
      {
        id: "task-manual",
        title: "집중 작성",
        categoryId: "cat-plan",
        assigneeId: "m-10",
        status: "active",
        mode: "manual_weeks",
        startDate: thisWeek,
        endDate: addDays(nextWeek, 4),
        weeklyHours: null,
        totalHours: null,
        completedOn: null,
        tags: ["tag-writing"],
        weeks: [
          { weekStart: thisWeek, hours: 30 },
          { weekStart: nextWeek, hours: 8 },
        ],
      },
    ];

    for (const task of samples) {
      tx.insert(tasks)
        .values({
          id: task.id,
          title: task.title,
          categoryId: task.categoryId,
          assigneeId: task.assigneeId,
          status: task.status,
          mode: task.mode,
          startDate: task.startDate,
          endDate: task.endDate,
          weeklyHours: task.weeklyHours,
          totalHours: task.totalHours,
          completedOn: task.completedOn,
          assignedDespiteOverload: task.id === "task-rush",
          note: "",
          createdAt: now,
        })
        .run();
      for (const tagId of task.tags) tx.insert(taskSkillTags).values({ taskId: task.id, tagId }).run();
      for (const week of task.weeks) {
        tx.insert(taskWeekAllocations)
          .values({
            id: `${task.id}-${week.weekStart}`,
            taskId: task.id,
            memberId: task.assigneeId,
            weekStart: week.weekStart,
            hours: week.hours,
          })
          .run();
      }
    }

    const slot = `${thisWeek}T10:00:00+09:00`;
    tx.insert(meetings)
      .values({
        id: "seed-weekly",
        title: "주간 점검",
        category: "",
        agenda: "이번 주 진행과 막힌 일",
        proposerId: "m-00",
        status: "scheduled",
        durationMinutes: 60,
        windowStartDate: thisWeek,
        windowEndDate: addDays(thisWeek, 4),
        dayStartMinute: 9 * 60,
        dayEndMinute: 18 * 60,
        replyDeadline: null,
        autoConfirm: false,
        decidedSlotStart: slot,
        createdAt: now,
      })
      .run();
    for (const memberId of ["m-01", "m-02"]) {
      tx.insert(meetingAttendees)
        .values({ id: `seed-weekly-${memberId}`, meetingId: "seed-weekly", memberId, role: "required" })
        .run();
      tx.insert(availabilityReplies)
        .values({
          id: `seed-reply-${memberId}`,
          meetingId: "seed-weekly",
          memberId,
          slotStart: slot,
          response: "available",
          reason: null,
        })
        .run();
      tx.insert(meetingLoads)
        .values({
          id: `seed-weekly-${memberId}`,
          meetingId: "seed-weekly",
          memberId,
          weekStart: thisWeek,
          hours: 1,
        })
        .run();
    }
  });

  console.log(`시드 계정을 만들었습니다. 부문대표 이름: 부문대표 / 초기 비밀번호: ${INITIAL_PASSWORD}`);
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("/lib/db/seed.ts") || entry.endsWith("\\lib\\db\\seed.ts")) {
  seedIfEmpty();
  const db = getDb();
  const count = db.select().from(members).where(eq(members.role, "manager")).all().length;
  if (count === 0) console.error("시드가 관리자를 만들지 못했습니다.");
}
