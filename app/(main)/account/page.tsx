import { redirect } from "next/navigation";
import { changePasswordAction } from "@/lib/actions";
import { getSessionMember } from "@/lib/auth";
import { Banner, buttonClass, Card, Field, inputClass, Page } from "@/components/ui";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; first?: string }>;
}) {
  const user = await getSessionMember();
  if (!user) redirect("/login");
  const query = await searchParams;
  return (
    <Page title="비밀번호">
      <Card>
        <p className="text-sm text-muted">아이디는 멤버 이름입니다. 비밀번호는 본인만 바꿀 수 있습니다.</p>
        <p className="mt-2 text-sm">
          아이디 <span className="font-medium">{user.name}</span>
        </p>
        {query.first ? (
          <p className="mt-3 rounded-lg bg-ok px-3 py-2 text-sm text-okink">
            초기 비밀번호로 들어왔습니다. 원하는 비밀번호로 바꾸세요.
          </p>
        ) : null}
        {query.saved ? <p className="mt-3 rounded-lg bg-slack px-3 py-2 text-sm text-slackink">비밀번호를 바꿨습니다.</p> : null}
        <form action={changePasswordAction} className="mt-4 max-w-md space-y-3">
          <Banner text={query.error} />
          <Field label="현재 비밀번호">
            <input className={inputClass()} name="current" type="password" autoComplete="current-password" required />
          </Field>
          <Field label="새 비밀번호">
            <input className={inputClass()} name="next" type="password" autoComplete="new-password" minLength={8} required />
          </Field>
          <Field label="새 비밀번호 확인">
            <input className={inputClass()} name="confirm" type="password" autoComplete="new-password" minLength={8} required />
          </Field>
          <button className={buttonClass()} type="submit">
            비밀번호 변경
          </button>
        </form>
      </Card>
    </Page>
  );
}
