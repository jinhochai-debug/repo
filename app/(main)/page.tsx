import { Link } from "@/components/link";
import { LoadTable } from "@/components/load-table";
import { Card, Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatWeekLabel } from "@/lib/format";
import { weekOffsetOf } from "@/lib/services/calendar";
import { boardFortnight, boardWorkHours } from "@/lib/services/board";

function weekCaption(current: string, weekStart: string) {
  const offset = weekOffsetOf(weekStart, current);
  if (offset === 0) return "Week0";
  if (offset > 0) return `Week+${offset}`;
  return `Week${offset}`;
}

function departmentHref(current: string, weekStart: string) {
  const offset = weekOffsetOf(weekStart, current);
  return offset === 0 ? "/department" : `/department?week=${offset}`;
}

export default async function BoardPage() {
  const user = await requireUser();
  const dates = boardFortnight(user);
  const hours = boardWorkHours(user);

  return (
    <Page title="부문 보드">
      <p className="text-sm text-muted">
        {formatWeekLabel(dates.weeks[0].weekStart)}와 {formatWeekLabel(dates.weeks[1].weekStart)}입니다. 날짜에는 휴가, 연차, 반차, 출장과 부문 업무의 구분과 제목이 있습니다. 아래 시간은 평일 09:00–18:00에 업무로 적힌 시간입니다.
      </p>
      <div className="grid gap-3 xl:grid-cols-2">
        {dates.weeks.map((week) => (
          <Card key={week.weekStart}>
            <h2 className="mb-2 text-sm font-medium">
              <Link className="underline" href={departmentHref(dates.current, week.weekStart)}>
                {week.range}
              </Link>
            </h2>
            <div className="grid grid-cols-7 gap-1">
              {week.days.map((day) => (
                <div key={day.date} className="min-w-0">
                  <div className={`text-center text-xs font-medium leading-tight ${day.date === dates.today ? "text-accent" : ""}`}>
                    <div>{day.label.split(" ")[0]}</div>
                    <div>{day.label.split(" ")[1]}</div>
                  </div>
                  {day.note ? <p className="mt-1 whitespace-pre-line break-words text-[10px] leading-tight text-muted">{day.note}</p> : null}
                  {day.work.length > 0 ? (
                    <ul className="mt-1 space-y-1">
                      {day.work.map((label) => (
                        <li key={label}>
                          <Link className="break-words text-[11px] leading-tight underline" href={departmentHref(dates.current, week.weekStart)}>
                            {label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
      <LoadTable
        current={hours.current}
        weeks={hours.weeks.map((week) => ({
          weekStart: week,
          caption: weekCaption(hours.current, week),
          date: formatWeekLabel(week),
        }))}
        rows={hours.rows}
        weekHref={(weekStart) => departmentHref(hours.current, weekStart)}
      />
    </Page>
  );
}
