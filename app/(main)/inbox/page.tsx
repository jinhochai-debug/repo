import Link from "next/link";
import { markAllReadAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { listNotifications } from "@/lib/services/meetings";
import { buttonClass, Page } from "@/components/ui";

export default async function InboxPage() {
  const user = await requireUser();
  const rows = listNotifications(user.id);
  return (
    <Page
      title="확인"
      action={
        <form action={markAllReadAction}>
          <button className={buttonClass("ghost")} type="submit">
            모두 읽음
          </button>
        </form>
      }
    >
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {rows.length === 0 ? <li className="px-4 py-6 text-sm text-muted">알림이 없습니다.</li> : null}
        {rows.map((row) => (
          <li key={row.id} className="px-4 py-3 text-sm">
            <Link className={row.readAt ? "text-muted" : "font-medium"} href={`/inbox/${row.id}/open`}>
              {row.title}
            </Link>
            <p className="text-muted">{row.body}</p>
          </li>
        ))}
      </ul>
    </Page>
  );
}
