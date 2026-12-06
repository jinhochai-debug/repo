"use client";

import { useMemo, useState } from "react";
import { expandAllocations } from "@/lib/domain/allocation";
import { formatHours, formatWeekLabel, MODE_LABEL, STATUS_LABEL } from "@/lib/format";
import { buttonClass, Field, inputClass } from "./ui";

type Option = { id: string; name: string };

export function TaskForm({
  members,
  categories,
  tags,
  initial,
  action,
}: {
  members: Option[];
  categories: Option[];
  tags: Option[];
  initial?: {
    id?: string;
    title: string;
    categoryId: string;
    assigneeId: string;
    status: string;
    mode: string;
    startDate: string;
    endDate: string;
    weeklyHours: number | null;
    totalHours: number | null;
    completedOn: string | null;
    note: string;
    tagIds: string[];
    manualWeeks: { weekStart: string; hours: number }[];
  };
  action: (form: FormData) => void;
}) {
  const [mode, setMode] = useState(initial?.mode ?? "weekly_fixed");
  const [status, setStatus] = useState(initial?.status ?? "planned");
  const [startDate, setStartDate] = useState(initial?.startDate ?? "");
  const [endDate, setEndDate] = useState(initial?.endDate ?? "");
  const [weeklyHours, setWeeklyHours] = useState(initial?.weeklyHours ? String(initial.weeklyHours) : "8");
  const [totalHours, setTotalHours] = useState(initial?.totalHours ? String(initial.totalHours) : "40");
  const [manual, setManual] = useState(JSON.stringify(initial?.manualWeeks ?? []));

  const preview = useMemo(() => {
    if (!startDate || !endDate || endDate < startDate) return [];
    let manualWeeks: { weekStart: string; hours: number }[] = [];
    try {
      manualWeeks = JSON.parse(manual);
    } catch {
      manualWeeks = [];
    }
    return expandAllocations({
      mode: mode as "weekly_fixed" | "spread_total" | "manual_weeks",
      startDate,
      endDate,
      weeklyHours: Number(weeklyHours),
      totalHours: Number(totalHours),
      manualWeeks,
      completedOn: status === "done" ? initial?.completedOn : null,
    });
  }, [mode, startDate, endDate, weeklyHours, totalHours, manual, status, initial?.completedOn]);

  return (
    <form action={action} className="grid gap-4 md:grid-cols-2">
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <Field label="제목">
        <input className={inputClass()} name="title" defaultValue={initial?.title} required />
      </Field>
      <Field label="담당">
        <select className={inputClass()} name="assigneeId" defaultValue={initial?.assigneeId} required>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="분류">
        <select className={inputClass()} name="categoryId" defaultValue={initial?.categoryId} required>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="상태">
        <select className={inputClass()} name="status" value={status} onChange={(event) => setStatus(event.target.value)}>
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="시작">
        <input className={inputClass()} type="date" name="startDate" value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
      </Field>
      <Field label="종료">
        <input className={inputClass()} type="date" name="endDate" value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
      </Field>
      <Field label="배분">
        <select className={inputClass()} name="mode" value={mode} onChange={(event) => setMode(event.target.value)}>
          {Object.entries(MODE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {mode === "weekly_fixed" ? (
        <Field label="주당 시간">
          <input className={inputClass()} name="weeklyHours" value={weeklyHours} onChange={(event) => setWeeklyHours(event.target.value)} />
        </Field>
      ) : (
        <input type="hidden" name="weeklyHours" value="" />
      )}
      {mode === "spread_total" ? (
        <Field label="총시간">
          <input className={inputClass()} name="totalHours" value={totalHours} onChange={(event) => setTotalHours(event.target.value)} />
        </Field>
      ) : (
        <input type="hidden" name="totalHours" value="" />
      )}
      {status === "done" ? (
        <Field label="완료일">
          <input className={inputClass()} type="date" name="completedOn" defaultValue={initial?.completedOn ?? ""} required />
        </Field>
      ) : (
        <input type="hidden" name="completedOn" value="" />
      )}
      <div className="md:col-span-2">
        <span className="text-sm text-muted">스킬 태그</span>
        <div className="mt-1 flex flex-wrap gap-3 text-sm">
          {tags.map((tag) => (
            <label key={tag.id} className="flex items-center gap-1">
              <input type="checkbox" name="tagIds" value={tag.id} defaultChecked={initial?.tagIds.includes(tag.id)} />
              {tag.name}
            </label>
          ))}
        </div>
      </div>
      {mode === "manual_weeks" ? (
        <Field label="주차 입력 (JSON)">
          <textarea className={inputClass()} name="manualWeeks" rows={4} value={manual} onChange={(event) => setManual(event.target.value)} />
        </Field>
      ) : (
        <input type="hidden" name="manualWeeks" value="[]" />
      )}
      <Field label="메모">
        <input className={inputClass()} name="note" defaultValue={initial?.note} />
      </Field>
      <div className="md:col-span-2 rounded-xl bg-paper p-3 text-sm">
        <p className="mb-2 font-medium">저장 시 펼쳐질 주</p>
        {preview.length === 0 ? (
          <p className="text-muted">기간을 입력하면 주별 시간이 보입니다.</p>
        ) : (
          <ul className="space-y-1">
            {preview.map((row) => (
              <li key={row.weekStart}>
                {formatWeekLabel(row.weekStart)} · {formatHours(row.hours)}시간
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <button className={buttonClass()} type="submit">
          저장
        </button>
      </div>
    </form>
  );
}
