import { Link } from "@/components/link";
import { deleteNotificationAction, markAllReadAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { listNotifications } from "@/lib/services/meetings";
import { Banner, buttonClass, Page } from "@/components/ui";

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const search = await searchParams;
  const errorValue = search.error;
  const error = Array.isArray(errorValue) ? errorValue[0] : errorValue;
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
      <Banner text={error} />
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {rows.length === 0 ? <li className="px-4 py-6 text-sm text-muted">알림이 없습니다.</li> : null}
        {rows.map((row) => (
          <li key={row.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
            <div>
              <Link className={row.readAt ? "text-muted" : "font-medium"} href={`/inbox/${row.id}/open`}>
                {row.title}
              </Link>
              <p className="text-muted">{row.body}</p>
            </div>
            {row.deletable ? (
              <form action={deleteNotificationAction}>
                <input name="id" type="hidden" value={row.id} />
                <button className={buttonClass("ghost")} type="submit">
                  삭제
                </button>
              </form>
            ) : (
              <span className="shrink-0 text-xs text-muted">확정 전</span>
            )}
          </li>
        ))}
      </ul>
    </Page>
  );
}
