import { Link } from "@/components/link";
import { Banner, buttonClass, Card, Field, inputClass, Page } from "@/components/ui";
import { formatHours, formatSlot, formatWeekLabel, REASON_LABEL, STATUS_LABEL } from "@/lib/format";
import { deleteCapacityAction, saveCapacityAction, updateMemberAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { addWeeks, todayInSeoul, weekStartOf } from "@/lib/domain/weeks";
import { utilizationOf } from "@/lib/domain/utilization";
import { canViewMemberCalendar } from "@/lib/services/catalog";
import { memberDetail } from "@/lib/services/members";
import { loadFigures } from "@/lib/services/load";

export default async function MemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const user = await requireUser();
  const start = weekStartOf(todayInSeoul());
  const weeks = Array.from({ length: 8 }, (_, index) => addWeeks(start, index));
  const detail = memberDetail(id, weeks);
  if (!detail || !canViewMemberCalendar(user, detail.member)) return <Page title="없는 멤버">멤버를 찾지 못했습니다.</Page>;
  const figures = loadFigures(weeks);
  const manager = user.role === "manager";

  return (
    <Page title={detail.member.name}>
      <Banner text={error} />
      <Card>
        <p className="text-sm text-muted">역할 {detail.member.role === "manager" ? "관리자" : "멤버"} · 태그 {detail.tagNames.join(", ") || "없음"}</p>
        {manager ? (
          <form action={updateMemberAction} className="mt-3 grid gap-3 md:grid-cols-2">
            <input type="hidden" name="id" value={id} />
            <Field label="이름">
              <input className={inputClass()} name="name" defaultValue={detail.member.name} />
            </Field>
            <Field label="이메일">
              <input className={inputClass()} name="email" defaultValue={detail.member.email ?? ""} />
            </Field>
            <Field label="기본 주당 시간">
              <input className={inputClass()} name="weeklyHours" type="number" min={0} max={60} step="0.5" defaultValue={detail.member.weeklyHours} />
            </Field>
            <label className="flex items-end gap-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={detail.member.active} /> 활성
            </label>
            <button className={buttonClass()} type="submit">
              프로필 저장
            </button>
          </form>
        ) : null}
      </Card>
      <Card>
        <h2 className="mb-3 font-medium">주차별 부하</h2>
        <ul className="space-y-3 text-sm">
          {weeks.map((week) => {
            const figure = figures.get(`${id}|${week}`);
            const band = utilizationOf(figure?.load ?? 0, figure?.capacity ?? detail.member.weeklyHours);
            const tasks = detail.tasks.filter((task) => task.weekStart === week);
            const meetings = detail.meetings.filter((meeting) => meeting.weekStart === week);
            const exception = detail.exceptions.find((row) => row.weekStart === week);
            return (
              <li key={week} className="border-t border-line pt-2">
                <p className="font-medium">
                  {formatWeekLabel(week)} · {band.band === "leave" ? "휴가" : `${formatHours(figure?.load ?? 0)}/${formatHours(figure?.capacity ?? 0)}`}
                  {exception ? ` · ${REASON_LABEL[exception.reason]}` : ""}
                </p>
                {tasks.map((task) => (
                  <p key={task.id}>
                    <Link className="underline" href={`/tasks/${task.taskId}`}>
                      {task.title}
                    </Link>{" "}
                    {formatHours(task.hours)}시간 · {STATUS_LABEL[task.status]}
                  </p>
                ))}
                {meetings.map((meeting) => (
                  <p key={meeting.id}>
                    미팅 {formatHours(meeting.hours)}시간
                  </p>
                ))}
                {manager && week >= start ? (
                  <form action={saveCapacityAction} className="mt-1 flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={id} />
                    <input type="hidden" name="weekStart" value={week} />
                    <input className="w-24 rounded border border-line px-2 py-1" name="hours" type="number" min={0} max={60} step="0.5" defaultValue={exception?.hours ?? detail.member.weeklyHours} />
                    <select className="rounded border border-line px-2 py-1" name="reason" defaultValue={exception?.reason ?? "other"}>
                      <option value="leave">휴가</option>
                      <option value="short">단축</option>
                      <option value="other">기타</option>
                    </select>
                    <button className={buttonClass("ghost")} type="submit">
                      가용 저장
                    </button>
                  </form>
                ) : null}
                {manager && exception && week >= start ? (
                  <form action={deleteCapacityAction}>
                    <input type="hidden" name="id" value={id} />
                    <input type="hidden" name="weekStart" value={week} />
                    <button className="text-xs underline" type="submit">
                      예외 삭제
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="text-xs text-muted">{formatSlot(`${start}T09:00:00+09:00`)} 주부터 표시합니다.</p>
    </Page>
  );
}
