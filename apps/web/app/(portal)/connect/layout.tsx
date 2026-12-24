import type { Metadata, Viewport } from "next";
import { getMe, hasMission } from "@/lib/me";
import { getMessages, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { BottomNav, type NavItem } from "@/components/connect/BottomNav";
import { ServiceWorker } from "@/components/ServiceWorker";
import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { VIEW_AS_COOKIE } from "@/lib/viewas";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { demoModes, pickDemoMember, type DemoMode } from "@/lib/demo";
import { BRAND, BRAND_FULL } from "@/lib/brand";
import { Sidebar, type SideGroup } from "@/components/connect/Sidebar";
import { ContentFrame } from "@/components/connect/ContentFrame";
import { DemoHint } from "@/components/connect/DemoHint";
import { Avatar } from "@/components/connect/Avatar";
import { DemoGuard } from "@/components/connect/DemoGuard";

export const metadata: Metadata = {
  title: `${BRAND} · ${BRAND_FULL}`,
  manifest: "/manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: BRAND, statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#16130f", viewportFit: "cover" };
// 로그인 상태에 따라 달라지므로 정적 생성 금지
export const dynamic = "force-dynamic";

async function exitViewAs() {
  "use server";
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect("/admin/view-as");
}

/** 언어 바꾸기(한국어 / English): 쿠키에 저장하고 화면을 다시 그립니다. */
async function switchLocale(fd: FormData) {
  "use server";
  const v = fd.get("locale");
  if (isLocale(v)) (await cookies()).set(LOCALE_COOKIE, v, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/connect", "layout");
}

/** 공개 데모: 사업가 / 선교사 / 후원자 모드 바꾸기 */
async function switchDemoMode(fd: FormData) {
  "use server";
  const mode = String(fd.get("mode") ?? "") as DemoMode;
  if (!(demoModes as readonly string[]).includes(mode)) return;
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  const { data: dv } = await supabase.from("demo_viewers").select("user_id").eq("user_id", auth.user.id).maybeSingle();
  if (!dv) return;
  const id = await pickDemoMember(mode);
  if (!id) return;
  (await cookies()).set(VIEW_AS_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 });
  redirect("/connect");
}

/** 체험: CBC 사업가 ↔ 선교 승인 사업가 보기 전환 */
async function switchDemoPersona(fd: FormData) {
  "use server";
  const to = String(fd.get("to") ?? "");
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  const { data: dv } = await supabase.from("demo_viewers").select("user_id").eq("user_id", auth.user.id).maybeSingle();
  if (!dv) return;
  const id = to === "mission"
    ? (await createSupabaseAdminClient().from("members").select("id").eq("email", "demo.mentor061@demo.wmto.invalid").eq("mission_status", "approved").maybeSingle()).data?.id as string | undefined
    : await pickDemoMember("mentor");
  if (!id) return;
  (await cookies()).set(VIEW_AS_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 });
  redirect("/connect");
}

async function exitDemo() {
  "use server";
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect("/connect/demo");
}

export default async function ConnectLayout({ children }: { children: React.ReactNode }) {
  const locale = await getPortalLocale();
  const m = getMessages(locale).connect;
  const r = await getMe();
  const active = r && r.me.status === "active" ? r.me : null;

  const items: NavItem[] = [{ href: "/connect", label: m.nav.home }, { href: "/connect/events", label: m.nav.events }];
  if ((active?.role === "mentor" && hasMission(active)) || active?.role === "partner") {
    items.push({ href: "/connect/mentoring", label: m.nav.mentoring }, { href: "/connect/report", label: m.nav.report });
  }
  if (active?.role === "sponsor") {
    items.push({ href: "/connect/giving", label: m.sponsor.navGiving }, { href: "/connect/news", label: m.sponsor.navNews });
  }
  items.push({
    href: "/connect/more",
    label: m.nav.more,
    also: ["/connect/presentations", "/connect/circles", "/connect/testimonials", "/connect/records", "/connect/privacy", "/connect/review", "/connect/dashboard", "/connect/renewal", "/connect/notifications", "/connect/mission", "/connect/one-to-one", "/connect/visitors", "/connect/tent", "/connect/growth", "/connect/matching", "/connect/referrals", "/connect/thanks", "/connect/academy", "/connect/profile", "/connect/fund"],
  });

  const it = m.more.items;
  const role = active?.role;
  const network: { href: string; label: string }[] = [{ href: "/connect/tent", label: m.tent.title }, { href: "/connect/directory", label: locale === "en" ? "Member businesses" : "회원 사업 둘러보기" }];
  if (role === "partner") network.push({ href: "/connect/matching", label: it.matching.name }, { href: "/connect/thanks", label: it.thanks.name });
  const missionOk = !!active && hasMission(active);
  if (role === "mentor") network.push({ href: "/connect/presentations", label: m.presentations.nav }, { href: "/connect/circles", label: m.circles.nav }, { href: "/connect/testimonials", label: m.testimonials.nav }, { href: "/connect/one-to-one", label: m.oneToOne.nav }, { href: "/connect/visitors", label: m.visitors.nav }, ...(missionOk ? [{ href: "/connect/matching", label: it.requests.name }] : r?.demo ? [] : [{ href: "/connect/mission", label: m.mission.nav }]), { href: "/connect/referrals", label: it.referrals.name }, ...(missionOk ? [{ href: "/connect/thanks", label: it.thanks.name }] : []));
  const activity = [{ href: "/connect/events", label: m.nav.events }];
  const reports: { href: string; label: string }[] = [];
  if (role === "mentor" || role === "partner") {
    if (role === "partner" || missionOk) activity.push({ href: "/connect/mentoring", label: m.nav.mentoring });
    if (role === "partner" || missionOk) reports.push({ href: "/connect/report", label: m.report.title });
    reports.push({ href: "/connect/growth", label: it.growth.name });
  }
  let unread = 0;
  let isLeader = false;
  if (active?.role === "mentor" && r && !r.demo && !r.viewAs) {
    const { data: ld } = await r.supabase.from("chapter_leaders").select("chapter_id").eq("member_id", active.id).limit(1);
    isLeader = (ld ?? []).length > 0;
  }
  if (active && r && !r.demo && !r.viewAs) {
    const { count } = await r.supabase.from("notifications").select("id", { count: "exact", head: true }).eq("member_id", active.id).is("read_at", null);
    unread = count ?? 0;
  }
  const groups: SideGroup[] = [{ items: [{ href: "/connect", label: m.nav.home }, ...(active ? [{ href: "/connect/notifications", label: unread > 0 ? `${m.notifications.nav} (${unread})` : m.notifications.nav }] : [])] }];
  if (role === "sponsor") {
    groups.push({ title: m.sponsor.group, items: [{ href: "/connect/giving", label: m.sponsor.navGiving }, { href: "/connect/news", label: m.sponsor.navNews }, { href: "/connect/fund", label: m.sponsor.navFund }] });
  }
  if (role === "mentor" && missionOk) network.push({ href: "/connect/fund", label: m.sponsor.navFund });
  if (network.length) groups.push({ title: m.side.network, items: network });
  groups.push({ title: m.side.activity, items: activity });
  if (role === "mentor") reports.push({ href: "/connect/records", label: m.records.nav });
  if (isLeader) reports.push({ href: "/connect/dashboard", label: m.dashboard.nav }, { href: "/connect/review", label: m.review.nav }, { href: "/connect/renewal", label: m.renewal.nav });
  if (reports.length) groups.push({ title: m.side.report, items: reports });
  groups.push({ title: m.side.learn, items: [{ href: "/connect/academy", label: it.academy.name }] }, { items: [{ href: "/connect/profile", label: it.profile.name }] });
  const stageName = active?.stage ? m.stageNames[active.stage as keyof typeof m.stageNames] : null;

  return (
    <div className={`connect min-h-svh ${r?.demo ? "pt-[3.25rem]" : r?.viewAs ? "pt-9" : ""}`}>
      <ServiceWorker />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@300;400;500;600&family=IBM+Plex+Sans+KR:wght@300;400;500;600;700&display=swap" precedence="default" />
      {r?.demo && (
        <div className="fixed inset-x-0 top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 bg-ink px-4 py-1.5 text-[13px] text-white">
          <span className="hidden sm:inline">{m.demo.bar}</span>
          {active?.role === "mentor" && (
            <form action={switchDemoPersona}>
              <input type="hidden" name="to" value={hasMission(active) ? "cbc" : "mission"} />
              <button className="rounded-full bg-white/15 px-3 py-1 text-white hover:bg-white/25">{hasMission(active) ? m.demo.asCbc : m.demo.asMission}</button>
            </form>
          )}
          <form action={exitDemo}><button className="rounded-full px-3 py-1 text-white/70 hover:text-white">{m.demo.exit}</button></form>
        </div>
      )}
      {r?.viewAs && !r.demo && (
        <div className="fixed inset-x-0 top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-ink px-4 py-2 text-[13px] text-white">
          <span>
            관리자 보기 중: <b>{r.viewAs.name}</b>
            {r.viewAs.role ? ` (${getMessages(locale).apply.options.role[r.viewAs.role]})` : ""} · 읽기 전용입니다. 저장은 되지 않습니다.
          </span>
          <form action={exitViewAs}><button className="rounded-full bg-white/15 px-3 py-1 font-medium hover:bg-white/25">나가기</button></form>
        </div>
      )}
      <div className={active ? "app-shell lg:flex lg:min-h-[calc(100svh-2.5rem)]" : "lg:flex"}>
      {active && (
        <aside className="relative z-20 hidden w-64 shrink-0 border-r border-black/[0.06] lg:block">
          <div className={`sticky flex flex-col overflow-y-auto px-5 py-7 ${r?.demo ? "top-[3.25rem] h-[calc(100svh-3.25rem-1.25rem)]" : r?.viewAs ? "top-9 h-[calc(100svh-2.25rem-1.25rem)]" : "top-5 h-[calc(100svh-2.5rem)]"}`}>
            <div className="mb-5 flex items-center gap-2.5 px-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/cbc-mark.svg" alt={BRAND} width={52} height={32} className="h-9 w-auto" />
              <span className="text-[11px] font-semibold uppercase leading-tight tracking-[0.14em] text-ink/70">Christian<br />Business Connect</span>
            </div>
            <Sidebar groups={groups} footer={role === "mentor" ? (
              <>
                <div className="rounded-3xl bg-[#f6f6f7] p-4 text-center">
                  <p className="text-[15px] font-semibold">{m.visitors.nav}</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">{m.side.inviteText}</p>
                  <Link href="/connect/visitors" className="mt-3 inline-flex w-full items-center justify-center rounded-full bg-[#d7ebe6] px-4 py-2 text-sm font-semibold text-accent-hover hover:bg-[#c9e4dd]">{m.visitors.invite}</Link>
                </div>
                <Link href="/connect/more" className="flex items-center gap-3 px-2 text-[15px] font-medium text-ink/55 hover:text-ink">{m.nav.more}</Link>
              </>
            ) : undefined} />
          </div>
        </aside>
      )}
      <div className="relative min-w-0 flex-1">
        <header className="relative z-20 pt-[env(safe-area-inset-top)] lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:pt-0">
          <div className="mx-auto flex h-16 max-w-xl items-center px-5 lg:h-[3.6rem] lg:max-w-none lg:px-10 xl:px-14">
            <span className="flex items-center gap-2 lg:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/cbc-mark.svg" alt={BRAND} width={46} height={28} className="h-7 w-auto" />
              <span className="text-xs uppercase tracking-[0.2em] text-clay">Christian Business Connect</span>
            </span>
            <form action={switchLocale} aria-label="Language" className="pointer-events-auto ml-auto flex gap-1 rounded-full bg-[#f6f6f7] p-1 text-xs shadow-[0_0_0_1px_rgba(22,24,29,0.08)]">
              {([["ko", "한국어"], ["en", "English"]] as const).map(([v, label]) => (
                <button key={v} name="locale" value={v} aria-pressed={locale === v} className={`rounded-full px-3 py-1.5 font-medium ${locale === v ? "bg-ink text-white" : "text-ink/70 hover:bg-black/[0.05]"}`}>{label}</button>
              ))}
            </form>
            {active && (
              <span className="pointer-events-auto ml-2 flex items-center gap-2 rounded-full bg-white/80 py-1.5 pl-1.5 pr-1.5 text-sm shadow-[0_8px_20px_-14px_rgba(14,70,58,0.5),0_0_0_1px_rgba(22,24,29,0.05)]">
                <Avatar name={active.name} url={active.photo_url} size={30} />
                <span className="hidden text-ink/70 sm:inline">{active.name}</span>
                {stageName && !(active.role === "mentor" && !hasMission(active)) && <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white">{stageName}</span>}
              </span>
            )}
          </div>
        </header>
        <main className={`relative z-10 px-5 pt-2 lg:px-10 xl:px-14 lg:pt-[3.6rem] ${active ? "pb-32 lg:pb-20" : "pb-12"}`}>
          {r?.demo && active?.role && <DemoHint hints={m.demo.hints[active.role]} />}
          <ContentFrame>{children}</ContentFrame>
          {r?.demo && <DemoGuard message={m.demo.saveToast} />}
        </main>
      </div>
      </div>
      {active && <BottomNav items={items} />}
    </div>
  );
}
