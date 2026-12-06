import { login } from "@/lib/auth";
import { Banner, buttonClass, Card, Field, inputClass, Page } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <div className="w-full">
        <Page title="PED Scheduler">
          <Card>
            <form action={login} className="space-y-3">
              <Banner text={error ? "아이디 또는 비밀번호가 맞지 않습니다." : undefined} />
              <Field label="아이디">
                <input className={inputClass()} name="name" autoComplete="username" required />
              </Field>
              <Field label="비밀번호">
                <input className={inputClass()} name="password" type="password" autoComplete="current-password" required />
              </Field>
              <button className={buttonClass()} type="submit">
                들어가기
              </button>
            </form>
          </Card>
        </Page>
      </div>
    </main>
  );
}
