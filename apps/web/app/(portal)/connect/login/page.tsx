import Link from "next/link";
import { redirect } from "next/navigation";
import { getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { demoEnabled } from "@/lib/demo";
import { getMe } from "@/lib/me";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AuthCard, AuthLink, SocialButtons } from "@/components/connect/AuthParts";
import { passwordLogin, sendMagicLink, signOutAction } from "./actions";

export default async function Login({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string; mode?: string; reset?: string }> }) {
  const locale = await getPortalLocale();
  const all = getMessages(locale).connect;
  const m = all.login, a = all.auth;
  const { sent, error, mode, reset } = await searchParams;
  // 입회 신청은 CBC 문의 페이지(/join)입니다. localizeHref 는 WMTO(/wmto) 경로로 바꾸므로 쓰지 않습니다.
  const joinHref = locale === "en" ? "/en/join" : "/join";

  // 이미 로그인한 경우: 활성 회원이면 앱으로, 아니면 가입 연결을 시도하고 안내를 보여 줍니다.
  const r = await getMe();
  if (r && !r.demo && r.me.status === "active") redirect("/connect");
  if (!r || !r.demo) {
    const supabase = await createSupabaseServerClient();
    const { data: cl } = await supabase.auth.getClaims();
    const uid = cl?.claims?.sub;
    if (uid) {
      // 관리자 계정은 회원 신청 상태와 무관하게 관리자 화면으로 보냅니다.
      const { data: adm } = await supabase.from("admins").select("user_id").eq("user_id", uid).maybeSingle();
      if (adm) redirect("/admin");
      const { data: st } = await supabase.rpc("link_my_member");
      if (st === "active") redirect("/connect");
      const key = (st === "applicant" || st === "unverified" || st === "inactive" ? st : "none") as "applicant" | "unverified" | "inactive" | "none";
      return (
        <AuthCard title={a.pending.title} sub={a.pending.signedAs.replace("{email}", String(cl?.claims?.email ?? ""))}
          footer={<form action={signOutAction}><button className="underline">{a.pending.logout}</button></form>}>
          <p role="status" className="rounded-2xl bg-tint p-5 text-accent">{a.pending[key]}</p>
          {key === "none" && <Link href={joinHref} className="cbtn mt-5 inline-flex w-full justify-center">{a.pending.apply}</Link>}
        </AuthCard>
      );
    }
  }

  const msg = error === "link" ? m.invalidLink : error === "inactive" ? m.inactive : error === "email" ? all.emailError
    : error === "creds" ? a.errors.creds : error === "unconfirmed" ? a.errors.unconfirmed : error === "generic" ? a.errors.generic : null;
  const link = mode === "link";
  return (
    <AuthCard title={a.loginTitle} sub={link ? m.sub : a.loginSub}
      footer={<>
        <p>{a.noAccount} <AuthLink href="/connect/signup">{a.signupTitle}</AuthLink></p>
        {demoEnabled() && <p><Link href="/connect/demo" className="font-medium text-accent underline">{all.demo.title}</Link></p>}
        <p>{m.notMember} <Link href={joinHref} className="underline">{m.apply}</Link></p>
      </>}>
      {reset && <p role="status" className="mb-5 rounded-2xl bg-tint p-4 text-sm text-accent">{a.resetDone}</p>}
      {!link && <SocialButtons google={a.google} apple={a.apple} or={a.or} note={a.socialNote} />}
      {link ? (
        sent ? <p role="status" className="rounded-2xl bg-tint p-5 text-accent">{m.sent}</p> : (
          <form action={sendMagicLink} className="space-y-4">
            <label className="block"><span className="mb-1.5 block text-sm font-medium">{m.email}</span><input name="email" type="email" required autoComplete="email" className="field" /></label>
            {msg && <p role="alert" className="text-sm text-clay">{msg}</p>}
            <button className="cbtn w-full">{m.send}</button>
          </form>
        )
      ) : (
        <form action={passwordLogin} className="space-y-4">
          <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.email}</span><input name="email" type="email" required autoComplete="email" className="field" /></label>
          <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.password}</span><input name="password" type="password" required autoComplete="current-password" className="field" /></label>
          {msg && <p role="alert" className="text-sm text-clay">{msg}</p>}
          <button className="cbtn w-full">{a.loginBtn}</button>
        </form>
      )}
      <p className="mt-5 flex flex-wrap justify-between gap-2 text-sm">
        <AuthLink href="/connect/forgot">{a.forgotLink}</AuthLink>
        <AuthLink href={link ? "/connect/login" : "/connect/login?mode=link"}>{link ? a.magicBack : a.magic}</AuthLink>
      </p>
    </AuthCard>
  );
}
