import { Link } from "@/components/link";
import { deleteCalendarAction, saveCalendarAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { addDays, addWeeks, weekdayIndex } from "@/lib/domain/weeks";
import {
  calendarEditWindow,
  calendarSlots,
  DAY_END_MINUTE,
  DAY_START_MINUTE,
  daysOf,
  listCalendarEntries,
  mergeCalendarEntries,
  PERSONAL_CATEGORIES,
  scheduleLabel,
  SLOT_MINUTES,
  WORK_CATEGORIES,
} from "@/lib/services/calendar";
import { canViewMemberCalendar, listActiveMembers } from "@/lib/services/catalog";
import { ScheduleGrid } from "@/components/schedule-grid";
import { Banner, buttonClass, Card, Field, inputClass, Page } from "@/components/ui";

function weekCaption(offset: number) {
  if (offset === 0) return "Week0";
  if (offset > 0) return `Week+${offset}`;
  return `Week${offset}`;
}

function calendarHref(offset: number, member: string, userId: string, date?: string, minute?: number) {
  const params = new URLSearchParams();
  if (member !== userId) params.set("member", member);
  if (offset !== 0) params.set("week", String(offset));
  if (date) params.set("date", date);
  if (minute !== undefined) params.set("minute", String(minute));
  const query = params.toString();
  return query ? `/calendar?${query}` : "/calendar";
}

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

function dayLabel(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${WEEKDAY[weekdayIndex(date)]}`;
}

function minuteLabel(minute: number) {
  const hour = Math.floor(minute / 60);
  const rest = minute % 60;
  return `${String(hour).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const search = await searchParams;
  const one = (key: string) => {
    const value = search[key];
    return Array.isArray(value) ? value[0] ?? "" : value ?? "";
  };
  const people = listActiveMembers();
  const visiblePeople = people.filter((person) => canViewMemberCalendar(user, person));
  const requested = visiblePeople.find((member) => member.id === one("member"));
  const member = requested ?? people.find((person) => person.id === user.id) ?? user;
  const editable = member.id === user.id;
  const window = calendarEditWindow();
  const viewMax = 52;
  const rawOffset = Number(one("week"));
  const offset = Number.isInteger(rawOffset) ? Math.min(viewMax, Math.max(window.minOffset, rawOffset)) : 0;
  const canEditWeek = offset >= window.minOffset && offset <= window.maxOffset;
  const weekStart = addWeeks(window.current, offset);
  const days = daysOf(weekStart);
  const entries = listCalendarEntries(member.id, weekStart, addDays(weekStart, 6));
  const blocks = mergeCalendarEntries(entries);
  const bySlot = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) {
    for (let minute = entry.startMinute; minute < entry.endMinute; minute += SLOT_MINUTES) {
      const key = `${entry.date}|${minute}`;
      if (!bySlot.has(key)) bySlot.set(key, entry);
    }
  }
  const selectedDate = one("date");
  const selectedMinute = Number(one("minute"));
  const selected = bySlot.get(`${selectedDate}|${selectedMinute}`);
  const selectedBlock = blocks.find(
    (block) => block.date === selectedDate && selectedMinute >= block.startMinute && selectedMinute < block.endMinute,
  );
  const slots = calendarSlots();
  const ends = slots.map((minute) => minute + SLOT_MINUTES);
  const canEditSelection =
    editable &&
    canEditWeek &&
    Boolean(selectedDate) &&
    selectedMinute >= DAY_START_MINUTE &&
    selectedMinute < DAY_END_MINUTE &&
    selectedMinute % SLOT_MINUTES === 0;

  return (
    <Page title="일정관리">
      <p className="text-sm text-muted">
        Week0가 이번 주입니다. 지난주부터 1년까지 볼 수 있고, 이번 주부터 10주까지 적을 수 있습니다. 10주반복을 누르면 고른 날짜를 포함해 같은 요일로 10주 동안 들어갑니다. 업무 구분은 내부, 포트, LP, 자문, 투자, 기업, 행사, 점심, 저녁, 출장, 기타입니다. 개인 구분은 연차, 반차1, 반차2, 개인으로 표시됩니다.
      </p>
      <Banner text={one("error")} />
      {visiblePeople.length > 1 ? (
        <form className="flex flex-wrap items-end gap-2 text-sm" method="get">
          {offset !== 0 ? <input type="hidden" name="week" value={offset} /> : null}
          <Field label="멤버">
            <select className={inputClass()} name="member" defaultValue={member.id}>
              {visiblePeople.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </Field>
          <button className={buttonClass("ghost")} type="submit">
            보기
          </button>
        </form>
      ) : null}
      {!canEditSelection && selectedBlock ? (
        <Card>
          <h2 className="mb-2 font-medium">
            {member.name} · {dayLabel(selectedBlock.date)} {minuteLabel(selectedBlock.startMinute)}–{minuteLabel(selectedBlock.endMinute)}
          </h2>
          <p className="text-sm">구분 {selectedBlock.category}</p>
          <p className="text-sm">내용 {selectedBlock.title.trim() || selectedBlock.category}</p>
          {editable && selected ? <DeleteScheduleForm entryId={selected.id} /> : null}
        </Card>
      ) : null}
      {canEditSelection && selectedDate ? (
        <Card>
          <h2 className="mb-3 font-medium">
            {dayLabel(selectedDate)} {minuteLabel(selectedMinute)}
          </h2>
          <form action={saveCalendarAction} className="grid gap-3 md:grid-cols-2">
            <input type="hidden" name="date" value={selectedDate} />
            <Field label="시작">
              <select className={inputClass()} name="startMinute" defaultValue={selectedMinute}>
                {slots.map((minute) => (
                  <option key={minute} value={minute}>
                    {minuteLabel(minute)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="종료">
              <select className={inputClass()} name="endMinute" defaultValue={selectedBlock?.endMinute ?? Math.min(selectedMinute + 60, DAY_END_MINUTE)}>
                {ends.map((minute) => (
                  <option key={minute} value={minute}>
                    {minuteLabel(minute)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="구분">
              <select className={inputClass()} name="category" defaultValue={selected?.category || (selected?.kind === "private" ? "개인" : "내부")}>
                <optgroup label="업무">
                  {WORK_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="개인">
                  {PERSONAL_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </optgroup>
              </select>
            </Field>
            <Field label="내용">
              <input className={inputClass()} name="title" defaultValue={selected?.title ?? ""} placeholder="내용을 적지 않으면 구분이 표시됩니다." />
            </Field>
            <div className="flex flex-wrap gap-2 md:col-span-2">
              <button className={buttonClass()} name="repeat" value="0" type="submit">
                저장
              </button>
              <button className={buttonClass("ghost")} name="repeat" value="1" type="submit">
                10주반복
              </button>
            </div>
            <p className="text-sm text-muted md:col-span-2">10주반복은 위의 시작과 종료를 이 요일에, 고른 날짜를 포함해 10주 동안 넣습니다.</p>
          </form>
          {selected ? <DeleteScheduleForm entryId={selected.id} /> : null}
        </Card>
      ) : null}
      <Card>
        <div className="mb-1 flex items-center gap-2">
          <h2 className="text-sm font-medium">{weekCaption(offset)}</h2>
          <WeekLink offset={offset - 1} label="지난주" memberId={member.id} userId={user.id} min={window.minOffset} max={viewMax} />
          <WeekLink offset={offset + 1} label="다음주" memberId={member.id} userId={user.id} min={window.minOffset} max={viewMax} />
        </div>
        <ScheduleGrid
          compact
          compactFit="28rem"
          days={days.map((date) => ({ date, label: dayLabel(date) }))}
          today={window.today}
          selectedDate={selectedDate}
          selectedMinute={Number.isNaN(selectedMinute) ? undefined : selectedMinute}
          hrefFor={editable && canEditWeek ? (date, minute) => calendarHref(offset, member.id, user.id, date, minute) : undefined}
          blocks={blocks.map((block) => ({
            key: `${block.id}-${block.startMinute}`,
            date: block.date,
            startMinute: block.startMinute,
            endMinute: block.endMinute,
            label: scheduleLabel(block.category, block.title),
            kind: block.kind,
            href: editable && !canEditWeek ? calendarHref(offset, member.id, user.id, block.date, block.startMinute) : undefined,
          }))}
        />
      </Card>
    </Page>
  );
}

function DeleteScheduleForm({ entryId }: { entryId: string }) {
  return (
    <form action={deleteCalendarAction} className="mt-3">
      <input type="hidden" name="id" value={entryId} />
      <button className={buttonClass("ghost")} type="submit">
        이 일정 지우기
      </button>
      <p className="mt-2 text-sm text-muted">저장한 멤버가 지웁니다. 같은 요일의 반복 일정도 함께 지워지고, 미팅으로 여러 멤버에게 넣은 일정은 참석자 일정에서도 지워집니다.</p>
    </form>
  );
}

function WeekLink({
  offset,
  label,
  memberId,
  userId,
  min,
  max,
}: {
  offset: number;
  label: string;
  memberId: string;
  userId: string;
  min: number;
  max: number;
}) {
  if (offset < min || offset > max) {
    return <span className={`${buttonClass("ghost")} pointer-events-none opacity-40`}>{label}</span>;
  }
  return (
    <Link className={buttonClass("ghost")} href={calendarHref(offset, memberId, userId)}>
      {label}
    </Link>
  );
}
