import { integer, primaryKey, real, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

export const members = sqliteTable("members", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  email: text("email"),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["manager", "member"] }).notNull(),
  weeklyHours: real("weekly_capacity_hours").notNull().default(40),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
});

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const skillTags = sqliteTable("skill_tags", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const memberSkillTags = sqliteTable(
  "member_skill_tags",
  {
    memberId: text("member_id").notNull().references(() => members.id),
    tagId: text("skill_tag_id").notNull().references(() => skillTags.id),
  },
  (table) => ({ pk: primaryKey({ columns: [table.memberId, table.tagId] }) }),
);

export const capacityExceptions = sqliteTable(
  "capacity_exceptions",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id").notNull().references(() => members.id),
    weekStart: text("week_start").notNull(),
    hours: real("hours").notNull(),
    reason: text("reason", { enum: ["leave", "short", "other"] }).notNull(),
  },
  (table) => ({ memberWeek: unique().on(table.memberId, table.weekStart) }),
);

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  note: text("description").notNull().default(""),
  assigneeId: text("assignee_id").notNull().references(() => members.id),
  categoryId: text("category_id").notNull().references(() => categories.id),
  status: text("status", { enum: ["planned", "active", "blocked", "done"] }).notNull(),
  mode: text("allocation_mode", { enum: ["weekly_fixed", "spread_total", "manual_weeks"] }).notNull(),
  weeklyHours: real("weekly_hours"),
  totalHours: real("total_hours"),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  completedOn: text("completed_on"),
  assignedDespiteOverload: integer("assigned_despite_overload", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
});

export const taskSkillTags = sqliteTable(
  "task_skill_tags",
  {
    taskId: text("task_id").notNull().references(() => tasks.id),
    tagId: text("skill_tag_id").notNull().references(() => skillTags.id),
  },
  (table) => ({ pk: primaryKey({ columns: [table.taskId, table.tagId] }) }),
);

export const taskWeekAllocations = sqliteTable("task_week_allocations", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => tasks.id),
  memberId: text("member_id").notNull().references(() => members.id),
  weekStart: text("week_start").notNull(),
  hours: real("hours").notNull(),
});

export const meetings = sqliteTable("meetings", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull().default(""),
  agenda: text("agenda").notNull().default(""),
  proposerId: text("proposer_id").notNull().references(() => members.id),
  status: text("status", { enum: ["draft", "collecting", "scheduled", "cancelled"] }).notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  windowStartDate: text("window_start_date").notNull(),
  windowEndDate: text("window_end_date").notNull(),
  dayStartMinute: integer("day_start_minute").notNull(),
  dayEndMinute: integer("day_end_minute").notNull(),
  replyDeadline: text("reply_deadline"),
  autoConfirm: integer("auto_confirm", { mode: "boolean" }).notNull().default(false),
  decidedSlotStart: text("decided_slot_start"),
  createdAt: text("created_at").notNull(),
});

export const meetingAttendees = sqliteTable(
  "meeting_attendees",
  {
    id: text("id").primaryKey(),
    meetingId: text("meeting_id").notNull().references(() => meetings.id),
    memberId: text("member_id").notNull().references(() => members.id),
    role: text("role", { enum: ["required", "optional"] }).notNull(),
  },
  (table) => ({ once: unique().on(table.meetingId, table.memberId) }),
);

export const meetingCandidateSlots = sqliteTable(
  "meeting_candidate_slots",
  {
    meetingId: text("meeting_id").notNull().references(() => meetings.id),
    slotStart: text("slot_start").notNull(),
  },
  (table) => ({ pk: primaryKey({ columns: [table.meetingId, table.slotStart] }) }),
);

export const availabilityReplies = sqliteTable(
  "availability_replies",
  {
    id: text("id").primaryKey(),
    meetingId: text("meeting_id").notNull().references(() => meetings.id),
    memberId: text("member_id").notNull().references(() => members.id),
    slotStart: text("slot_start").notNull(),
    response: text("response", { enum: ["available", "unavailable"] }).notNull(),
    reason: text("reason"),
    conflictingMeetingId: text("conflicting_meeting_id"),
  },
  (table) => ({ once: unique().on(table.meetingId, table.memberId, table.slotStart) }),
);

export const meetingLoads = sqliteTable("meeting_loads", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull().references(() => members.id),
  meetingId: text("meeting_id").notNull().references(() => meetings.id),
  weekStart: text("week_start").notNull(),
  hours: real("hours").notNull(),
});

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  recipientId: text("recipient_id").notNull().references(() => members.id),
  kind: text("type", {
    enum: ["meeting_invite", "meeting_scheduled", "meeting_reopened", "meeting_cancelled"],
  }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  href: text("href").notNull(),
  readAt: text("read_at"),
  createdAt: text("created_at").notNull(),
});

export const dayLeaves = sqliteTable(
  "day_leaves",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id").notNull().references(() => members.id),
    date: text("date").notNull(),
    kind: text("kind", { enum: ["annual", "half1", "half2"] }).notNull(),
  },
  (table) => ({ memberDate: unique().on(table.memberId, table.date) }),
);

export const calendarEntries = sqliteTable("calendar_entries", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull().references(() => members.id),
  date: text("date").notNull(),
  startMinute: integer("start_minute").notNull(),
  endMinute: integer("end_minute").notNull(),
  kind: text("kind", { enum: ["work", "private"] }).notNull(),
  category: text("category").notNull().default(""),
  title: text("title").notNull().default(""),
  meetingId: text("meeting_id"),
});

export const sessions = sqliteTable("sessions", {
  id: text("token").primaryKey(),
  memberId: text("member_id").notNull().references(() => members.id),
  expiresAt: text("expires_at").notNull(),
});
