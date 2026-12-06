import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "sched-"));
process.env.SCHEDULING_DB = path.join(dir, "test.sqlite");

type DbModule = typeof import("../db");
type MeetingModule = typeof import("./meetings");

let meetings: MeetingModule;
let getDb: DbModule["getDb"];

beforeAll(async () => {
  const dbMod = await import("../db");
  getDb = dbMod.getDb;
  getDb();
  meetings = await import("./meetings");
});

afterAll(() => {
  delete process.env.SCHEDULING_DB;
});

describe("meeting load", () => {
  it("requires a second confirm when a slot overlaps an existing meeting", async () => {
    const db = getDb();
    const { meetings: meetingTable } = await import("../db/schema");
    const seed = db.select().from(meetingTable).all().find((row) => row.id === "seed-weekly");
    expect(seed?.decidedSlotStart).toBeTruthy();
    const created = meetings.createMeeting("m-11", {
      category: "내부",
      title: "겹침",
      agenda: "",
      durationMinutes: 60,
      windowStartDate: seed!.decidedSlotStart!.slice(0, 10),
      windowEndDate: seed!.decidedSlotStart!.slice(0, 10),
      dayStartMinute: 9 * 60,
      dayEndMinute: 12 * 60,
      replyDeadline: null,
      autoConfirm: false,
      attendees: [{ memberId: "m-01", role: "required" }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const sent = await meetings.sendMeeting(created.id, "m-11");
    expect(sent.ok).toBe(true);
    const denied = await meetings.confirmMeeting(created.id, "m-01", seed!.decidedSlotStart!, false);
    expect(denied.ok).toBe(false);
    const forced = await meetings.confirmMeeting(created.id, "m-11", seed!.decidedSlotStart!, false);
    expect(forced).toMatchObject({ ok: false, needAck: true });
    const other = "2099-01-05T09:00:00+09:00";
    const stranger = await meetings.confirmMeeting(created.id, "m-02", other, true);
    expect(stranger.ok).toBe(false);
  });

  it("schedules the only confirmed time, and leaves several confirmed times for the proposer", async () => {
    const created = meetings.createMeeting("m-00", {
      category: "내부",
      title: "자동",
      agenda: "",
      durationMinutes: 60,
      windowStartDate: "2026-12-21",
      windowEndDate: "2026-12-21",
      dayStartMinute: 9 * 60,
      dayEndMinute: 11 * 60,
      replyDeadline: null,
      autoConfirm: false,
      attendees: [
        { memberId: "m-12", role: "required" },
        { memberId: "m-13", role: "required" },
      ],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await meetings.sendMeeting(created.id, "m-00");
    await meetings.saveReplies(created.id, "m-12", [{ slotStart: "2026-12-21T09:00:00+09:00", response: "available" }]);
    const onlyOne = await meetings.saveReplies(created.id, "m-13", [{ slotStart: "2026-12-21T09:00:00+09:00", response: "available" }]);
    expect(onlyOne).toMatchObject({ ok: true, scheduled: true });
    expect(meetings.getMeetingDetail(created.id, "m-00")?.meeting.decidedSlotStart).toBe("2026-12-21T09:00:00+09:00");
    const { calendarEntries, meetingLoads } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    const placed = getDb().select().from(calendarEntries).where(eq(calendarEntries.meetingId, created.id)).all();
    expect(placed).toHaveLength(4);
    expect(placed.every((row) => row.kind === "work" && row.category === "내부" && row.title === "자동")).toBe(true);
    expect(getDb().select().from(meetingLoads).where(eq(meetingLoads.meetingId, created.id)).all()).toHaveLength(2);
    await meetings.reopenMeeting(created.id, "m-00");
    expect(getDb().select().from(meetingLoads).where(eq(meetingLoads.meetingId, created.id)).all()).toHaveLength(0);
    expect(getDb().select().from(calendarEntries).where(eq(calendarEntries.meetingId, created.id)).all()).toHaveLength(0);

    await meetings.saveReplies(created.id, "m-12", [
      { slotStart: "2026-12-21T09:00:00+09:00", response: "unavailable" },
      { slotStart: "2026-12-21T09:30:00+09:00", response: "unavailable" },
    ]);
    await meetings.saveReplies(created.id, "m-13", [
      { slotStart: "2026-12-21T09:00:00+09:00", response: "available" },
      { slotStart: "2026-12-21T09:30:00+09:00", response: "available" },
    ]);
    const both = await meetings.saveReplies(created.id, "m-12", [
      { slotStart: "2026-12-21T09:00:00+09:00", response: "available" },
      { slotStart: "2026-12-21T09:30:00+09:00", response: "available" },
    ]);
    expect(both).toMatchObject({ ok: true, scheduled: false });
    const decided = await meetings.confirmMeeting(created.id, "m-00", "2026-12-21T09:30:00+09:00", false);
    expect(decided.ok).toBe(true);
    const chosen = getDb().select().from(calendarEntries).where(eq(calendarEntries.meetingId, created.id)).all();
    expect(chosen.map((row) => row.startMinute).sort()).toEqual([570, 570, 600, 600]);
    await meetings.cancelMeeting(created.id, "m-00");
    expect(meetings.getMeetingDetail(created.id, "m-00")?.meeting.status).toBe("cancelled");
    expect(getDb().select().from(calendarEntries).where(eq(calendarEntries.meetingId, created.id)).all()).toHaveLength(0);
  });
});
