import { TaskForm } from "@/components/task-form";
import { Card, Page } from "@/components/ui";
import { formatHours, formatWeekLabel } from "@/lib/format";
import { saveTaskAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { listActiveMembers, listCategories, listTags } from "@/lib/services/catalog";
import { getTask } from "@/lib/services/tasks";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const found = getTask(id);
  if (!found || (user.role !== "manager" && found.task.assigneeId !== user.id)) return <Page title="없는 업무">업무를 찾지 못했습니다.</Page>;
  return (
    <Page title={found.task.title}>
      <Card>
        <ul className="mb-4 space-y-1 text-sm">
          {found.weeks
            .slice()
            .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
            .map((week) => (
              <li key={week.id}>
                {formatWeekLabel(week.weekStart)} · {formatHours(week.hours)}시간
              </li>
            ))}
          {found.task.assignedDespiteOverload ? <li className="text-overink">과부하를 알고 배정됨</li> : null}
        </ul>
        {user.role === "manager" ? (
          <TaskForm
            members={listActiveMembers()}
            categories={listCategories()}
            tags={listTags()}
            action={saveTaskAction}
            initial={{
              id: found.task.id,
              title: found.task.title,
              categoryId: found.task.categoryId,
              assigneeId: found.task.assigneeId,
              status: found.task.status,
              mode: found.task.mode,
              startDate: found.task.startDate,
              endDate: found.task.endDate,
              weeklyHours: found.task.weeklyHours,
              totalHours: found.task.totalHours,
              completedOn: found.task.completedOn,
              note: found.task.note,
              tagIds: found.tagIds,
              manualWeeks: found.weeks.map((week) => ({ weekStart: week.weekStart, hours: week.hours })),
            }}
          />
        ) : null}
      </Card>
    </Page>
  );
}
