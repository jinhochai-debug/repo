import { Link } from "@/components/link";
import { Page } from "@/components/ui";
import { MEETING_STATUS_LABEL } from "@/lib/format";
import { requireUser } from "@/lib/auth";
import { listMeetings } from "@/lib/services/meetings";

export default async function MeetingsPage() {
  const user = await requireUser();
  const rows = listMeetings(user.id);
  return (
    <Page
      title="미팅제안"
      action={
        <Link className="rounded-lg bg-accent px-3 py-2 text-sm text-white" href="/meetings/new">
          새 미팅
        </Link>
      }
    >
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {rows.map((meeting) => (
          <li key={meeting.id} className="flex justify-between px-4 py-3 text-sm">
            <Link className="underline" href={`/meetings/${meeting.id}`}>
              {meeting.category ? `${meeting.category} · ` : ""}
              {meeting.title}
            </Link>
            <span className="text-muted">{MEETING_STATUS_LABEL[meeting.status]}</span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
