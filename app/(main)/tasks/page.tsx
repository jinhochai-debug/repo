import { WorkRecordTable } from "@/components/work-record-table";
import { Page } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listMemberWorkRecords, WORK_CATEGORIES, weekOffsetOf } from "@/lib/services/calendar";

function weekCaption(current: string, weekStart: string) {
  const offset = weekOffsetOf(weekStart, current);
  if (offset === 0) return "Week0";
  if (offset > 0) return `Week+${offset}`;
  return `Week${offset}`;
}

export default async function TasksPage() {
  const user = await requireUser();
  const records = listMemberWorkRecords(user);
  return (
    <Page title="업무">
      <p className="text-sm text-muted">
        Week-1부터 Week+8까지, 업무로 적힌 시간을 모두 더한 값입니다. 이름 밑의 구분을 누르면 그 멤버의 업무 구분별 시간이 바로 아래에 나옵니다. 일정관리에서 볼 수 있는 멤버가 나옵니다.
      </p>
      <WorkRecordTable
        current={records.current}
        weeks={records.weeks.map((week) => ({
          weekStart: week,
          caption: weekCaption(records.current, week),
          date: `${Number(week.slice(5, 7))}/${Number(week.slice(8, 10))}`,
        }))}
        rows={records.rows.map((row) => ({
          id: row.member.id,
          name: row.member.name,
          hours: row.cells.map((cell) => cell.hours),
          categories: WORK_CATEGORIES.map((category) => ({
            category,
            hours: row.cells.map((cell) => cell.categories.find((item) => item.category === category)?.hours ?? 0),
          })),
        }))}
      />
    </Page>
  );
}
