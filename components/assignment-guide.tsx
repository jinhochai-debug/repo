"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, type FormEvent, type ReactNode } from "react";
import { buttonClass, Field, inputClass } from "@/components/ui";

export function AssignmentGuideForm({ title, startDate, endDate }: { title: string; startDate: string; endDate: string }) {
  const router = useRouter();

  useLayoutEffect(() => {
    const saved = sessionStorage.getItem("assign-scroll");
    if (!saved) return;
    sessionStorage.removeItem("assign-scroll");
    const top = Number(saved);
    if (Number.isFinite(top)) window.scrollTo({ top, behavior: "instant" });
    const result = document.getElementById("guide-result");
    if (!result) return;
    const rect = result.getBoundingClientRect();
    const room = Math.min(rect.height + 24, window.innerHeight * 0.6);
    const overflow = rect.top - (window.innerHeight - room);
    if (overflow > 8) window.scrollBy({ top: overflow, behavior: "instant" });
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const params = new URLSearchParams();
    params.set("title", String(data.get("title") ?? ""));
    params.set("startDate", String(data.get("startDate") ?? ""));
    params.set("endDate", String(data.get("endDate") ?? ""));
    params.set("guide", "1");
    sessionStorage.setItem("assign-scroll", String(window.scrollY));
    router.push(`/assign?${params.toString()}`, { scroll: false });
  }

  return (
    <form className="grid gap-3 md:grid-cols-2" onSubmit={onSubmit}>
      <div className="md:col-span-2">
        <Field label="제목">
          <input className={inputClass()} name="title" defaultValue={title} placeholder="새로 배정할 업무" required />
        </Field>
      </div>
      <Field label="시작">
        <input className={inputClass()} type="date" name="startDate" defaultValue={startDate} required />
      </Field>
      <Field label="종료">
        <input className={inputClass()} type="date" name="endDate" defaultValue={endDate} required />
      </Field>
      <div className="md:col-span-2">
        <button className={buttonClass()} type="submit">
          배정가이드
        </button>
      </div>
    </form>
  );
}

export function GuideResult({ children }: { children: ReactNode }) {
  return <div id="guide-result">{children}</div>;
}
