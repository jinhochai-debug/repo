import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "fs";
import path from "path";
import * as schema from "./schema";

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  email TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager', 'member')),
  weekly_capacity_hours REAL NOT NULL DEFAULT 40,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS skill_tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS member_skill_tags (
  member_id TEXT NOT NULL REFERENCES members(id),
  skill_tag_id TEXT NOT NULL REFERENCES skill_tags(id),
  PRIMARY KEY (member_id, skill_tag_id)
);
CREATE TABLE IF NOT EXISTS capacity_exceptions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  week_start TEXT NOT NULL,
  hours REAL NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('leave', 'short', 'other')),
  UNIQUE (member_id, week_start)
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assignee_id TEXT NOT NULL REFERENCES members(id),
  category_id TEXT NOT NULL REFERENCES categories(id),
  status TEXT NOT NULL CHECK (status IN ('planned', 'active', 'blocked', 'done')),
  allocation_mode TEXT NOT NULL CHECK (allocation_mode IN ('weekly_fixed', 'spread_total', 'manual_weeks')),
  weekly_hours REAL,
  total_hours REAL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  completed_on TEXT,
  assigned_despite_overload INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS task_skill_tags (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  skill_tag_id TEXT NOT NULL REFERENCES skill_tags(id),
  PRIMARY KEY (task_id, skill_tag_id)
);
CREATE TABLE IF NOT EXISTS task_week_allocations (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id),
  week_start TEXT NOT NULL,
  hours REAL NOT NULL,
  UNIQUE (task_id, week_start)
);
CREATE INDEX IF NOT EXISTS idx_alloc_week ON task_week_allocations(week_start);
CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  agenda TEXT NOT NULL DEFAULT '',
  proposer_id TEXT NOT NULL REFERENCES members(id),
  status TEXT NOT NULL CHECK (status IN ('draft', 'collecting', 'scheduled', 'cancelled')),
  duration_minutes INTEGER NOT NULL,
  window_start_date TEXT NOT NULL,
  window_end_date TEXT NOT NULL,
  day_start_minute INTEGER NOT NULL,
  day_end_minute INTEGER NOT NULL,
  reply_deadline TEXT,
  auto_confirm INTEGER NOT NULL DEFAULT 0,
  decided_slot_start TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meeting_attendees (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id),
  role TEXT NOT NULL CHECK (role IN ('required', 'optional')),
  UNIQUE (meeting_id, member_id)
);
CREATE TABLE IF NOT EXISTS meeting_candidate_slots (
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  slot_start TEXT NOT NULL,
  PRIMARY KEY (meeting_id, slot_start)
);
CREATE TABLE IF NOT EXISTS availability_replies (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id),
  slot_start TEXT NOT NULL,
  response TEXT NOT NULL CHECK (response IN ('available', 'unavailable')),
  reason TEXT,
  conflicting_meeting_id TEXT,
  UNIQUE (meeting_id, member_id, slot_start)
);
CREATE TABLE IF NOT EXISTS meeting_loads (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  week_start TEXT NOT NULL,
  hours REAL NOT NULL,
  UNIQUE (member_id, meeting_id)
);
CREATE INDEX IF NOT EXISTS idx_load_week ON meeting_loads(week_start);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  recipient_id TEXT NOT NULL REFERENCES members(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  href TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_note_recipient ON notifications(recipient_id);
CREATE TABLE IF NOT EXISTS calendar_entries (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  date TEXT NOT NULL,
  start_minute INTEGER NOT NULL,
  end_minute INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('work', 'private')),
  category TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  meeting_id TEXT,
  UNIQUE (member_id, date, start_minute)
);
CREATE INDEX IF NOT EXISTS idx_calendar_member_date ON calendar_entries(member_id, date);
CREATE TABLE IF NOT EXISTS day_leaves (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('annual', 'half1', 'half2')),
  UNIQUE (member_id, date)
);
CREATE INDEX IF NOT EXISTS idx_day_leave_date ON day_leaves(date);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  expires_at TEXT NOT NULL
);
`;

function openDatabase() {
  const file = process.env.SCHEDULING_DB ?? path.join(process.cwd(), "data", "scheduling.sqlite");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(INIT_SQL);
  const columns = sqlite.prepare("PRAGMA table_info(calendar_entries)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "category")) {
    sqlite.exec("ALTER TABLE calendar_entries ADD COLUMN category TEXT NOT NULL DEFAULT ''");
  }
  sqlite.exec("UPDATE calendar_entries SET category = '개인' WHERE kind = 'private' AND category = ''");
  sqlite.exec("UPDATE calendar_entries SET category = '내부' WHERE kind = 'work' AND category = ''");
  sqlite.exec("UPDATE calendar_entries SET category = '투자' WHERE category = 'IC'");
  sqlite.exec("UPDATE meetings SET category = '투자' WHERE category = 'IC'");
  const meetingColumns = sqlite.prepare("PRAGMA table_info(meetings)").all() as { name: string }[];
  if (!meetingColumns.some((column) => column.name === "category")) {
    sqlite.exec("ALTER TABLE meetings ADD COLUMN category TEXT NOT NULL DEFAULT ''");
  }
  const calendarColumns = sqlite.prepare("PRAGMA table_info(calendar_entries)").all() as { name: string }[];
  if (!calendarColumns.some((column) => column.name === "meeting_id")) {
    sqlite.exec("ALTER TABLE calendar_entries ADD COLUMN meeting_id TEXT");
  }
  return drizzle(sqlite, { schema });
}

const globalDb = globalThis as unknown as { __schedulingDb?: ReturnType<typeof openDatabase> };

export function getDb() {
  if (!globalDb.__schedulingDb) globalDb.__schedulingDb = openDatabase();
  return globalDb.__schedulingDb;
}

export type Db = ReturnType<typeof getDb>;
