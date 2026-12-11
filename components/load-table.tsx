import { Link } from "@/components/link";
import { formatHours } from "@/lib/format";

export function LoadTable({
  weeks,
  rows,
  current,
  weekHref,
}: {
  weeks: { weekStart: string; caption: string; date: string }[];
  rows: { id: string; name: string; hours: number[] }[];
  current: string;
  weekHref: (weekStart: string) => string;
}) {
  return (
    <div className="overflow-auto rounded-2xl border border-line bg-card">
      <table className="min-w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium">멤버</th>
            {weeks.map((week) => (
              <th key={week.weekStart} className={`px-2 py-2 text-left font-medium whitespace-nowrap ${week.weekStart === current ? "text-accent" : ""}`}>
                <Link className="underline" href={weekHref(week.weekStart)}>
                  {week.caption}
                </Link>
                <div className="text-[10px] font-normal text-muted">{week.date}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-line">
              <td className="sticky left-0 z-10 bg-card px-3 py-2 whitespace-nowrap">
                <Link className="underline" href={`/calendar?member=${row.id}`}>
                  {row.name}
                </Link>
              </td>
              {row.hours.map((hours, index) => (
                <td key={weeks[index].weekStart} className={`px-2 py-2 text-center whitespace-nowrap ${weeks[index].weekStart === current ? "bg-paper" : ""}`}>
                  {formatHours(hours)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
