import { getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { AuthCard, AuthLink } from "@/components/connect/AuthParts";
import { sendReset } from "../login/actions";

export default async function Forgot({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const a = getMessages(await getPortalLocale()).connect.auth;
  const { sent, error } = await searchParams;
  return (
    <AuthCard title={a.forgotTitle} sub={a.forgotSub} footer={<p><AuthLink href="/connect/login">{a.toLogin}</AuthLink></p>}>
      {sent ? <p role="status" className="rounded-2xl bg-tint p-5 text-accent">{a.forgotSent}</p> : (
        <form action={sendReset} className="space-y-4">
          <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.email}</span><input name="email" type="email" required autoComplete="email" className="field" /></label>
          {error && <p role="alert" className="text-sm text-clay">{a.errors.generic}</p>}
          <button className="cbtn w-full">{a.forgotBtn}</button>
        </form>
      )}
    </AuthCard>
  );
}
