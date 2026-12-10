import { getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { AuthCard, AuthLink, SocialButtons } from "@/components/connect/AuthParts";
import { signUp } from "../login/actions";

export default async function Signup({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const locale = await getPortalLocale();
  const a = getMessages(locale).connect.auth;
  const { sent, error } = await searchParams;
  const msg = error && a.errors[error as keyof typeof a.errors] ? a.errors[error as keyof typeof a.errors] : null;
  const en = locale === "en";
  return (
    <AuthCard title={a.signupTitle} sub={a.signupSub} footer={<p>{a.hasAccount} <AuthLink href="/connect/login">{a.loginTitle}</AuthLink></p>}>
      {sent ? <p role="status" className="rounded-2xl bg-tint p-5 text-accent">{a.signupSent}</p> : (
        <>
          <SocialButtons google={a.google} apple={a.apple} or={a.or} note={a.socialNote} />
          <form action={signUp} className="space-y-4">
            <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.email}</span><input name="email" type="email" required autoComplete="email" className="field" /></label>
            <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.password} <span className="font-normal text-soft">({a.pwHint})</span></span><input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className="field" /></label>
            <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.password2}</span><input name="password2" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className="field" /></label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="consent" required className="mt-1 h-5 w-5 shrink-0 accent-[var(--clay)]" />
              <span>{a.agree}<span className="mt-1 block text-soft"><a href={en ? "/en/terms" : "/terms"} target="_blank" className="underline">{a.terms}</a> · <a href={en ? "/en/privacy" : "/privacy"} target="_blank" className="underline">{a.privacy}</a></span></span>
            </label>
            {msg && <p role="alert" className="text-sm text-clay">{msg}</p>}
            <button className="cbtn w-full">{a.signupBtn}</button>
          </form>
        </>
      )}
    </AuthCard>
  );
}
