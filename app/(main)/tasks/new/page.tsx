import { TaskForm } from "@/components/task-form";
import { Banner, Page } from "@/components/ui";
import { saveTaskAction } from "@/lib/actions";
import { requireManager } from "@/lib/auth";
import { listActiveMembers, listCategories, listTags } from "@/lib/services/catalog";

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireManager();
  const { error } = await searchParams;
  return (
    <Page title="새 업무">
      <Banner text={error} />
      <TaskForm
        members={listActiveMembers()}
        categories={listCategories()}
        tags={listTags()}
        action={saveTaskAction}
      />
    </Page>
  );
}
