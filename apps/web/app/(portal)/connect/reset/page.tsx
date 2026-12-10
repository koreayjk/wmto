import { redirect } from "next/navigation";
import { getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/connect/AuthParts";
import { setNewPassword } from "../login/actions";

export default async function Reset({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const a = getMessages(await getPortalLocale()).connect.auth;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/connect/login?error=link"); // 재설정 링크로 들어온 경우에만 사용
  const { error } = await searchParams;
  const msg = error && a.errors[error as keyof typeof a.errors] ? a.errors[error as keyof typeof a.errors] : null;
  return (
    <AuthCard title={a.resetTitle} sub={a.resetSub}>
      <form action={setNewPassword} className="space-y-4">
        <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.newPassword} <span className="font-normal text-soft">({a.pwHint})</span></span><input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className="field" /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-medium">{a.password2}</span><input name="password2" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className="field" /></label>
        {msg && <p role="alert" className="text-sm text-clay">{msg}</p>}
        <button className="cbtn w-full">{a.resetBtn}</button>
      </form>
    </AuthCard>
  );
}
