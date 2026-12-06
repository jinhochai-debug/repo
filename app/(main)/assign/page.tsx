import Link from "next/link";
import { confirmAssignAction } from "@/lib/actions";
import { requireManager } from "@/lib/auth";
import { formatHours, formatWeekLabel, MODE_LABEL } from "@/lib/format";
import { scenarioFromSearch, type Scenario } from "@/lib/scenario";
import { recommendScenario, scenarioAllocations } from "@/lib/services/assign";
import { listMemberOpenHours, weekOffsetOf } from "@/lib/services/calendar";
import { listCategories, listTags } from "@/lib/services/catalog";
import { buttonClass, Card, Field, inputClass, Page } from "@/components/ui";

function weekCaption(current: string, weekStart: string) {
  const offset = weekOffsetOf(weekStart, current);
  if (offset === 0) return "Week0";
  if (offset > 0) return `Week+${offset}`;
  return `Week${offset}`;
}

export default async function AssignPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireManager();
  const search = await searchParams;
  const scenario = scenarioFromSearch(search);
  const categories = listCategories();
  const tags = listTags();
  const one = (key: string) => {
    const value = search[key];
    return Array.isArray(value) ? value[0] ?? "" : value ?? "";
  };
  const compareRaw = search.compare;
  const compareIds = (Array.isArray(compareRaw) ? compareRaw : compareRaw ? [compareRaw] : []).slice(0, 3);
  const ranked = scenario ? recommendScenario(scenario) : [];
  const preview = scenario ? scenarioAllocations(scenario) : [];
  const tooMany = Array.isArray(compareRaw) && compareRaw.length > 3;
  const openHours = listMemberOpenHours();

  return (
    <Page title="배정 시뮬레이션">
      <p className="text-sm text-muted">
        Week-1부터 Week+8까지, 그 주 가용 시간에서 평일 09:00–18:00에 일정관리로 적힌 업무와 개인 일정을 뺀 빈 시간입니다.
      </p>
      <div className="overflow-auto rounded-2xl border border-line bg-card">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium">멤버</th>
              {openHours.weeks.map((week) => (
                <th key={week} className={`px-2 py-2 text-left font-medium whitespace-nowrap ${week === openHours.current ? "text-accent" : ""}`}>
                  {weekCaption(openHours.current, week)}
                  <div className="text-[10px] font-normal text-muted">{`${Number(week.slice(5, 7))}/${Number(week.slice(8, 10))}`}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {openHours.rows.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="sticky left-0 z-10 bg-card px-3 py-2 whitespace-nowrap">
                  <Link className="underline" href={`/calendar?member=${row.id}`}>
                    {row.name}
                  </Link>
                </td>
                {row.hours.map((hours, index) => (
                  <td key={openHours.weeks[index]} className={`px-2 py-2 whitespace-nowrap ${openHours.weeks[index] === openHours.current ? "bg-paper" : ""}`}>
                    {formatHours(hours)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Card>
        <form className="grid gap-3 md:grid-cols-2" method="get">
          <Field label="제목">
            <input className={inputClass()} name="title" defaultValue={scenario?.title ?? ""} required />
          </Field>
          <Field label="분류">
            <select className={inputClass()} name="categoryId" defaultValue={scenario?.categoryId ?? categories[0]?.id}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="시작">
            <input className={inputClass()} type="date" name="startDate" defaultValue={scenario?.startDate ?? ""} required />
          </Field>
          <Field label="종료">
            <input className={inputClass()} type="date" name="endDate" defaultValue={scenario?.endDate ?? ""} required />
          </Field>
          <Field label="배분">
            <select className={inputClass()} name="mode" defaultValue={scenario?.mode ?? "weekly_fixed"}>
              <option value="weekly_fixed">{MODE_LABEL.weekly_fixed}</option>
              <option value="spread_total">{MODE_LABEL.spread_total}</option>
            </select>
          </Field>
          <Field label="주당 또는 총시간">
            <input className={inputClass()} name="weeklyHours" defaultValue={scenario?.weeklyHours ?? 8} />
            <input className="mt-2 w-full rounded-lg border border-line px-3 py-2 text-sm" name="totalHours" defaultValue={scenario?.totalHours ?? ""} placeholder="총시간" />
          </Field>
          <div className="md:col-span-2 flex flex-wrap gap-3 text-sm">
            {tags.map((tag) => (
              <label key={tag.id}>
                <input type="checkbox" name="tagIds" value={tag.id} defaultChecked={scenario?.tagIds.includes(tag.id)} /> {tag.name}
              </label>
            ))}
          </div>
          <button className={buttonClass()} type="submit">
            비교 계산
          </button>
        </form>
      </Card>
      {scenario && preview.length > 0 ? (
        <Card>
          <p className="mb-2 text-sm text-muted">
            펼침 {preview.map((row) => `${formatWeekLabel(row.weekStart)} ${formatHours(row.hours)}시간`).join(", ")}
          </p>
          {one("error") ? <p className="mb-2 text-sm text-overink">{one("error")}</p> : null}
          {tooMany ? <p className="mb-2 text-sm text-overink">비교는 3명까지입니다. 앞에서 3명만 보여 줍니다.</p> : null}
          <form method="get" className="space-y-3">
            <ScenarioFields scenario={scenario} />
            <ul className="divide-y divide-line">
              {ranked.map((row) => (
                <li key={row.memberId} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <label className="flex gap-2">
                    <input type="checkbox" name="compare" value={row.memberId} defaultChecked={compareIds.includes(row.memberId)} />
                    <span>
                      <span className="font-medium">{row.name}</span> · {row.feasible ? "가능" : "불가"}
                      <br />
                      <span className="text-muted">{row.reason}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <button className={buttonClass("ghost")} type="submit">
              고른 사람 비교
            </button>
          </form>
          {compareIds.length > 0 ? (
            <div className="mt-4 overflow-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr>
                    <th className="px-2 py-1 text-left">주</th>
                    {compareIds.map((id) => (
                      <th key={id} className="px-2 py-1 text-left">
                        {ranked.find((row) => row.memberId === id)?.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.map((week) => (
                    <tr key={week.weekStart} className="border-t border-line">
                      <td className="px-2 py-1">{formatWeekLabel(week.weekStart)}</td>
                      {compareIds.map((id) => {
                        const cell = ranked.find((row) => row.memberId === id)?.weeks.find((item) => item.weekStart === week.weekStart);
                        return (
                          <td key={id} className="px-2 py-1">
                            {cell ? `${formatHours(cell.before)} → ${formatHours(cell.after)} / ${formatHours(cell.capacity)}` : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="mt-4 space-y-2">
            {ranked.map((row) => (
              <form key={row.memberId} action={confirmAssignAction}>
                <ScenarioFields scenario={scenario} />
                <input type="hidden" name="memberId" value={row.memberId} />
                {one("needAck") === row.memberId ? <input type="hidden" name="acknowledge" value="1" /> : null}
                <button className={buttonClass(row.feasible ? "primary" : "ghost")} type="submit">
                  {one("needAck") === row.memberId ? "과부하를 알고 배정" : `${row.name}에게 확정`}
                </button>
              </form>
            ))}
          </div>
        </Card>
      ) : null}
    </Page>
  );
}

function ScenarioFields({ scenario }: { scenario: Scenario }) {
  return (
    <>
      <input type="hidden" name="title" value={scenario.title} />
      <input type="hidden" name="categoryId" value={scenario.categoryId} />
      <input type="hidden" name="startDate" value={scenario.startDate} />
      <input type="hidden" name="endDate" value={scenario.endDate} />
      <input type="hidden" name="mode" value={scenario.mode} />
      <input type="hidden" name="weeklyHours" value={scenario.weeklyHours ?? ""} />
      <input type="hidden" name="totalHours" value={scenario.totalHours ?? ""} />
      {scenario.tagIds.map((tag) => (
        <input key={tag} type="hidden" name="tagIds" value={tag} />
      ))}
    </>
  );
}
