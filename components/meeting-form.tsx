import { buttonClass, Field, inputClass } from "./ui";

export function MeetingForm({
  attendeeIds,
  picks,
  category,
  title,
  days,
  durationMinutes,
  week,
  action,
}: {
  attendeeIds: string[];
  picks: { date: string; minute: number }[];
  category: string;
  title: string;
  days: string;
  durationMinutes: number;
  week: number;
  action: (form: FormData) => void;
}) {
  return (
    <form action={action} className="grid gap-4 md:grid-cols-2">
      <input type="hidden" name="category" value={category} />
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="days" value={days} />
      <input type="hidden" name="durationMinutes" value={durationMinutes} />
      <input type="hidden" name="week" value={week} />
      {attendeeIds.map((id) => (
        <input key={id} type="hidden" name="required" value={id} />
      ))}
      {picks.map((slot) => (
        <input key={`${slot.date}@${slot.minute}`} type="hidden" name="slot" value={`${slot.date}@${slot.minute}`} />
      ))}
      <Field label="회신 기한">
        <div className="flex gap-2">
          <input className={inputClass()} type="date" name="replyDate" />
          <select className={inputClass()} name="replyTime" defaultValue="">
            <option value="">시간</option>
            {Array.from({ length: 48 }, (_, index) => {
              const hour = Math.floor(index / 2);
              const minute = index % 2 === 0 ? "00" : "30";
              const label = `${String(hour).padStart(2, "0")}:${minute}`;
              return (
                <option key={label} value={label}>
                  {label}
                </option>
              );
            })}
          </select>
        </div>
      </Field>
      <p className="self-end text-sm text-stone-600">고른 시간은 모두 확인 요청이 됩니다. 여러 시간이 남으면 제안자가 하나를 결정합니다.</p>
      <div className="md:col-span-2">
        <Field label="안건">
          <textarea className={inputClass()} name="agenda" rows={3} />
        </Field>
      </div>
      <div className="flex gap-2">
        <button className={buttonClass("ghost")} name="send" value="0" type="submit">
          초안 저장
        </button>
        <button className={buttonClass()} name="send" value="1" type="submit">
          확인 요청
        </button>
      </div>
    </form>
  );
}
