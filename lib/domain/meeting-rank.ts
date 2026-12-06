export type AttendeeRole = "required" | "optional";

export type SlotReply = {
  memberId: string;
  slotStart: string;
  response: "available" | "unavailable";
  reason?: "existing_meeting" | null;
};

export type RankedSlot = {
  slotStart: string;
  requiredTotal: number;
  requiredAvailable: number;
  requiredUnavailable: number;
  unknownRequired: number;
  optionalTotal: number;
  optionalAvailable: number;
  blockedByExisting: boolean;
};

export function mergeConflicts(
  replies: SlotReply[],
  conflicts: { memberId: string; slotStart: string }[],
): SlotReply[] {
  const forced = new Set(conflicts.map((row) => `${row.memberId}|${row.slotStart}`));
  const kept = replies.filter((reply) => !forced.has(`${reply.memberId}|${reply.slotStart}`));
  const extra: SlotReply[] = conflicts.map((row) => ({
    memberId: row.memberId,
    slotStart: row.slotStart,
    response: "unavailable",
    reason: "existing_meeting",
  }));
  return [...kept, ...extra];
}

export function rankSlots(
  slots: string[],
  attendees: { memberId: string; role: AttendeeRole }[],
  replies: SlotReply[],
): RankedSlot[] {
  const byKey = new Map(replies.map((reply) => [`${reply.memberId}|${reply.slotStart}`, reply]));
  const ranked = slots.map((slotStart) => {
    const tally: RankedSlot = {
      slotStart,
      requiredTotal: 0,
      requiredAvailable: 0,
      requiredUnavailable: 0,
      unknownRequired: 0,
      optionalTotal: 0,
      optionalAvailable: 0,
      blockedByExisting: false,
    };
    for (const attendee of attendees) {
      const reply = byKey.get(`${attendee.memberId}|${slotStart}`);
      if (reply?.reason === "existing_meeting") tally.blockedByExisting = true;
      if (attendee.role === "required") {
        tally.requiredTotal += 1;
        if (!reply) tally.unknownRequired += 1;
        else if (reply.response === "available") tally.requiredAvailable += 1;
        else tally.requiredUnavailable += 1;
      } else {
        tally.optionalTotal += 1;
        if (reply?.response === "available") tally.optionalAvailable += 1;
      }
    }
    return tally;
  });

  ranked.sort((a, b) => {
    if (a.requiredAvailable !== b.requiredAvailable) return b.requiredAvailable - a.requiredAvailable;
    if (a.optionalAvailable !== b.optionalAvailable) return b.optionalAvailable - a.optionalAvailable;
    if (a.unknownRequired !== b.unknownRequired) return a.unknownRequired - b.unknownRequired;
    return a.slotStart.localeCompare(b.slotStart);
  });
  return ranked;
}

/** Earliest slot where every required attendee is available and nobody is blocked by a meeting. */
export function pickAutoSlot(ranked: RankedSlot[], enabled: boolean): string | null {
  if (!enabled) return null;
  const eligible = ranked.filter(
    (slot) => slot.requiredTotal > 0 && slot.requiredAvailable === slot.requiredTotal && !slot.blockedByExisting,
  );
  if (eligible.length === 0) return null;
  return [...eligible].sort((a, b) => a.slotStart.localeCompare(b.slotStart))[0].slotStart;
}
