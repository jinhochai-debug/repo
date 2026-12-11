"use client";

import { Link } from "@/components/link";
import { usePathname } from "next/navigation";
import { logout } from "@/lib/auth";

const links = [
  { href: "/", label: "보드" },
  { href: "/calendar", label: "일정관리" },
  { href: "/department", label: "부문일정" },
  { href: "/tasks", label: "업무" },
  { href: "/assign", label: "배정", manager: true },
  { href: "/members", label: "멤버", manager: true },
  { href: "/meetings", label: "미팅제안" },
  { href: "/inbox", label: "확인" },
  { href: "/account", label: "비밀번호" },
];

export function Nav({ name, role, unread }: { name: string; role: string; unread: number }) {
  const path = usePathname();
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
        <Link href="/" className="font-semibold text-accent">
          PED Scheduler
        </Link>
        <nav className="flex flex-wrap gap-1 text-sm">
          {links
            .filter((link) => !link.manager || role === "manager")
            .map((link) => {
              const active = link.href === "/" ? path === "/" : path.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-lg px-3 py-1.5 ${active ? "bg-accent text-white" : "text-ink hover:bg-paper"}`}
                >
                  {link.href === "/inbox" && unread > 0 ? `${link.label}${String(unread).padStart(2, "0")}` : link.label}
                </Link>
              );
            })}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <Link href="/account" className="text-muted">
            {name}
          </Link>
          <form action={logout}>
            <button className="text-muted underline" type="submit">
              로그아웃
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
