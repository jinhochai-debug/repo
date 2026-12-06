import {
  cancelMeetingAction,
  confirmMeetingAction,
  reopenMeetingAction,
  saveRepliesAction,
  sendMeetingAction,
} from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { formatSlot, MEETING_STATUS_LABEL } from "@/lib/format";
import { getMeetingDetail } from "@/lib/services/meetings";
import { Banner, buttonClass, Card, Page } from "@/components/ui";

export default async function MeetingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; needAck?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const detail = getMeetingDetail(id, user.id);
  if (!detail) return <Page title="없는 미팅">미팅을 찾지 못했습니다.</Page>;
  const { meeting } = detail;
  const myReplies = new Map(detail.replies.filter((reply) => reply.memberId === user.id).map((reply) => [reply.slotStart, reply]));

  return (
    <Page title={meeting.title}>
      <Banner text={query.error} />
      <Card>
        <p className="text-sm text-muted">
          {meeting.category ? `${meeting.category} · ` : ""}
          {MEETING_STATUS_LABEL[meeting.status]} · {meeting.durationMinutes}분 · 제안 {detail.proposerName}
        </p>
        {meeting.agenda ? <p className="mt-2 text-sm">{meeting.agenda}</p> : null}
        {meeting.decidedSlotStart ? <p className="mt-2 font-medium">확정 {formatSlot(meeting.decidedSlotStart)}</p> : null}
        {detail.candidates.length > 0 && !meeting.decidedSlotStart ? (
          <p className="mt-2 text-sm">후보 {detail.candidates.map((slot) => formatSlot(slot)).join(" · ")}</p>
        ) : null}
        {detail.deadlineState === "soon" ? <p className="mt-2 text-sm text-okink">회신 기한이 24시간 안에 끝납니다.</p> : null}
        {detail.deadlineState === "overdue" ? <p className="mt-2 text-sm text-overink">회신 기한이 지났습니다. 수집은 계속됩니다.</p> : null}
        {detail.unanswered.length > 0 && meeting.status === "collecting" ? (
          <p className="mt-2 text-sm">필수 미응답: {detail.unanswered.join(", ")}</p>
        ) : null}
        {meeting.status === "draft" && detail.isProposer ? (
          <form action={sendMeetingAction} className="mt-3">
            <input type="hidden" name="id" value={meeting.id} />
            <button className={buttonClass()} type="submit">
              확인 요청
            </button>
          </form>
        ) : null}
      </Card>
      {meeting.status === "collecting" && detail.isAttendee ? (
        <Card>
          <h2 className="mb-1 font-medium">가능한 시간</h2>
          <p className="mb-3 text-sm text-stone-600">되는 시간을 여러 개 고르고 확인을 누릅니다.</p>
          <form action={saveRepliesAction} className="space-y-2 text-sm">
            <input type="hidden" name="id" value={meeting.id} />
            {[...detail.ranked]
              .sort((a, b) => a.slotStart.localeCompare(b.slotStart))
              .map((slot) => {
                const mine = myReplies.get(slot.slotStart);
                const locked = mine?.reason === "existing_meeting";
                return (
                  <label key={slot.slotStart} className="flex items-center gap-2">
                    <input type="hidden" name="candidate" value={slot.slotStart} />
                    <input type="checkbox" name="slot" value={slot.slotStart} defaultChecked={mine?.response === "available"} disabled={locked} />
                    <span>{formatSlot(slot.slotStart)}</span>
                    {locked ? <span className="text-stone-500">이미 잡힌 미팅</span> : null}
                  </label>
                );
              })}
            <button className={buttonClass()} type="submit">
              확인
            </button>
          </form>
        </Card>
      ) : null}
      {detail.isProposer && meeting.status === "collecting" ? (
        <Card>
          <h2 className="mb-1 font-medium">결정</h2>
          <p className="mb-3 text-sm text-stone-600">참석자가 모두 확인한 시간이 여러 개 남으면 그중 하나를 결정합니다.</p>
          <ul className="space-y-2 text-sm">
            {detail.ranked
              .filter((slot) => slot.requiredTotal > 0 && slot.requiredAvailable === slot.requiredTotal)
              .sort((a, b) => a.slotStart.localeCompare(b.slotStart))
              .map((slot) => (
                <li key={slot.slotStart} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {formatSlot(slot.slotStart)} · 필수 {slot.requiredAvailable}/{slot.requiredTotal}
                    {slot.blockedByExisting ? " · 기존 미팅" : ""}
                  </span>
                  <form action={confirmMeetingAction}>
                    <input type="hidden" name="id" value={meeting.id} />
                    <input type="hidden" name="slotStart" value={slot.slotStart} />
                    {query.needAck === slot.slotStart ? <input type="hidden" name="acknowledge" value="1" /> : null}
                    <button className={buttonClass(query.needAck === slot.slotStart ? "ghost" : "primary")} type="submit">
                      {query.needAck === slot.slotStart ? "충돌을 알고 확정" : "이 시간으로 결정"}
                    </button>
                  </form>
                </li>
              ))}
          </ul>
          {detail.ranked.every((slot) => slot.requiredTotal === 0 || slot.requiredAvailable !== slot.requiredTotal) ? (
            <p className="text-sm text-stone-500">아직 참석자가 모두 확인한 시간이 없습니다.</p>
          ) : null}
        </Card>
      ) : null}
      {detail.isProposer && (meeting.status === "collecting" || meeting.status === "scheduled" || meeting.status === "draft") ? (
        <form action={cancelMeetingAction}>
          <input type="hidden" name="id" value={meeting.id} />
          <button className={buttonClass("ghost")} type="submit">
            취소
          </button>
        </form>
      ) : null}
      {detail.isProposer && meeting.status === "scheduled" ? (
        <form action={reopenMeetingAction}>
          <input type="hidden" name="id" value={meeting.id} />
          <button className={buttonClass("ghost")} type="submit">
            재조정
          </button>
        </form>
      ) : null}
    </Page>
  );
}
