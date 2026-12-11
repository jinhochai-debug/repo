import { Link } from "@/components/link";
import { requireManager } from "@/lib/auth";
import { addWeeks, isCivilDate, weekStartOf } from "@/lib/domain/weeks";
import { formatHours } from "@/lib/format";
import { listMemberOpenHours, weekOffsetOf } from "@/lib/services/calendar";
import { memberRankName } from "@/lib/services/catalog";
import { AssignmentGuideForm, GuideResult } from "@/components/assignment-guide";
import { Card, Page } from "@/components/ui";

const GUIDE_RANKS = ["상무", "수석", "선임"] as const;

function weekCaption(current: string, weekStart: string) {
  const offset = weekOffsetOf(weekStart, current);
  if (offset === 0) return "Week0";
  if (offset > 0) return `Week+${offset}`;
  return `Week${offset}`;
}

function weeksCovering(startDate: string, endDate: string) {
  const weeks: string[] = [];
  let cursor = weekStartOf(startDate);
  const last = weekStartOf(endDate);
  while (cursor <= last) {
    weeks.push(cursor);
    cursor = addWeeks(cursor, 1);
  }
  return weeks;
}

function dayLabel(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

export default async function AssignPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireManager();
  const search = await searchParams;
  const one = (key: string) => {
    const value = search[key];
    return Array.isArray(value) ? value[0] ?? "" : value ?? "";
  };
  const openHours = listMemberOpenHours();
  const title = one("title").trim();
  const startDate = one("startDate");
  const endDate = one("endDate");
  const requested = one("guide") === "1";
  const datesReady = isCivilDate(startDate) && isCivilDate(endDate) && endDate >= startDate;
  const guideWeeks = requested && title && datesReady ? weeksCovering(startDate, endDate) : [];
  const guideRows = guideWeeks.length > 0 ? listMemberOpenHours(undefined, guideWeeks).rows : [];
  const guideGroups = GUIDE_RANKS.map((rank) => ({
    rank,
    people: guideRows
      .filter((row) => memberRankName(row.name) === rank)
      .map((row) => ({ id: row.id, name: row.name, hours: row.available.reduce((sum, hours) => sum + hours, 0) }))
      .sort((left, right) => right.hours - left.hours || left.name.localeCompare(right.name, "ko")),
  }));

  return (
    <Page title="배정 시뮬레이션">
      <p className="text-sm text-muted">
        Week-3부터 Week+6까지, 각 칸은 그 주에 업무로 적힌 시간 합계, 업무가능시간, 평일 09:00–18:00에 개인으로 적힌 시간 합계입니다. 업무가능시간은 주간 52시간에서 업무 합계와 그 개인 합계를 뺀 시간입니다.
      </p>
      <div className="overflow-auto rounded-2xl border border-line bg-card">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium">멤버</th>
              {openHours.weeks.map((week) => (
                <th key={week} className={`px-2 py-2 text-left font-medium whitespace-nowrap ${week === openHours.current ? "text-accent" : ""}`}>
                  {weekCaption(openHours.current, week)}
                  <div className="text-[10px] font-normal text-muted">{`${Number(week.slice(5, 7))}/${Number(week.slice(8, 10))}`}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {openHours.rows.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="sticky left-0 z-10 bg-card px-3 py-2 whitespace-nowrap">
                  <Link className="underline" href={`/calendar?member=${row.id}`}>
                    {row.name}
                  </Link>
                </td>
                {row.work.map((hours, index) => (
                  <td key={openHours.weeks[index]} className={`px-2 py-2 whitespace-nowrap text-xs leading-5 ${openHours.weeks[index] === openHours.current ? "bg-paper" : ""}`}>
                    <div>업무 {formatHours(hours)}</div>
                    <div className={row.available[index] < 0 ? "text-overink" : ""}>가능 {formatHours(row.available[index])}</div>
                    <div>개인 {formatHours(row.personal[index])}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Card>
        <h2 className="mb-3 font-medium">업무배정 가이드</h2>
        <AssignmentGuideForm title={one("title")} startDate={one("startDate")} endDate={one("endDate")} />
      </Card>
      {requested && !datesReady ? <p className="text-sm text-overink">종료일은 시작일 이후로 고르세요.</p> : null}
      {guideGroups.some((group) => group.people.length > 0) ? (
        <GuideResult>
          <Card>
            <h2 className="font-medium">{title}</h2>
            <p className="mb-3 text-sm text-muted">
              {dayLabel(startDate)}–{dayLabel(endDate)} · 순서는 시작일이 속한 주부터 종료일이 속한 주까지의 가능시간 합계입니다.
            </p>
            <div className="grid gap-4 md:grid-cols-3">
              {guideGroups.map((group) => (
                <div key={group.rank}>
                  <h3 className="mb-2 text-sm font-medium">{group.rank}</h3>
                  <ol className="space-y-1 text-sm">
                    {group.people.map((person, index) => (
                      <li key={person.id} className="flex justify-between gap-3">
                        <span>
                          {index + 1}. {person.name}
                        </span>
                        <span className={person.hours < 0 ? "text-overink" : ""}>가능 {formatHours(person.hours)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </Card>
        </GuideResult>
      ) : null}
    </Page>
  );
}
