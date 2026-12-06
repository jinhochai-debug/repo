import type { ReactNode } from "react";

export function Page({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-card p-4 shadow-sm ${className}`}>{children}</div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-muted">{label}</span>
      {children}
    </label>
  );
}

export function inputClass() {
  return "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-accent";
}

export function buttonClass(kind: "primary" | "ghost" = "primary") {
  if (kind === "ghost") return "rounded-lg border border-line bg-white px-3 py-2 text-sm hover:bg-paper";
  return "rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90";
}

export function Banner({ text }: { text?: string }) {
  if (!text) return null;
  return <p className="rounded-lg bg-over px-3 py-2 text-sm text-overink">{text}</p>;
}
