import { Link } from "@/components/link";
import { requireUser } from "@/lib/auth";
import { addDays, addWeeks, weekdayIndex } from "@/lib/domain/weeks";
import { calendarWindow, daysOf, departmentDayNotes, isPersonalCategory, listDepartmentEntries, mergeCalendarEntries } from "@/lib/services/calendar";
import { canViewMemberCalendar, listActiveMembers, memberRankName } from "@/lib/services/catalog";
import { ScheduleGrid } from "@/components/schedule-grid";
import { buttonClass, Card, Page } from "@/components/ui";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

function dayLabel(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${WEEKDAY[weekdayIndex(date)]}`;
}

function weekCaption(offset: number) {
  if (offset === 0) return "Week0";
  if (offset > 0) return `Week+${offset}`;
  return `Week${offset}`;
}

function weekOffset(value: string) {
  const offset = Number(value);
  if (!Number.isInteger(offset) || offset < -52 || offset > 52) return 0;
  return offset;
}

function workLabel(category: string, title: string) {
  const name = title.trim();
  return name && name !== category ? `${category} ${name}` : category;
}

function blockHref(offset: number, memberId: string, date: string, minute: number) {
  const params = new URLSearchParams();
  params.set("member", memberId);
  if (offset !== 0) params.set("week", String(offset));
  params.set("date", date);
  params.set("minute", String(minute));
  return `/calendar?${params}`;
}

export default async function DepartmentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const rank = memberRankName(user.name);
  const seesJuniors = user.role === "manager" || rank === "파트너" || rank === "상무";
  const search = await searchParams;
  const raw = search.week;
  const offset = weekOffset(Array.isArray(raw) ? raw[0] ?? "" : raw ?? "");
  const window = calendarWindow();
  const weekStart = addWeeks(window.current, offset);
  const notes = departmentDayNotes(user, weekStart);
  const merged = mergeCalendarEntries(
    listDepartmentEntries(weekStart, addDays(weekStart, 6)).filter(
      (entry) => entry.kind === "work" && !isPersonalCategory(entry.category) && canViewMemberCalendar(user, { id: entry.memberId, name: entry.memberName }),
    ),
  );
  const memberOrder = new Map(listActiveMembers().map((person, index) => [person.id, index]));
  const groups = new Map<string, typeof merged>();
  for (const block of merged) {
    const key = `${block.date}|${block.startMinute}|${block.endMinute}|${block.category}|${block.title}`;
    const list = groups.get(key) ?? [];
    list.push(block);
    groups.set(key, list);
  }
  const blocks = [...groups.values()].map((group) => {
    const sorted = [...group].sort((left, right) => (memberOrder.get(left.memberId) ?? 99) - (memberOrder.get(right.memberId) ?? 99));
    return sorted.find((item) => item.memberId === user.id) ?? sorted[0];
  });
  const days = daysOf(weekStart);

  return (
    <Page title="부문일정">
      <p className="text-sm text-muted">
        {user.role === "manager"
          ? "Week0가 이번 주입니다. 지난주와 다음주로 옮길 수 있습니다. 날짜 위에는 출장, 휴가, 연차, 반차가 표시됩니다."
          : seesJuniors
            ? "Week0가 이번 주입니다. 본인, 수석, 선임의 업무가 보입니다. 날짜 위에는 출장, 휴가, 연차, 반차가 표시됩니다."
            : "Week0가 이번 주입니다. 본인 업무가 보입니다. 날짜 위에는 출장, 휴가, 연차, 반차가 표시됩니다."}
      </p>
      <Card>
        <div className="mb-1 flex items-center gap-2">
          <h2 className="text-sm font-medium">{weekCaption(offset)}</h2>
          <WeekLink offset={offset - 1} label="지난주" />
          <WeekLink offset={offset + 1} label="다음주" />
        </div>
        <ScheduleGrid
          compact
          days={days.map((date) => ({ date, label: dayLabel(date), note: notes.get(date) || undefined }))}
          today={window.today}
          blocks={blocks.map((block) => ({
            key: `${block.memberId}-${block.date}-${block.startMinute}`,
            date: block.date,
            startMinute: block.startMinute,
            endMinute: block.endMinute,
            label: workLabel(block.category, block.title),
            kind: "work" as const,
            href: blockHref(offset, block.memberId, block.date, block.startMinute),
          }))}
        />
      </Card>
    </Page>
  );
}

function WeekLink({ offset, label }: { offset: number; label: string }) {
  if (offset < -52 || offset > 52) {
    return <span className={`${buttonClass("ghost")} pointer-events-none opacity-40`}>{label}</span>;
  }
  return (
    <Link className={buttonClass("ghost")} href={offset === 0 ? "/department" : `/department?week=${offset}`}>
      {label}
    </Link>
  );
}
