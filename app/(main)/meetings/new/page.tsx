import { Link } from "@/components/link";
import { MeetingForm } from "@/components/meeting-form";
import { Banner, buttonClass, Card, Field, inputClass, Page } from "@/components/ui";
import { createMeetingAction, repeatWeeklyInternalAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { DURATIONS } from "@/lib/domain/slots";
import { isCivilDate, isWeekday, parseCivil, weekdayIndex } from "@/lib/domain/weeks";
import { calendarEditWindow, WORK_CATEGORIES } from "@/lib/services/calendar";
import { listActiveMembers } from "@/lib/services/catalog";
import { encodePreferredDays, parsePreferredDays, possibleMeetingSlots, type PreferredDay } from "@/lib/services/meetings";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_OPEN = 9 * 60;
const DAY_CLOSE = 20 * 60;
const PREFERRED_START_EARLIEST = 7 * 60;
const PREFERRED_START_LATEST = 21 * 60;
const PREFERRED_END_LATEST = 24 * 60;

function dayLabel(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${WEEKDAY[weekdayIndex(date)]}`;
}

function minuteLabel(minute: number) {
  const hour = Math.floor(minute / 60);
  const rest = minute % 60;
  return `${String(hour).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function daySpan(start: string, end: string) {
  return Math.round((parseCivil(end).getTime() - parseCivil(start).getTime()) / 86_400_000);
}

function list(value: string | string[] | undefined) {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value: string | string[] | undefined) {
  return list(value)[0] ?? "";
}

function clockOptions(start: number, end: number) {
  const options: number[] = [];
  for (let minute = start; minute <= end; minute += 30) options.push(minute);
  return options;
}

function validWindow(open: number | undefined, close: number | undefined, duration: number) {
  return (
    open !== undefined &&
    close !== undefined &&
    Number.isInteger(open) &&
    Number.isInteger(close) &&
    open % 30 === 0 &&
    close % 30 === 0 &&
    open >= PREFERRED_START_EARLIEST &&
    open <= PREFERRED_START_LATEST &&
    close <= PREFERRED_END_LATEST &&
    close - open >= duration
  );
}

function proposalHref(input: { category: string; title?: string; duration?: number; who?: string[]; days?: string; omit?: string[]; repeat?: boolean }) {
  const params = new URLSearchParams();
  params.set("category", input.category);
  if (input.title) params.set("title", input.title);
  if (input.duration) params.set("duration", String(input.duration));
  if (input.who && input.who.length > 0) params.set("who", input.who.join(","));
  if (input.days) params.set("days", input.days);
  if (input.omit && input.omit.length > 0) params.set("omit", input.omit.join(","));
  if (input.repeat) params.set("repeat", "1");
  return `/meetings/new?${params}`;
}

function pickKey(slot: { date: string; minute: number }) {
  return `${slot.date}@${slot.minute}`;
}

export default async function NewMeetingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const people = listActiveMembers();
  const category = (WORK_CATEGORIES as readonly string[]).includes(text(query.category)) ? text(query.category) : "";
  const title = text(query.title).trim();
  const durationValue = Number(text(query.duration) || 60);
  const duration = (DURATIONS as readonly number[]).includes(durationValue) ? durationValue : 60;
  const known = new Set(people.map((member) => member.id));
  const requested = new Set(text(query.who).split(",").map((id) => id.trim()).filter((id) => known.has(id)));
  if (known.has(user.id)) requested.add(user.id);
  const selected = people.filter((member) => requested.has(member.id)).map((member) => member.id);
  const window = calendarEditWindow();
  const earliest = window.current;
  const latest = window.lastDate;
  const stored = parsePreferredDays(text(query.days)).filter(
    (day) => day.date >= earliest && day.date <= latest && validWindow(day.open, day.close, duration),
  );
  let choices: PreferredDay[] = stored;
  let dateError = "";
  const incomingDate = text(query.date);
  if (incomingDate) {
    const open = Number(text(query.open));
    const close = Number(text(query.close));
    const next = [...stored.filter((day) => day.date !== incomingDate), { date: incomingDate, open, close }].sort((left, right) =>
      left.date.localeCompare(right.date),
    );
    if (!isCivilDate(incomingDate) || incomingDate < earliest || incomingDate > latest) dateError = "이번 주부터 10주 안의 날짜를 고릅니다.";
    else if (!isWeekday(incomingDate)) dateError = "평일만 고를 수 있습니다.";
    else if (!validWindow(open, close, duration)) dateError = "시작은 07:00–21:00, 끝은 24:00까지 30분 단위로 고르고, 선호 시간은 소요 시간보다 길어야 합니다.";
    else if (next.length > 1 && daySpan(next[0].date, next[next.length - 1].date) > 31) dateError = "고른 날짜의 처음과 끝은 31일을 넘길 수 없습니다.";
    else choices = next;
  }
  const days = encodePreferredDays(choices);
  const ready = choices.length > 0 && choices.every((day) => validWindow(day.open, day.close, duration));
  const slots =
    category && title && selected.length > 0 && ready
      ? possibleMeetingSlots(
          selected,
          choices[0].date,
          choices[choices.length - 1].date,
          duration,
          choices.map((day) => ({ date: day.date, start: day.open ?? 0, end: day.close ?? 0 })),
        )
      : [];
  const slotKeys = new Set(slots.map(pickKey));
  const omitted = text(query.omit)
    .split(",")
    .map((value) => value.trim())
    .filter((key) => slotKeys.has(key));
  const omittedSet = new Set(omitted);
  const picked = slots.filter((slot) => !omittedSet.has(pickKey(slot)));
  const repeat = text(query.repeat) === "1" && category === "내부" && user.role === "manager";
  const base = { category, title, duration, who: selected, days, omit: omitted, repeat };

  function togglePick(slot: { date: string; minute: number }) {
    const key = pickKey(slot);
    const next = omittedSet.has(key) ? omitted.filter((item) => item !== key) : [...omitted, key];
    return next.sort();
  }

  const grouped = new Map<string, { date: string; minute: number }[]>();
  for (const slot of slots) {
    const rows = grouped.get(slot.date) ?? [];
    rows.push(slot);
    grouped.set(slot.date, rows);
  }

  return (
    <Page title="미팅 제안">
      <Banner text={text(query.error)} />
      <p className="text-sm text-muted">
        업무 구분을 고르고 제목을 반영한 뒤 참석자를 고릅니다. 제안한 사람은 누르지 않아도 참석자에 포함됩니다. 그다음 가능 날짜와 그날의 선호 시간을 추가하면, 참석자가 함께 비어 있는 시간은 모두 선택된 상태입니다. 확인 요청을 누르면 그 시간으로 참석자에게 요청이 갑니다. 빼고 싶은 시간만 다시 누르면 해제됩니다. 내부 업무는 부문대표가 주간반복으로 1년 동안 넣을 수 있습니다. 이때는 가능 여부를 확인하지 않고 일정관리와 부문일정에 바로 들어갑니다.
      </p>
      <Card>
        <p className="mb-2 text-sm text-muted">업무 구분</p>
        <div className="flex flex-wrap gap-2">
          {WORK_CATEGORIES.map((item) =>
            item === category ? (
              <span key={item} className={buttonClass()}>
                {item}
              </span>
            ) : (
              <Link key={item} className={buttonClass("ghost")} href={`/meetings/new?category=${encodeURIComponent(item)}`}>
                {item}
              </Link>
            ),
          )}
        </div>
      </Card>
      {category ? (
        <Card>
          <form action="/meetings/new" className="grid gap-4 md:grid-cols-[1fr_8rem_auto] md:items-end">
            <input type="hidden" name="category" value={category} />
            {selected.length > 0 ? <input type="hidden" name="who" value={selected.join(",")} /> : null}
            {repeat ? <input type="hidden" name="repeat" value="1" /> : null}
            {days ? <input type="hidden" name="days" value={days} /> : null}
            {omitted.length > 0 ? <input type="hidden" name="omit" value={omitted.join(",")} /> : null}
            <Field label="제목">
              <input className={inputClass()} name="title" defaultValue={title} required placeholder="미팅 제목" />
            </Field>
            <Field label="소요">
              <select className={inputClass()} name="duration" defaultValue={String(duration)}>
                {DURATIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes}분
                  </option>
                ))}
              </select>
            </Field>
            <button className={buttonClass("ghost")} type="submit">
              {title ? "제목 반영" : "제목 적기"}
            </button>
          </form>
        </Card>
      ) : null}
      {category && title ? (
        <Card>
          <p className="mb-2 text-sm text-muted">참석자</p>
          <div className="flex flex-wrap gap-2">
            {people.map((member) => {
              const on = selected.includes(member.id);
              if (member.id === user.id) {
                return (
                  <span key={member.id} className={buttonClass()}>
                    {member.name}
                  </span>
                );
              }
              const who = on ? selected.filter((id) => id !== member.id) : [...selected, member.id];
              const ordered = people.filter((person) => who.includes(person.id)).map((person) => person.id);
              return (
                <Link key={member.id} className={on ? buttonClass() : buttonClass("ghost")} href={proposalHref({ ...base, who: ordered })}>
                  {member.name}
                </Link>
              );
            })}
          </div>
        </Card>
      ) : null}
      {category === "내부" && user.role === "manager" && title && selected.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          <Link className={repeat ? buttonClass("ghost") : buttonClass()} href={proposalHref({ ...base, repeat: false })}>
            가능 시간 확인
          </Link>
          <Link className={repeat ? buttonClass() : buttonClass("ghost")} href={proposalHref({ ...base, repeat: true })}>
            주간반복 1년
          </Link>
        </div>
      ) : null}
      {repeat ? (
        <Card>
          <h2 className="mb-2 text-sm font-medium">주간반복</h2>
          <p className="mb-3 text-sm text-muted">
            가능 여부를 확인하지 않습니다. 고른 요일과 시간을 앞으로 52주 동안 참석자의 일정관리와 부문일정에 넣습니다.
          </p>
          <form action={repeatWeeklyInternalAction} className="grid items-end gap-3 sm:grid-cols-[8rem_8rem_8rem_auto]">
            <input type="hidden" name="title" value={title} />
            {selected.map((id) => (
              <input key={id} type="hidden" name="required" value={id} />
            ))}
            <Field label="요일">
              <select className={inputClass()} name="weekday" defaultValue="1">
                {["월", "화", "수", "목", "금"].map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="시작">
              <select className={inputClass()} name="start" defaultValue={DAY_OPEN}>
                {clockOptions(DAY_OPEN, DAY_CLOSE - 30).map((minute) => (
                  <option key={minute} value={minute}>
                    {minuteLabel(minute)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="끝">
              <select className={inputClass()} name="end" defaultValue={DAY_OPEN + 60}>
                {clockOptions(DAY_OPEN + 30, DAY_CLOSE).map((minute) => (
                  <option key={minute} value={minute}>
                    {minuteLabel(minute)}
                  </option>
                ))}
              </select>
            </Field>
            <button className={buttonClass()} type="submit">
              일정에 반영
            </button>
          </form>
        </Card>
      ) : null}
      {!repeat && category && title && selected.length > 0 ? (
        <Card>
          <h2 className="mb-2 text-sm font-medium">가능 날짜와 선호 시간</h2>
          <p className="mb-3 text-sm text-muted">
            이번 주부터 10주 안의 평일을 추가합니다. 시작은 07:00–21:00, 끝은 24:00까지 30분 단위이며, 선호 시간은 소요 시간보다 길어야 합니다. 같은 날짜를 다시 추가하면 선호 시간이 바뀝니다.
          </p>
          {choices.length > 0 ? (
            <ul className="mb-4 grid gap-2">
              {choices.map((day) => (
                <li key={day.date} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {dayLabel(day.date)} {minuteLabel(day.open ?? 0)}–{minuteLabel(day.close ?? 0)}
                  </span>
                  <Link
                    className={buttonClass("ghost")}
                    href={proposalHref({ ...base, days: encodePreferredDays(choices.filter((item) => item.date !== day.date)) })}
                  >
                    빼기
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <form action="/meetings/new" className="grid items-end gap-3 sm:grid-cols-[1fr_8rem_8rem_auto]">
            <input type="hidden" name="category" value={category} />
            <input type="hidden" name="title" value={title} />
            <input type="hidden" name="duration" value={duration} />
            <input type="hidden" name="who" value={selected.join(",")} />
            {days ? <input type="hidden" name="days" value={days} /> : null}
            {omitted.length > 0 ? <input type="hidden" name="omit" value={omitted.join(",")} /> : null}
            <Field label="날짜">
              <input className={inputClass()} type="date" name="date" min={earliest} max={latest} required />
            </Field>
            <Field label="시작">
              <select className={inputClass()} name="open" defaultValue="" required>
                <option value="">시간</option>
                {clockOptions(PREFERRED_START_EARLIEST, PREFERRED_START_LATEST).map((minute) => (
                  <option key={minute} value={minute}>
                    {minuteLabel(minute)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="끝">
              <select className={inputClass()} name="close" defaultValue="" required>
                <option value="">시간</option>
                {clockOptions(PREFERRED_START_EARLIEST + 30, PREFERRED_END_LATEST).map((minute) => (
                  <option key={minute} value={minute}>
                    {minuteLabel(minute)}
                  </option>
                ))}
              </select>
            </Field>
            <button className={buttonClass("ghost")} type="submit">
              날짜 추가
            </button>
          </form>
          {dateError ? <p className="mt-3 text-sm text-muted">{dateError}</p> : null}
        </Card>
      ) : null}
      {!repeat && category && title && selected.length > 0 && ready ? (
        <Card>
          <h2 className="mb-2 text-sm font-medium">공동 가능 시간</h2>
          <p className="mb-2 text-sm text-muted">
            참석자 일정관리에서 추가한 날짜의 선호 시간 안에 함께 비어 있는 시간입니다. 모두 선택된 상태이며, 다시 누르면 그 시간만 빠집니다.
          </p>
          {slots.length === 0 ? <p className="text-sm text-muted">추가한 날짜와 선호 시간 안에서 참석자가 모두 비어 있는 시간이 없습니다.</p> : null}
          <div className="space-y-3">
            {[...grouped.entries()].map(([day, rows]) => (
              <div key={day}>
                <p className="mb-1 text-xs text-muted">
                  {dayLabel(day)} {minuteLabel(choices.find((item) => item.date === day)?.open ?? 0)}–
                  {minuteLabel(choices.find((item) => item.date === day)?.close ?? 0)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {rows.map((slot) => {
                    const on = !omittedSet.has(pickKey(slot));
                    return (
                      <Link key={`${slot.date}-${slot.minute}`} className={on ? buttonClass() : buttonClass("ghost")} href={proposalHref({ ...base, omit: togglePick(slot) })}>
                        {minuteLabel(slot.minute)}–{minuteLabel(slot.minute + duration)}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      {!repeat && picked.length > 0 ? (
        <Card>
          <p className="mb-3 text-sm">
            선택 {picked.map((slot) => `${dayLabel(slot.date)} ${minuteLabel(slot.minute)}–${minuteLabel(slot.minute + duration)}`).join(" · ")}
          </p>
          <MeetingForm attendeeIds={selected} picks={picked} category={category} title={title} days={days} durationMinutes={duration} week={0} action={createMeetingAction} />
        </Card>
      ) : null}
    </Page>
  );
}
