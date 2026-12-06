import Link from "next/link";
import { WorkRecordTable } from "@/components/work-record-table";
import { Page } from "@/components/ui";
import { MODE_LABEL, STATUS_LABEL } from "@/lib/format";
import { requireUser } from "@/lib/auth";
import { listMemberWorkRecords, WORK_CATEGORIES, weekOffsetOf } from "@/lib/services/calendar";
import { listTasks } from "@/lib/services/tasks";
import { listMembers } from "@/lib/services/catalog";

function weekCaption(current: string, weekStart: string) {
  const offset = weekOffsetOf(weekStart, current);
  if (offset === 0) return "Week0";
  if (offset > 0) return `Week+${offset}`;
  return `Week${offset}`;
}

export default async function TasksPage() {
  const user = await requireUser();
  const tasks = listTasks();
  const names = new Map(listMembers().map((member) => [member.id, member.name]));
  const records = listMemberWorkRecords(user);
  return (
    <Page
      title="업무"
      action={
        user.role === "manager" ? (
          <Link className="rounded-lg bg-accent px-3 py-2 text-sm text-white" href="/tasks/new">
            새 업무
          </Link>
        ) : null
      }
    >
      <p className="text-sm text-muted">
        Week-1부터 Week+8까지, 평일 09:00–18:00에 업무로 적힌 시간입니다. 이름 밑의 구분을 누르면 그 멤버의 업무 구분별 시간이 바로 아래에 나옵니다. 일정관리에서 볼 수 있는 멤버가 나옵니다.
      </p>
      <WorkRecordTable
        current={records.current}
        weeks={records.weeks.map((week) => ({
          weekStart: week,
          caption: weekCaption(records.current, week),
          date: `${Number(week.slice(5, 7))}/${Number(week.slice(8, 10))}`,
        }))}
        rows={records.rows.map((row) => {
          const used = WORK_CATEGORIES.filter((category) => row.cells.some((cell) => cell.categories.some((item) => item.category === category)));
          return {
            id: row.member.id,
            name: row.member.name,
            hours: row.cells.map((cell) => cell.hours),
            categories: used.map((category) => ({
              category,
              hours: row.cells.map((cell) => cell.categories.find((item) => item.category === category)?.hours ?? 0),
            })),
          };
        })}
      />
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {tasks.filter((task) => user.role === "manager" || task.assigneeId === user.id).map((task) => (
          <li key={task.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
            <Link className="font-medium underline" href={`/tasks/${task.id}`}>
              {task.title}
            </Link>
            <span className="text-muted">
              {names.get(task.assigneeId)} · {STATUS_LABEL[task.status]} · {MODE_LABEL[task.mode]}
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
