"use client";

import { Link } from "@/components/link";
import { Fragment, useState } from "react";
import { formatHours } from "@/lib/format";

type WorkRecordTableProps = {
  current: string;
  weeks: { weekStart: string; caption: string; date: string }[];
  rows: {
    id: string;
    name: string;
    hours: number[];
    categories: { category: string; hours: number[] }[];
  }[];
};

export function WorkRecordTable({ current, weeks, rows }: WorkRecordTableProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="overflow-auto rounded-2xl border border-line bg-card">
      <table className="min-w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium">멤버</th>
            {weeks.map((week) => (
              <th key={week.weekStart} className={`px-2 py-2 text-left font-medium whitespace-nowrap ${week.weekStart === current ? "text-accent" : ""}`}>
                {week.caption}
                <div className="text-[10px] font-normal text-muted">{week.date}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const shown = open[row.id] === true;
            return (
              <Fragment key={row.id}>
                <tr className="border-t border-line align-top">
                  <td className="sticky left-0 z-10 bg-card px-3 py-2 whitespace-nowrap">
                    <Link className="underline" href={`/calendar?member=${row.id}`}>
                      {row.name}
                    </Link>
                    <button
                      type="button"
                      className="mt-1 block rounded-lg border border-line bg-white px-2 py-0.5 text-xs"
                      aria-expanded={shown}
                      onClick={() => setOpen((state) => ({ ...state, [row.id]: !shown }))}
                    >
                      구분
                    </button>
                  </td>
                  {row.hours.map((hours, index) => (
                    <td key={weeks[index].weekStart} className={`px-2 py-2 whitespace-nowrap ${weeks[index].weekStart === current ? "bg-paper" : ""}`}>
                      {formatHours(hours)}
                    </td>
                  ))}
                </tr>
                {shown
                  ? row.categories.map((item) => (
                      <tr key={`${row.id}-${item.category}`} className="text-muted">
                        <td className="sticky left-0 z-10 bg-card px-3 py-1 pl-6 text-xs whitespace-nowrap">{item.category}</td>
                        {item.hours.map((hours, index) => (
                          <td key={weeks[index].weekStart} className={`px-2 py-1 text-xs whitespace-nowrap ${weeks[index].weekStart === current ? "bg-paper" : ""}`}>
                            {formatHours(hours)}
                          </td>
                        ))}
                      </tr>
                    ))
                  : null}
                {shown && row.categories.length === 0 ? (
                  <tr>
                    <td className="sticky left-0 z-10 bg-card px-3 py-1 pl-6 text-xs text-muted" colSpan={weeks.length + 1}>
                      이 기간에 적힌 업무 구분이 없습니다.
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
