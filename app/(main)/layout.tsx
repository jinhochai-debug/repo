import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { getSessionMember } from "@/lib/auth";
import { usesInitialPassword } from "@/lib/password";
import { unreadCount } from "@/lib/services/meetings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionMember();
  if (!user) redirect("/login");
  const path = (await headers()).get("x-pathname") ?? "";
  if (usesInitialPassword(user.passwordHash) && path !== "/account") redirect("/account?first=1");
  return (
    <div>
      <Nav name={user.name} role={user.role} unread={unreadCount(user.id)} />
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
