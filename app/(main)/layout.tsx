import { Nav } from "@/components/nav";
import { requireUser } from "@/lib/auth";
import { unreadCount } from "@/lib/services/meetings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div>
      <Nav name={user.name} role={user.role} unread={unreadCount(user.id)} />
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
