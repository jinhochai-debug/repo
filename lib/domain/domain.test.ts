import { describe, expect, it } from "vitest";
import { expandAllocations } from "./allocation";
import { pickAutoSlot, rankSlots } from "./meeting-rank";
import { transitionMeeting } from "./meeting-state";
import { assessMember, rankRecommendations } from "./recommend";
import { generateSlots } from "./slots";
import { utilizationOf } from "./utilization";
import { scheduleCalendarWeeks, weekStartOf, weeksOfMonth, weeksTouchingRange } from "./weeks";

describe("weeks", () => {
  it("puts the week of a Thursday Jan 1 into the previous December", () => {
    expect(weekStartOf("2026-01-01")).toBe("2025-12-29");
    expect(weeksOfMonth(2025, 12)).toContain("2025-12-29");
    expect(weeksOfMonth(2026, 1)).not.toContain("2025-12-29");
    expect(weeksOfMonth(2026, 1)[0]).toBe("2026-01-05");
  });

  it("keeps a short first week in the range", () => {
    expect(weeksTouchingRange("2026-12-02", "2026-12-04")).toEqual(["2026-11-30"]);
  });

  it("shows the previous week and the next four weeks", () => {
    expect(scheduleCalendarWeeks("2026-12-06")).toEqual([
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
    ]);
  });
});

describe("allocation", () => {
  it("keeps the full weekly hours on a short first week", () => {
    const rows = expandAllocations({
      mode: "weekly_fixed",
      startDate: "2026-12-02",
      endDate: "2026-12-11",
      weeklyHours: 8,
    });
    expect(rows).toEqual([
      { weekStart: "2026-11-30", hours: 8 },
      { weekStart: "2026-12-07", hours: 8 },
    ]);
  });

  it("gives the remainder to the last week so the sum equals the total", () => {
    const rows = expandAllocations({
      mode: "spread_total",
      startDate: "2024-01-01",
      endDate: "2024-01-09",
      totalHours: 10,
    });
    expect(rows).toEqual([
      { weekStart: "2024-01-01", hours: 7.14 },
      { weekStart: "2024-01-08", hours: 2.86 },
    ]);
    const sum = rows.reduce((total, row) => total + row.hours, 0);
    expect(Math.round(sum * 100)).toBe(1000);
  });

  it("drops weeks after the completion week", () => {
    const rows = expandAllocations({
      mode: "weekly_fixed",
      startDate: "2026-11-30",
      endDate: "2026-12-18",
      weeklyHours: 6,
      completedOn: "2026-12-04",
    });
    expect(rows.map((row) => row.weekStart)).toEqual(["2026-11-30"]);
  });
});

describe("utilization", () => {
  it("classifies the 70 and 100 percent edges", () => {
    expect(utilizationOf(0, 0).band).toBe("leave");
    expect(utilizationOf(1, 0).band).toBe("anomaly");
    expect(utilizationOf(27.99, 40).band).toBe("slack");
    expect(utilizationOf(28, 40).band).toBe("ok");
    expect(utilizationOf(40, 40).band).toBe("ok");
    expect(utilizationOf(40.01, 40).band).toBe("overload");
  });
});

describe("slots and ranking", () => {
  it("does not create weekend, outside-window, or past-end slots", () => {
    const slots = generateSlots({
      windowStartDate: "2026-12-04",
      windowEndDate: "2026-12-07",
      dayStartMinute: 9 * 60,
      dayEndMinute: 10 * 60,
      durationMinutes: 60,
    });
    expect(slots).toEqual(["2026-12-04T09:00:00+09:00", "2026-12-07T09:00:00+09:00"]);
  });

  it("does not count silence as unavailable and auto-picks the earliest full slot", () => {
    const slots = ["2026-12-08T10:00:00+09:00", "2026-12-08T09:00:00+09:00"];
    const attendees = [
      { memberId: "a", role: "required" as const },
      { memberId: "b", role: "required" as const },
    ];
    const ranked = rankSlots(slots, attendees, [
      { memberId: "a", slotStart: slots[1], response: "available" },
      { memberId: "b", slotStart: slots[1], response: "available" },
      { memberId: "a", slotStart: slots[0], response: "available" },
    ]);
    expect(ranked[0].slotStart).toBe(slots[1]);
    expect(ranked.find((row) => row.slotStart === slots[0])?.requiredUnavailable).toBe(0);
    expect(pickAutoSlot(ranked, true)).toBe(slots[1]);
  });

  it("excludes an existing meeting from auto confirm", () => {
    const slot = "2026-12-08T09:00:00+09:00";
    const ranked = rankSlots(
      [slot],
      [{ memberId: "a", role: "required" }],
      [{ memberId: "a", slotStart: slot, response: "unavailable", reason: "existing_meeting" }],
    );
    expect(pickAutoSlot(ranked, true)).toBeNull();
  });
});

describe("meeting transitions", () => {
  it("clears loads on reopen and cancel", () => {
    const reopen = transitionMeeting({ status: "scheduled", decidedSlotStart: "x" }, "reopen");
    const cancel = transitionMeeting({ status: "scheduled", decidedSlotStart: "x" }, "cancel");
    expect(reopen).toMatchObject({ status: "collecting", clearLoads: true, decidedSlotStart: null });
    expect(cancel).toMatchObject({ status: "cancelled", clearLoads: true });
  });
});

describe("recommendations", () => {
  it("keeps an infeasible person and prefers more remaining time", () => {
    const tight = assessMember({
      memberId: "a",
      name: "가",
      weeks: [{ weekStart: "2026-12-07", capacity: 40, currentLoad: 36, needed: 8 }],
      memberTagIds: [],
      requiredTagIds: [],
      sameCategoryActive: false,
    });
    const open = assessMember({
      memberId: "b",
      name: "나",
      weeks: [{ weekStart: "2026-12-07", capacity: 40, currentLoad: 10, needed: 8 }],
      memberTagIds: [],
      requiredTagIds: [],
      sameCategoryActive: false,
    });
    expect(tight.feasible).toBe(false);
    expect(rankRecommendations([tight, open])[0].memberId).toBe("b");
    expect(tight.reason).toContain("잔여 4시간");
  });
});
