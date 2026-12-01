import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { ArrowUpRight, CalendarBlank, UserCircle } from "@phosphor-icons/react/dist/ssr";
import { Avatar } from "@/components/connect/Avatar";
import { NavIcon } from "@/components/connect/icons";

type Ic = ComponentType<{ size?: number; weight?: "light" | "regular" | "bold"; "aria-hidden"?: boolean }>;
export type RoleStat = { icon: Ic; label: string; value: string };

/** 선교사·후원자·선교 권한 사업가의 홈: 사업가 대시보드와 같은 틀(인사말, 지표 3개, 오늘 할 일, 오른쪽 프로필) */
export function RoleHome({ name, photo, sub, hello, greeting, locale, stats, today, todayTitle, shortcuts, shortcutsTitle, badge, profileLabel, aside, children }: {
  name: string; photo: string | null; sub: string | null; hello: string; greeting: string; locale: "ko" | "en";
  stats: RoleStat[]; today: { text: string; cta?: string; href?: string }; todayTitle: string;
  shortcuts: { href: string; label: string }[]; shortcutsTitle: string; badge: string | null; profileLabel: string;
  aside?: ReactNode; children?: ReactNode;
}) {
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", { year: "numeric", month: locale === "en" ? "short" : "long", day: "numeric" }).format(new Date());
  const hair = "border-y border-black/[0.07]";
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-9">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="display text-[1.9rem] font-bold leading-tight md:text-[2.3rem]">{name}{greeting}</h1>
            <p className="mt-2 text-soft">{hello}</p>
          </div>
          <span className="flex items-center gap-3 text-sm"><span>{date}</span><span className="grid h-11 w-11 place-items-center rounded-full bg-[#f6f6f7]"><CalendarBlank size={20} aria-hidden /></span></span>
        </header>

        {stats.length > 0 && (
          <ul className={`grid gap-6 py-6 sm:grid-cols-3 sm:divide-x sm:divide-black/[0.07] ${hair}`}>
            {stats.map(({ icon: I, label, value }, n) => (
              <li key={label} className={`flex items-center gap-4 ${n > 0 ? "sm:pl-6" : ""}`}>
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#f6f6f7]"><I size={24} aria-hidden /></span>
                <span className="min-w-0"><span className="block text-[15px] font-medium">{label}</span>
                  <b className="mt-0.5 block break-words text-[1.5rem] font-semibold leading-tight tabular-nums">{value}</b></span>
              </li>
            ))}
          </ul>
        )}

        <section>
          <h2 className="mb-3 text-[1.35rem] font-bold">{todayTitle}</h2>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0b3d35] px-6 py-5 text-white">
            <p className="max-w-xl text-[1.1rem] leading-snug">{today.text}</p>
            {today.href && today.cta && (
              <Link href={today.href} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#0b3d35]">{today.cta}<ArrowUpRight size={16} aria-hidden /></Link>
            )}
          </div>
          {shortcuts.length > 0 && (
            <ul className="mt-2">
              <li className="sr-only">{shortcutsTitle}</li>
              {shortcuts.map((x) => (
                <li key={x.href} className="border-b border-black/[0.06] last:border-0">
                  <Link href={x.href} className="flex items-center gap-4 py-3.5 hover:opacity-80">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-[#eef1f6]"><NavIcon href={x.href} size={20} /></span>
                    <span className="flex-1 text-[15px] font-medium">{x.label}</span>
                    <span aria-hidden className="text-ink/40">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {children}
      </div>

      <aside className="min-w-0 space-y-7 xl:border-l xl:border-black/[0.06] xl:pl-8">
        <div className="rounded-[1.75rem] bg-[#f6f6f7] px-6 pb-7 pt-8 text-center">
          <span className="relative mx-auto block w-fit"><Avatar name={name} url={photo} size={104} /><span className="absolute bottom-1 right-1 h-4 w-4 rounded-full bg-[#2a9d6f] ring-4 ring-[#f6f6f7]" /></span>
          <p className="mt-4 text-xl font-semibold">{name}</p>
          {sub && <p className="mt-0.5 text-sm text-soft">{sub}</p>}
          {badge && <p className="mt-4"><span className="inline-flex rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold">{badge}</span></p>}
          <div className="mt-5 flex justify-center gap-4">
            <Link href="/connect/profile" aria-label={profileLabel} title={profileLabel} className="grid h-12 w-12 place-items-center rounded-full bg-white hover:bg-tint"><UserCircle size={22} aria-hidden /></Link>
            {shortcuts.slice(0, 2).map((x) => (
              <Link key={x.href} href={x.href} aria-label={x.label} title={x.label} className="grid h-12 w-12 place-items-center rounded-full bg-white hover:bg-tint"><NavIcon href={x.href} size={22} /></Link>
            ))}
          </div>
        </div>
        {aside}
      </aside>
    </div>
  );
}
