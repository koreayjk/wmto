"use server";
import { redirect } from "next/navigation";
import { enabledProviders } from "@/lib/auth-providers";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "";
const okEmail = (e: string) => /^\S+@\S+\.\S+$/.test(e) && e.length <= 200;

export async function passwordLogin(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!okEmail(email) || !password || !isSupabaseConfigured()) redirect("/connect/login?error=creds");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(`/connect/login?error=${/not confirmed/i.test(error.message) ? "unconfirmed" : "creds"}`);
  redirect("/connect");
}

export async function signUp(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!okEmail(email) || !isSupabaseConfigured()) redirect("/connect/signup?error=generic");
  if (password.length < 8 || password.length > 72) redirect("/connect/signup?error=password");
  if (password !== String(fd.get("password2") ?? "")) redirect("/connect/signup?error=match");
  if (fd.get("consent") !== "on") redirect("/connect/signup?error=consent");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${site()}/auth/confirm?next=/connect` } });
  if (error && !/registered|exists/i.test(error.message)) redirect("/connect/signup?error=generic");
  // 이미 가입된 이메일이어도 가입 여부가 드러나지 않도록 같은 안내를 보여 줍니다.
  redirect("/connect/signup?sent=1");
}

export async function oauth(fd: FormData) {
  const provider = String(fd.get("provider")) as "google" | "apple";
  if (!enabledProviders().includes(provider) || !isSupabaseConfigured()) redirect("/connect/login?error=generic");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${site()}/auth/confirm?next=/connect` } });
  if (error || !data.url) redirect("/connect/login?error=generic");
  redirect(data.url);
}

export async function sendMagicLink(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!okEmail(email) || !isSupabaseConfigured()) redirect("/connect/login?mode=link&error=creds");
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${site()}/auth/confirm?next=/connect` } });
  redirect("/connect/login?mode=link&sent=1");
}

export async function sendReset(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!okEmail(email) || !isSupabaseConfigured()) redirect("/connect/forgot?error=generic");
  const supabase = await createSupabaseServerClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${site()}/auth/confirm?next=/connect/reset` });
  redirect("/connect/forgot?sent=1");
}

export async function setNewPassword(fd: FormData) {
  const password = String(fd.get("password") ?? "");
  if (password.length < 8 || password.length > 72) redirect("/connect/reset?error=password");
  if (password !== String(fd.get("password2") ?? "")) redirect("/connect/reset?error=match");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/connect/login?error=link");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/connect/reset?error=generic");
  redirect("/connect/login?reset=1");
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/connect/login");
}
