import Link from "next/link";
import { CalendarBlank, Envelope, Flag, HandHeart, Handshake, Lightbulb, MapPin, PlayCircle, Plant, ShareNetwork, Tent, UserCircle, UserPlus, DotsThree } from "@phosphor-icons/react/dist/ssr";
import { Avatar } from "@/components/connect/Avatar";
import { Card } from "@/components/connect/ui";
import { ActivityChart } from "@/components/connect/ActivityChart";
import { fmtDate, fmtDateTime } from "@/lib/format";
import type { MonthRow } from "@/lib/activity";
import type { GrowthData } from "@/components/connect/GrowthIndex";
import type { getMessages } from "@/lib/i18n";

type Msgs = ReturnType<typeof getMessages>["connect"];
export type Metric = "referrals_given" | "one_to_one" | "visitors";
export const METRICS: readonly Metric[] = ["referrals_given", "one_to_one", "visitors"];
type Ev = { id: string; title: string; start_at: string; meeting_url: string | null };

const LEVELS = ["peg", "pole", "canvas", "lantern"] as const;
const FROM = { peg: 0, pole: 40, canvas: 60, lantern: 80 } as const;
const ICON = { peg: MapPin, pole: Flag, canvas: Tent, lantern: Lightbulb } as const;
const fill = (s: string, v: Record<string, string | number>) => Object.entries(v).reduce((a, [k, x]) => a.replace(`{${k}}`, String(x)), s);

/** 기간 안의 날짜들을 누적 건수 계열로 바꿉니다(90일=주 단위, 그 밖=월 단위). */
function cumulative(dates: string[], period: 90 | 365 | 0, locale: "ko" | "en") {
  const now = Date.now();
  const ts = dates.map((d) => new Date(d).getTime()).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  const start = period === 0 ? Math.min(ts[0] ?? now - 90 * 86400000, now - 60 * 86400000) : now - period * 86400000;
  const inWin = ts.filter((x) => x >= start && x <= now);
  const n = period === 90 ? 13 : period === 365 ? 12 : Math.max(3, Math.min(36, Math.round((now - start) / (30.4 * 86400000))));
  const fmt = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", period === 90 ? { month: "numeric", day: "numeric" } : { month: "short" });
  return Array.from({ length: n }, (_, i) => {
    const t = start + ((i + 1) / n) * (now - start);
    return { label: fmt.format(new Date(t)), value: inWin.filter((x) => x <= t).length };
  });
}

/** 부드러운 곡선 추이 그래프. 마지막 점에 값을 말풍선으로 보여 줍니다. */
function Line({ pts, unit, aria, empty, tip }: { pts: { label: string; value: number }[]; unit: string; aria: string; empty: string; tip: (p: { label: string; value: number }) => string }) {
  const w = 640, h = 250, l = 34, r = 14, tp = 30, b = 32;
  const max = Math.max(4, ...pts.map((p) => p.value));
  const step = max <= 8 ? 2 : max <= 20 ? 5 : max <= 60 ? 10 : 20;
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => l + (i / Math.max(1, pts.length - 1)) * (w - l - r);
  const y = (v: number) => tp + (1 - v / top) * (h - tp - b);
  const P = pts.map((p, i) => [x(i), y(p.value)] as const);
  const path = P.map((pt, i) => {
    if (i === 0) return `M${pt[0].toFixed(1)},${pt[1].toFixed(1)}`;
    const p0 = P[i - 2] ?? P[i - 1], p1 = P[i - 1], p2 = pt, p3 = P[i + 1] ?? pt;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    return `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }).join(" ");
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const every = Math.ceil(pts.length / 7);
  const total = pts[pts.length - 1]?.value ?? 0;
  if (total === 0) return <p className="py-10 text-center text-soft">{empty}</p>;
  const last = P[P.length - 1];
  const tipText = tip(pts[pts.length - 1]);
  const tw = Math.max(110, tipText.length * 8 + 28);
  const tx = Math.min(w - tw - 4, Math.max(l, last[0] - tw / 2));
  return (
    <figure role="img" aria-label={`${aria}: ${total}`}>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-60 w-full">
        <defs><linearGradient id="dgrad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity="0.18" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
        {ticks.map((tk) => (
          <g key={tk}>
            <text x={l - 8} y={y(tk) + 4} textAnchor="end" className="fill-[var(--soft)]" style={{ fontSize: 11 }}>{tk}</text>
          </g>
        ))}
        <path d={`${path} L${last[0].toFixed(1)},${y(0)} L${P[0][0].toFixed(1)},${y(0)} Z`} fill="url(#dgrad)" />
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
        <line x1={last[0]} x2={last[0]} y1={last[1]} y2={y(0)} stroke="rgba(22,24,29,0.18)" strokeDasharray="3 4" />
        <circle cx={last[0]} cy={last[1]} r="5" fill="#fff" stroke="var(--accent)" strokeWidth="2.5" />
        <g transform={`translate(${tx.toFixed(1)},${Math.max(2, last[1] - 44).toFixed(1)})`}>
          <rect width={tw} height="30" rx="10" fill="#14181f" />
          <text x={tw / 2} y="20" textAnchor="middle" fill="#fff" style={{ fontSize: 12.5, fontWeight: 600 }}>{tipText}</text>
        </g>
        {pts.map((p, i) => i % every === 0 || i === pts.length - 1 ? <text key={`l${i}`} x={x(i)} y={h - 8} textAnchor="middle" className="fill-[var(--soft)]" style={{ fontSize: 11 }}>{p.label}</text> : null)}
      </svg>
    </figure>
  );
}

const TASK_ICON = { attendance: CalendarBlank, referrals: ShareNetwork, one_to_one: Handshake, visitors: UserPlus, learning: PlayCircle, gratitude: Envelope, service: HandHeart } as const;
const TASK_HREF = { attendance: "/connect/events", referrals: "/connect/referrals", one_to_one: "/connect/one-to-one", visitors: "/connect/visitors", learning: "/connect/academy", gratitude: "/connect/referrals", service: "/connect/tent" } as const;
type Feed = { id: string; kind: "notice" | "recap"; title: string; body: string; created_at: string; author: string | null };

export function MemberDashboard({ g, act, rows, period, metric, dates, tent, termEnd, events, profile, t, m, locale, name, photo, industry, feed }: {
  g: GrowthData | null; act: Record<string, number> | null; rows: MonthRow[]; period: 90 | 365 | 0; metric: Metric; dates: string[];
  tent: string | null; termEnd: string | null; events: Ev[]; profile: [string, boolean][];
  t: Msgs["board"]; m: Msgs; locale: "ko" | "en"; name: string; photo: string | null; industry: string | null; feed: Feed[];
}) {
  const v = t.v2;
  const ix = m.growth.index;
  const idx = g ? LEVELS.indexOf(g.level) : 0;
  const Icon = g ? ICON[g.level] ?? MapPin : MapPin;
  const pts = cumulative(dates, period, locale);
  const q = (p: number, mt: string) => `/connect?p=${p}&m=${mt}`;
  const missing = profile.filter(([, ok]) => !ok).map(([k]) => k);
  const pct = profile.length ? Math.round(((profile.length - missing.length) / profile.length) * 100) : 100;
  const daysLeft = termEnd ? Math.ceil((new Date(termEnd).getTime() - Date.now()) / 86400000) : null;
  const today = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", { year: "numeric", month: locale === "en" ? "short" : "long", day: "numeric" }).format(new Date());
  const delta = g?.week?.delta ?? null;
  const stats = [
    { icon: Plant, label: v.score, value: g ? Math.round(g.total) : 0, sub: delta === null ? v.firstWeek : fill(v.vsWeek, { n: (delta > 0 ? "+" : "") + delta }), tone: delta === null ? "soft" : delta >= 0 ? "up" : "down" },
    { icon: ShareNetwork, label: v.refGiven, value: act?.referrals_given ?? 0, sub: fill(v.refRecv, { n: act?.referrals_received ?? 0 }), tone: "soft" },
    { icon: Handshake, label: v.oneToOne, value: act?.one_to_one ?? 0, sub: fill(v.visitors, { n: act?.visitors ?? 0 }), tone: "soft" },
  ] as const;
  const gaps = g ? [...g.items].filter((i) => i.points < i.max - 0.5).sort((a, b) => (b.max - b.points) - (a.max - a.points)).slice(0, 4) : [];
  const need = (i: { target: number; actual: number }) => Math.max(1, Math.ceil(i.target - i.actual - 1e-9));
  const todoText = (i: { key: string; target: number; actual: number }) => fill(ix.todo[i.key as keyof typeof ix.todo] ?? i.key, { n: need(i) });
  const pill = "inline-flex items-center gap-1.5 rounded-full bg-[#f6f6f7] px-3 py-1.5 text-sm";
  const chip = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm font-medium ${on ? "bg-ink text-white" : "bg-[#f6f6f7] text-ink/70 hover:bg-[#ececee]"}`;
  const hair = "border-t border-black/[0.07]";
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-9">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="display text-[1.9rem] font-bold leading-tight md:text-[2.3rem]">{name}{m.greeting}</h1>
            <p className="mt-2 text-soft">{v.hello}</p>
          </div>
          <span className="flex items-center gap-3 text-sm"><span>{today}</span><span className="grid h-11 w-11 place-items-center rounded-full bg-[#f6f6f7]"><CalendarBlank size={20} aria-hidden /></span></span>
        </header>

        <ul className={`grid gap-6 py-6 sm:grid-cols-3 sm:divide-x sm:divide-black/[0.07] ${hair} border-b border-black/[0.07]`}>
          {stats.map(({ icon: I, label, value, sub, tone }, n) => (
            <li key={label} className={`flex items-center gap-4 ${n > 0 ? "sm:pl-6" : ""}`}>
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#f6f6f7]"><I size={24} aria-hidden /></span>
              <span><span className="block text-[15px] font-medium">{label}</span>
                <span className="mt-0.5 flex flex-wrap items-baseline gap-2"><b className="text-[1.7rem] font-semibold leading-none tabular-nums">{value}</b>
                  <span className={`text-[13px] font-medium ${tone === "up" ? "text-[#2a9d6f]" : tone === "down" ? "text-[#d6453d]" : "text-soft"}`}>{tone === "up" ? "▲ " : tone === "down" ? "▼ " : ""}{sub}</span></span></span>
            </li>
          ))}
        </ul>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[1.35rem] font-bold">{t.chart.title} · {t.chart.metrics[metric]}</h2>
            <span className="flex flex-wrap items-center gap-2">
              {([90, 365, 0] as const).map((d) => <Link key={d} href={q(d, metric)} className={chip(period === d)}>{v.periods[d]}</Link>)}
            </span>
          </div>
          <nav aria-label={t.chart.title} className="mb-4 flex flex-wrap gap-2">
            {METRICS.map((k) => <Link key={k} href={q(period, k)} aria-current={metric === k ? "true" : undefined} className={chip(metric === k)}>{t.chart.metrics[k]}</Link>)}
          </nav>
          <Line pts={pts} unit={t.chart.count} aria={t.chart.metrics[metric]} empty={t.chart.empty} tip={(p) => fill(v.peak, { d: p.label, n: p.value, u: t.chart.count })} />
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <h2 className="text-[1.35rem] font-bold">{v.tasks}</h2>
            {g && <span className="border-l border-black/10 pl-5 text-sm">{fill(v.done, { n: Math.round(g.total) })}</span>}
            <Link href="/connect/growth" className="ml-auto text-sm font-medium text-accent underline">{t.detail}</Link>
          </div>
          {gaps.length === 0 ? <p className="rounded-2xl bg-[#f6f6f7] px-5 py-6 text-soft">{g ? v.allDone : t.empty}</p> : (
            <ul>
              {gaps.map((i) => {
                const TI = TASK_ICON[i.key as keyof typeof TASK_ICON] ?? DotsThree;
                const doing = i.actual / (i.target || 1) >= 0.5;
                return (
                  <li key={i.key} className="border-b border-black/[0.06] last:border-0">
                    <Link href={TASK_HREF[i.key as keyof typeof TASK_HREF] ?? "/connect"} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-4 hover:opacity-80 sm:grid-cols-[auto_minmax(0,1fr)_8rem_5rem_1.5rem]">
                      <span className="grid h-12 w-12 place-items-center rounded-full bg-[#eef1f6] text-ink"><TI size={22} aria-hidden /></span>
                      <span className="min-w-0 text-[15px] font-medium">{todoText(i)}</span>
                      <span className="hidden items-center gap-2 text-sm sm:flex"><span className={`h-2 w-2 rounded-full ${doing ? "bg-[#f0a43a]" : "bg-[#4d8fe6]"}`} />{doing ? v.doing : v.todo}</span>
                      <span className="text-sm font-semibold tabular-nums text-accent">{fill(v.pts, { n: Math.max(1, Math.round(i.max - i.points)) })}</span>
                      <span className="hidden text-ink/40 sm:block"><DotsThree size={20} weight="bold" aria-hidden /></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

      <div className="space-y-5 pt-2">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={ix.trend}>
          {g && g.history.length > 1 ? (
            <figure role="img" aria-label={`${ix.trend}: ${Math.round(g.history[0].total)} → ${Math.round(g.history[g.history.length - 1].total)}`}>
              <svg viewBox="0 0 520 130" className="h-36 w-full">
                {[0, 40, 60, 80].map((gl) => { const yy = 122 - (gl / 100) * 114; return <line key={gl} x1="8" x2="512" y1={yy} y2={yy} stroke="rgba(22,24,29,0.07)" strokeDasharray={gl ? "3 5" : undefined} />; })}
                {(() => {
                  const n = Math.max(1, g.history.length - 1);
                  const xy = g.history.map((p, i) => [8 + (i / n) * 504, 122 - (p.total / 100) * 114] as const);
                  const ln = xy.map(([a, b2]) => `${a.toFixed(1)},${b2.toFixed(1)}`).join(" ");
                  return <><polygon points={`8,122 ${ln} 512,122`} fill="var(--accent)" opacity="0.10" /><polyline points={ln} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" /><circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="5" fill="var(--accent)" /></>;
                })()}
              </svg>
              <figcaption className="mt-1 flex justify-between text-[11px] text-soft"><span>{fill(ix.weeksAgo, { n: g.history.length - 1 })}</span><span>{ix.now}</span></figcaption>
            </figure>
          ) : <p className="text-soft">{t.empty}</p>}
        </Card>
        <Card title={t.monthly}>
          {rows.length > 0 ? <ActivityChart rows={rows} locale={locale} unit={m.dash.chartUnit} aria={m.dash.chartAria} /> : <p className="text-soft">{t.empty}</p>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {g && (
          <Card title={t.breakdown}>
            <ul className="space-y-3.5">
              {g.items.map((it) => {
                const p = Math.round(Math.min(1, it.points / (it.max || 1)) * 100);
                const key = it.key as keyof typeof ix.items;
                return (
                  <li key={it.key}>
                    <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{ix.items[key] ?? it.key}</span><b className="tabular-nums">{Math.round(it.points)}<span className="font-normal text-soft"> / {it.max}</span></b></div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.07]"><div className="h-full rounded-full bg-accent" style={{ width: `${p}%` }} /></div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 text-xs text-soft">{ix.note}</p>
          </Card>
        )}
        <Card title={t.profile.title}>
          <p className="text-sm text-soft">{t.profile.sub}</p>
          <div className="mt-4 flex items-center gap-5">
            <div className="grid h-24 w-24 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--accent) ${pct * 3.6}deg, rgba(22,24,29,0.08) 0)` }}>
              <span className="grid h-[4.9rem] w-[4.9rem] place-items-center rounded-full bg-white text-xl font-light tabular-nums">{pct}%</span>
            </div>
            {missing.length ? (
              <ul className="flex flex-wrap gap-2">{missing.slice(0, 6).map((k) => <li key={k} className="rounded-full bg-tint px-3 py-1 text-sm text-accent">{t.profile.items[k as keyof typeof t.profile.items]}</li>)}</ul>
            ) : <p className="text-sm text-accent">{t.profile.done}</p>}
          </div>
          <Link href="/connect/profile" className="mt-5 inline-block text-sm font-medium text-clay underline">{t.profile.update}</Link>
        </Card>
      </div>

      <Card title={t.events.title}>
        {events.length === 0 ? <p className="text-soft">{t.events.none}</p> : (
          <ul className="grid gap-4 sm:grid-cols-3">
            {events.map((e) => (
              <li key={e.id} className="rounded-2xl bg-tint p-4">
                <p className="text-xs text-soft">{fmtDateTime(e.start_at, locale)}</p>
                <p className="mt-1 font-display font-semibold">{e.title}</p>
                <Link href="/connect/events" className="mt-3 inline-block rounded-full bg-white px-4 py-1.5 text-sm font-medium text-accent ring-1 ring-black/10">{t.events.details}</Link>
              </li>
            ))}
          </ul>
        )}
        <Link href="/connect/events" className="mt-4 inline-block text-sm font-medium text-clay underline">{t.events.seeMore}</Link>
      </Card>
      </div>
      </div>

      <aside className="min-w-0 space-y-7 xl:border-l xl:border-black/[0.06] xl:pl-8">
        <div className="rounded-[1.75rem] bg-[#f6f6f7] px-6 pb-7 pt-8 text-center">
          <span className="relative mx-auto block w-fit"><Avatar name={name} url={photo} size={104} /><span className="absolute bottom-1 right-1 h-4 w-4 rounded-full bg-[#2a9d6f] ring-4 ring-[#f6f6f7]" /></span>
          <p className="mt-4 text-xl font-semibold">{name}</p>
          <p className="mt-0.5 text-sm text-soft">{industry ?? ""}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {tent && <Link href="/connect/tent" className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px]"><span className="text-soft">{t.head.tent}</span><b>{tent}</b></Link>}
            {g && <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px]"><Icon size={15} aria-hidden /><b>{ix.levels[g.level]}</b></span>}
          </div>
          {termEnd && <p className="mt-3 text-xs text-soft">{t.head.renewal} {fmtDate(termEnd, locale)}{daysLeft !== null && daysLeft >= 0 && daysLeft <= 60 ? ` · D-${daysLeft}` : ""}</p>}
          <div className="mt-5 flex justify-center gap-4">
            {([["/connect/profile", v.profile, UserCircle], ["/connect/one-to-one", v.oneToOneBtn, Handshake], ["/connect/referrals", v.referBtn, ShareNetwork]] as const).map(([h, label, I]) => (
              <Link key={h} href={h} aria-label={label} title={label} className="grid h-12 w-12 place-items-center rounded-full bg-white shadow-[0_1px_0_rgba(0,0,0,0.04)] hover:bg-tint"><I size={22} aria-hidden /></Link>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-5 flex items-center gap-4 text-center text-[15px] font-medium before:h-px before:flex-1 before:bg-black/10 after:h-px after:flex-1 after:bg-black/10">{v.feed}</p>
          {feed.length === 0 ? <p className="text-center text-sm text-soft">{v.feedEmpty}</p> : (
            <ul className="space-y-6">
              {feed.map((f) => (
                <li key={f.id}>
                  <div className="flex items-start gap-3">
                    <Avatar name={f.author ?? "?"} size={42} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline justify-between gap-2"><b className="truncate text-[15px]">{f.author ?? ""}</b><span className="shrink-0 text-xs text-soft">{fmtDate(f.created_at, locale)}</span></p>
                      <p className="text-sm text-soft">{v.posted[f.kind]} · <Link href="/connect/tent" className="text-[#3b82c4]">{f.title}</Link></p>
                    </div>
                  </div>
                  <p className="mt-2.5 line-clamp-3 rounded-2xl bg-[#e4f1ee] px-4 py-3 text-[14.5px] leading-relaxed">{f.body}</p>
                </li>
              ))}
            </ul>
          )}
          <Link href="/connect/tent" className="mt-5 block rounded-2xl bg-[#f6f6f7] px-4 py-3 text-center text-sm font-medium text-ink/70 hover:bg-[#ececee]">{v.feedAll}</Link>
        </div>
      </aside>
    </div>
  );
}
