import { Link } from "@/components/link";
import type { CSSProperties } from "react";
import { DAY_END_MINUTE, DAY_START_MINUTE, calendarHours } from "@/lib/services/calendar";

const HOUR = 48;
const HOURS = (DAY_END_MINUTE - DAY_START_MINUTE) / 60;

function y(minute: number, compact: boolean) {
  const span = (minute - DAY_START_MINUTE) / 60;
  return compact ? `calc(${span} * var(--hour))` : `${span * HOUR}px`;
}

export type ScheduleBlock = {
  key: string;
  date: string;
  startMinute: number;
  endMinute: number;
  label: string;
  kind: "work" | "private";
  href?: string;
};

function minuteLabel(minute: number) {
  const hour = Math.floor(minute / 60);
  const rest = minute % 60;
  return `${String(hour).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function place(blocks: ScheduleBlock[]) {
  const sorted = [...blocks].sort(
    (left, right) => left.startMinute - right.startMinute || left.endMinute - right.endMinute || left.label.localeCompare(right.label, "ko"),
  );
  const placed: (ScheduleBlock & { lane: number; lanes: number })[] = [];
  let cluster: (ScheduleBlock & { lane: number; lanes: number })[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];
  const flush = () => {
    const lanes = Math.max(laneEnds.length, 1);
    for (const item of cluster) item.lanes = lanes;
    cluster = [];
    laneEnds = [];
    clusterEnd = -1;
  };
  for (const block of sorted) {
    if (cluster.length > 0 && block.startMinute >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= block.startMinute);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(block.endMinute);
    } else {
      laneEnds[lane] = block.endMinute;
    }
    const item = { ...block, lane, lanes: 1 };
    cluster.push(item);
    placed.push(item);
    clusterEnd = Math.max(clusterEnd, block.endMinute);
  }
  flush();
  return placed;
}

export function ScheduleGrid({
  days,
  blocks,
  today,
  selectedDate,
  selectedMinute,
  hrefFor,
  compact = false,
  compactFit = "24.5rem",
  halfSlots = false,
}: {
  days: { date: string; label: string; note?: string }[];
  blocks: ScheduleBlock[];
  today: string;
  selectedDate?: string;
  selectedMinute?: number;
  hrefFor?: (date: string, minute: number) => string | undefined;
  compact?: boolean;
  compactFit?: string;
  halfSlots?: boolean;
}) {
  const hours = calendarHours();
  const height = HOURS * HOUR;
  const frameStyle: CSSProperties | undefined = compact
    ? { ["--hour" as string]: `max(22px, calc((100dvh - ${compactFit}) / ${HOURS}))` }
    : undefined;

  return (
    <div className={compact ? "w-full overflow-x-hidden" : "overflow-auto"} style={frameStyle}>
      <div className={`grid w-full text-sm ${compact ? "grid-cols-[2.25rem_repeat(7,minmax(0,1fr))]" : "min-w-[760px] grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]"}`}>
        <div />
        {days.map((day) => (
          <div key={day.date} className={`min-w-0 text-center font-medium leading-tight ${compact ? "px-0.5 py-0.5 text-[11px]" : "truncate px-2 py-1"} ${day.date === today ? "text-accent" : ""}`}>
            {day.note ? <div className="mb-0.5 whitespace-pre-line break-words text-[10px] font-normal leading-tight text-muted">{day.note}</div> : null}
            {compact ? (
              <>
                <div>{day.label.split(" ")[0]}</div>
                <div>{day.label.split(" ")[1]}</div>
              </>
            ) : (
              day.label
            )}
          </div>
        ))}
        <div className={`relative text-muted ${compact ? "text-[10px] leading-none" : ""}`} style={{ height: compact ? `calc(${HOURS} * var(--hour))` : height }}>
          {hours.map((minute) => (
            <div key={minute} className={`absolute left-0 ${compact ? "" : "text-xs"}`} style={{ top: y(minute, compact) }}>
              {minuteLabel(minute)}
            </div>
          ))}
          <div className={`absolute left-0 ${compact ? "" : "text-xs"}`} style={compact ? { top: `calc(${HOURS} * var(--hour))`, transform: "translateY(-100%)" } : { top: height - 16 }}>
            {minuteLabel(DAY_END_MINUTE)}
          </div>
        </div>
        {days.map((day) => {
          const dayBlocks = place(blocks.filter((block) => block.date === day.date));
          return (
            <div key={day.date} className="relative border-l border-line" style={{ height: compact ? `calc(${HOURS} * var(--hour))` : height }}>
              {hours.map((minute) => {
                const style = { top: y(minute, compact), height: compact ? "var(--hour)" : HOUR };
                if (halfSlots) {
                  const halves = [minute, minute + 30];
                  return (
                    <div key={minute} className="absolute inset-x-0 border-t border-line" style={style}>
                      {halves.map((slot, index) => {
                        const covered = dayBlocks.some((block) => block.startMinute < slot + 30 && block.endMinute > slot);
                        const href = hrefFor && !covered ? hrefFor(day.date, slot) : undefined;
                        const selected = selectedDate === day.date && selectedMinute === slot && !covered;
                        const className = `block h-1/2 text-muted ${index === 1 ? "border-t border-line/70" : ""} ${selected ? "ring-2 ring-accent ring-inset" : ""}`;
                        return href ? (
                          <Link key={slot} href={href} className={className}>
                            <span className={compact ? "px-1 text-[10px]" : "px-2"}>+</span>
                          </Link>
                        ) : (
                          <div key={slot} className={className} />
                        );
                      })}
                    </div>
                  );
                }
                const occupied = dayBlocks.some((block) => block.startMinute < minute + 60 && block.endMinute > minute);
                const selected = selectedDate === day.date && selectedMinute === minute && !occupied;
                const className = `absolute inset-x-0 border-t border-line text-muted ${selected ? "ring-2 ring-accent ring-inset" : ""}`;
                const mark = hrefFor && !occupied ? "+" : "";
                const href = hrefFor && !occupied ? hrefFor(day.date, minute) : undefined;
                return href ? (
                  <Link key={minute} href={href} className={className} style={style}>
                    <span className={compact ? "px-1 text-[10px]" : "px-2"}>{mark}</span>
                  </Link>
                ) : (
                  <div key={minute} className={className} style={style} />
                );
              })}
              <div className="absolute inset-x-0 border-t border-line" style={{ top: compact ? `calc(${HOURS} * var(--hour))` : height }} />
              {dayBlocks.map((block) => {
                const selected =
                  selectedDate === block.date &&
                  selectedMinute !== undefined &&
                  selectedMinute >= block.startMinute &&
                  selectedMinute < block.endMinute;
                const tone = block.kind === "private" ? "bg-leave text-leaveink" : "bg-slack text-slackink";
                const className = `absolute z-10 overflow-hidden rounded-md leading-tight ${tone} ${compact ? "px-1 py-0 text-[10px]" : "rounded-lg px-2 py-1 text-xs"} ${selected ? "ring-2 ring-accent" : ""}`;
                const inset = compact ? 1 : 2;
                const span = (block.endMinute - block.startMinute) / 60;
                const style = {
                  top: compact ? `calc(${(block.startMinute - DAY_START_MINUTE) / 60} * var(--hour) + ${inset}px)` : `${((block.startMinute - DAY_START_MINUTE) / 60) * HOUR + inset}px`,
                  height: compact ? `max(12px, calc(${span} * var(--hour) - ${inset * 2}px))` : Math.max(((block.endMinute - block.startMinute) / 60) * HOUR - inset * 2, 18),
                  left: `calc(${block.lane} * (100% / ${block.lanes}) + ${inset}px)`,
                  width: `calc(100% / ${block.lanes} - ${inset * 2}px)`,
                };
                const href = block.href ?? hrefFor?.(block.date, block.startMinute);
                return href ? (
                  <Link key={block.key} href={href} className={className} style={style}>
                    {block.label}
                  </Link>
                ) : (
                  <div key={block.key} className={className} style={style}>
                    {block.label}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
