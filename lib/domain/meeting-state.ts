export type MeetingStatus = "draft" | "collecting" | "scheduled" | "cancelled";

export type MeetingState = {
  status: MeetingStatus;
  decidedSlotStart: string | null;
};

export type MeetingTransition =
  | { status: MeetingStatus; decidedSlotStart: string | null; clearLoads: boolean }
  | { error: string };

export function transitionMeeting(
  state: MeetingState,
  action: "send" | "confirm" | "reopen" | "cancel",
  slotStart?: string,
): MeetingTransition {
  if (action === "send") {
    if (state.status !== "draft") return { error: "초안인 미팅만 문의를 보낼 수 있습니다." };
    return { status: "collecting", decidedSlotStart: null, clearLoads: false };
  }
  if (action === "confirm") {
    if (state.status !== "collecting") return { error: "회신 중인 미팅만 확정할 수 있습니다." };
    if (!slotStart) return { error: "확정할 시간을 고르세요." };
    return { status: "scheduled", decidedSlotStart: slotStart, clearLoads: false };
  }
  if (action === "reopen") {
    if (state.status !== "scheduled") return { error: "확정된 미팅만 재조정할 수 있습니다." };
    return { status: "collecting", decidedSlotStart: null, clearLoads: true };
  }
  if (state.status !== "collecting" && state.status !== "scheduled" && state.status !== "draft") {
    return { error: "이미 취소된 미팅입니다." };
  }
  return { status: "cancelled", decidedSlotStart: null, clearLoads: state.status === "scheduled" };
}
