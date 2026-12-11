import { renameMemberAction } from "@/lib/actions";
import { requireManager } from "@/lib/auth";
import { listMembers, MEMBER_RANKS, memberRankName, promotionRanks, splitMemberName } from "@/lib/services/catalog";
import { Banner, buttonClass, Card, inputClass, Page } from "@/components/ui";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const user = await requireManager();
  const query = await searchParams;
  const rows = listMembers()
    .filter((member) => member.id !== user.id)
    .sort((a, b) => {
      const rankA = MEMBER_RANKS.indexOf(memberRankName(a.name) ?? "선임");
      const rankB = MEMBER_RANKS.indexOf(memberRankName(b.name) ?? "선임");
      return (rankA < 0 ? MEMBER_RANKS.length : rankA) - (rankB < 0 ? MEMBER_RANKS.length : rankB) || a.name.localeCompare(b.name, "ko");
    });

  return (
    <Page title="멤버">
      <p className="text-sm text-muted">
        직급과 이름을 적습니다. 직급은 현재 직급이거나 더 높은 직급만 고를 수 있고, 바꾸면 그 직급의 권한이 적용됩니다. 로그인 아이디는 직급과 이름을 붙인 값입니다.
      </p>
      {query.saved ? <p className="rounded-lg bg-slack px-3 py-2 text-sm text-slackink">저장했습니다.</p> : null}
      <Banner text={query.error} />
      <Card>
        <ul className="divide-y divide-line">
          {rows.map((member) => {
            const parts = splitMemberName(member.name);
            const ranks = promotionRanks(parts.rank);
            return (
              <li key={member.id} className="py-3 first:pt-0 last:pb-0">
                <form action={renameMemberAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={member.id} />
                  <select
                    className={`${inputClass()} w-32`}
                    name="rank"
                    defaultValue={parts.rank && ranks.includes(parts.rank) ? parts.rank : ranks[0]}
                    aria-label={`${member.name} 직급`}
                  >
                    {ranks.map((rank) => (
                      <option key={rank} value={rank}>
                        {rank}
                      </option>
                    ))}
                  </select>
                  <input
                    className={`${inputClass()} max-w-xs`}
                    name="given"
                    defaultValue={parts.given}
                    required
                    aria-label={`${member.name} 이름`}
                  />
                  <button className={buttonClass("ghost")} type="submit">
                    저장
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      </Card>
    </Page>
  );
}
