import { demoTitleFilter } from "@/lib/demo";
import Link from "next/link";
import { requireMe, hasMission } from "@/lib/me";
import { fill, getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { currentMonthKst, fmtDate, fmtDateTime, fmtMonth } from "@/lib/format";
import { mentorStages, partnerStages } from "@/lib/stages";
import { Card, PageTitle, StageBar } from "@/components/connect/ui";
import { ArrowUpRight, ChartLineUp, ChatsCircle, Envelope, HandCoins, Notebook, UsersThree } from "@phosphor-icons/react/dist/ssr";
import { RoleHome, type RoleStat } from "@/components/connect/RoleHome";
import { DemoPersona } from "@/components/connect/DemoPersona";
import { ActivityChart } from "@/components/connect/ActivityChart";
import { MemberDashboard, METRICS, type Metric } from "@/components/connect/MemberDashboard";
import type { GrowthData } from "@/components/connect/GrowthIndex";
import { catsFor, monthlyActivity } from "@/lib/activity";
import { fmtMoney } from "@/lib/format";
import type { FeedRow, FundRow } from "@/lib/sponsor";

type Ev = { id: string; title: string; start_at: string; meeting_url: string | null };

export default async function ConnectHome({ searchParams }: { searchParams: Promise<{ p?: string; m?: string }> }) {
  const locale = await getPortalLocale();
  const { me, supabase, demo } = await requireMe();
  const m = getMessages(locale).connect;
  // CBC 사업가(선교 권한 없음)에게는 선교사·멘토링·후원 내용을 보이지 않습니다.
  // 사업가는 선교 승인 여부와 관계없이 CBC 대시보드를 봅니다. 선교 승인을 받으면 그 아래에 선교 카드가 더해집니다.
  const cbc = me.role === "mentor";
  const cbcOnly = cbc && !hasMission(me);
  const { p: periodRaw, m: metricRaw } = await searchParams;
  const metric: Metric = (METRICS as readonly string[]).includes(metricRaw ?? "") ? (metricRaw as Metric) : "referrals_given";
  const period = periodRaw === "365" ? 365 : periodRaw === "0" ? 0 : 90;
  const { data: actData } = me.role === "mentor" ? await supabase.rpc("my_activity", { p_days: period }) : { data: null };
  const act = (actData ?? null) as Record<string, number> | null;
  const { data: f90 } = me.role === "mentor" ? await supabase.rpc("my_first90") : { data: null };
  const { data: gData } = cbc ? await supabase.rpc("my_growth") : { data: null };
  // 대시보드(사업가): 누적 그래프용 날짜, 소속 텐트·갱신일
  let metricDates: string[] = [];
  type DashHead = { chapter: string | null; term_end: string | null };
  let dashHead: DashHead | null = null as DashHead | null;
  if (cbc) {
    const [md, hd] = await Promise.all([
      metric === "referrals_given"
        ? supabase.from("referrals").select("created_at").eq("giver_id", me.id).limit(2000)
        : metric === "one_to_one"
          ? supabase.from("one_to_ones").select("held_at").eq("status", "confirmed").or(`member_a.eq.${me.id},member_b.eq.${me.id}`).limit(2000)
          : supabase.from("visitors").select("attended_at").eq("invited_by", me.id).eq("kind", "guest").in("status", ["attended", "joined"]).limit(2000),
      supabase.from("members").select("chapter,term_end").eq("id", me.id).maybeSingle(),
    ]);
    metricDates = ((md.data ?? []) as Record<string, string | null>[]).map((r) => (r.created_at ?? r.held_at ?? r.attended_at) as string).filter(Boolean);
    dashHead = (hd.data ?? null) as DashHead | null;
  }
  let feed: { id: string; kind: "notice" | "recap"; title: string; body: string; created_at: string; author: string | null }[] = [];
  if (cbc) {
    const { data: tl } = await supabase.rpc("my_tents");
    const first = ((tl ?? []) as { id: string }[])[0];
    if (first) {
      const { data: ov } = await supabase.rpc("tent_overview", { p_chapter: first.id });
      feed = (((ov as { posts?: typeof feed } | null)?.posts) ?? []).slice(0, 3);
    }
  }
  const first90 = (f90 ?? null) as { day: number; days_left: number; buddy_id: string | null; buddy_name: string | null; steps: { key: string; done: boolean; actual: number; target: number }[] } | null;

  const { data: ev } = await supabase
    .from("events")
    .select("id,title,start_at,meeting_url")
    .filter(...demoTitleFilter(me.email))
    .gte("start_at", new Date(Date.now() - 2 * 3600_000).toISOString())
    .order("start_at")
    .limit(3);
  const upcoming = (ev ?? []) as Ev[];
  const next = upcoming[0] ?? null;

  const d = m.dash;
  const nextCard = (
    <Card title={d.upcoming}>
      {upcoming.length ? (
        <ul className="divide-y divide-black/[0.06]">
          {upcoming.map((e, i) => (
            <li key={e.id} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
              <span>
                <span className="block font-display text-base font-semibold">{e.title}</span>
                <span className="text-sm text-soft">{fmtDateTime(e.start_at, locale)}</span>
              </span>
              {i === 0 && e.meeting_url && (
                <a href={e.meeting_url} target="_blank" rel="noopener noreferrer"
                  className="cbtn cbtn-sm shrink-0">
                  {m.join}
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-soft">{m.noEvent}</p>
      )}
      <Link href="/connect/events" className="mt-4 inline-block text-sm font-medium text-clay underline">{d.seeAll}</Link>
    </Card>
  );

  const eventSoon = !!next && new Date(next.start_at).getTime() - Date.now() < 24 * 3600_000;
  type Today = { text: string; cta?: string; href?: string };
  const t = m.today;
  let today: Today = { text: t.rest };
  let body: React.ReactNode;
  let sponsorStats: [string, string][] = [];

  if (me.role === "partner") {
    const [{ data: ms }, { data: rep }] = await Promise.all([
      supabase.from("matchings").select("id,mentor_id,contribution_type").eq("status", "active"),
      supabase.from("self_reports").select("id").eq("partner_id", me.id).eq("month", currentMonthKst()).maybeSingle(),
    ]);
    today = !rep
      ? { text: t.report, cta: t.reportCta, href: "/connect/report" }
      : eventSoon
        ? { text: t.event, cta: t.eventCta, href: "/connect/events" }
        : { text: t.thanks, cta: t.thanksCta, href: "/connect/thanks" };
    const ids = (ms ?? []).map((x) => x.mentor_id);
    const { data: mentors } = ids.length ? await supabase.from("members").select("id,name").in("id", ids) : { data: [] };
    const nameOf = new Map((mentors ?? []).map((x) => [x.id, x.name]));
    body = (
      <>
        <Card title={m.stageTitle}>
          <StageBar stages={partnerStages} current={me.stage} names={m.stageNames} desc={m.stageDesc} />
        </Card>
        <Card title={m.myMentor}>
          {(ms ?? []).length ? (
            <ul className="space-y-2">
              {ms!.map((x) => (
                <li key={x.id}>
                  <span className="font-display text-lg font-semibold">{nameOf.get(x.mentor_id) ?? "-"}</span>
                  <span className="ml-2 text-sm text-soft">{m.contribution[x.contribution_type as keyof typeof m.contribution]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-soft">{m.noMentor}</p>
          )}
        </Card>
      </>
    );
  } else if (cbcOnly) {
    today = eventSoon ? { text: t.event, cta: t.eventCta, href: "/connect/events" } : { text: t.thanksCbc, cta: t.thanksCbcCta, href: "/connect/referrals" };
    body = <>{nextCard}</>;
  } else if (me.role === "mentor") {
    const [{ data: ms }, { data: openReqs }, { count: unread }] = await Promise.all([
      supabase.from("matchings").select("id,partner_id,contribution_type").eq("status", "active"),
      supabase.rpc("open_matching_requests"),
      supabase.from("thanks_letters").select("id", { count: "exact", head: true }).eq("recipient_id", me.id).is("read_at", null),
    ]);
    const reqCount = (openReqs as unknown[] | null)?.length ?? 0;
    const partnerIds = (ms ?? []).map((x) => x.partner_id);
    const matchingIds = (ms ?? []).map((x) => x.id);
    const [{ data: people }, { data: profs }, { data: reps }, { data: logs }] = partnerIds.length
      ? await Promise.all([
          supabase.from("members").select("id,name").in("id", partnerIds),
          supabase.from("partner_profiles").select("member_id,stage,mission_field").in("member_id", partnerIds),
          supabase.from("self_reports").select("partner_id,month").in("partner_id", partnerIds).order("month", { ascending: false }),
          supabase.from("mentoring_logs").select("matching_id,held_at").in("matching_id", matchingIds).order("held_at", { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
    const name = new Map((people ?? []).map((x) => [x.id, x.name]));
    const prof = new Map((profs ?? []).map((x) => [x.member_id, x]));
    const lastRep = new Map<string, string>();
    (reps ?? []).forEach((r) => { if (!lastRep.has(r.partner_id)) lastRep.set(r.partner_id, r.month); });
    const lastLog = new Map<string, string>();
    (logs ?? []).forEach((l) => { if (!lastLog.has(l.matching_id)) lastLog.set(l.matching_id, l.held_at); });

    const monthAgo = Date.now() - 30 * 24 * 3600_000;
    const staleMentoring = (ms ?? []).some((x) => { const l = lastLog.get(x.id); return !l || new Date(l).getTime() < monthAgo; });
    today = reqCount > 0
      ? { text: t.requests, cta: t.requestsCta, href: "/connect/matching" }
      : (unread ?? 0) > 0
        ? { text: t.unread, cta: t.unreadCta, href: "/connect/thanks" }
        : staleMentoring
          ? { text: t.mentoring, cta: t.mentoringCta, href: "/connect/mentoring" }
          : eventSoon
            ? { text: t.event, cta: t.eventCta, href: "/connect/events" }
            : { text: t.rest };
    body = (
      <>
        {(reqCount > 0 || (unread ?? 0) > 0) && (
          <Card>
            <ul className="space-y-2">
              {reqCount > 0 && <li><Link href="/connect/matching" className="font-medium text-clay underline">{fill(m.pending.requestsLine, reqCount)}</Link></li>}
              {(unread ?? 0) > 0 && <li><Link href="/connect/thanks" className="font-medium text-clay underline">{fill(m.pending.unreadLine, unread ?? 0)}</Link></li>}
            </ul>
          </Card>
        )}
        <Card title={m.stageTitle}>
          <StageBar stages={mentorStages} current={me.stage} names={m.stageNames} desc={m.stageDesc} />
        </Card>
        <Card title={m.myMentees}>
          {(ms ?? []).length ? (
            <ul className="divide-y divide-black/[0.06]">
              {ms!.map((x) => {
                const p = prof.get(x.partner_id);
                const st = p?.stage as keyof typeof m.stageNames | undefined;
                return (
                  <li key={x.id} className="py-4 first:pt-0 last:pb-0">
                    <p className="font-display text-lg font-semibold">
                      {name.get(x.partner_id) ?? "-"}
                      {st && <span className="ml-2 text-xs font-normal text-clay">{m.stageNames[st]}</span>}
                    </p>
                    <p className="text-sm text-soft">
                      {p?.mission_field ? `${p.mission_field} · ` : ""}
                      {m.contribution[x.contribution_type as keyof typeof m.contribution]}
                    </p>
                    <p className="mt-1 text-sm text-soft">
                      {m.lastMentoring}: {lastLog.get(x.id) ? fmtDate(lastLog.get(x.id)!, locale) : m.noMentoringYet}
                      {" · "}
                      {m.latestReport}: {lastRep.get(x.partner_id) ? fmtMonth(lastRep.get(x.partner_id)!, locale) : m.noReportYet}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-soft">{m.noMentees}</p>
          )}
        </Card>
      </>
    );
  } else {
    const sp = m.sponsor;
    const [{ data: feedData }, { data: ovData }, { data: fundData }] = await Promise.all([
      supabase.rpc("sponsor_partner_feed"),
      supabase.rpc("sponsor_overview"),
      supabase.rpc("fund_overview"),
    ]);
    const feed = (feedData ?? []) as FeedRow[];
    const ov = ((ovData ?? []) as { total_given: number; given_this_year: number; partners_supported: number }[])[0];
    const fund = ((fundData ?? []) as FundRow[])[0];
    const thisMonthKey = currentMonthKst().slice(0, 7);
    const fresh = feed.filter((r) => r.report_month?.slice(0, 7) === thisMonthKey).length;
    today = fresh > 0
      ? { text: fill(sp.home.newsLine, fresh), cta: sp.home.newsCta, href: "/connect/news" }
      : eventSoon
        ? { text: t.event, cta: t.eventCta, href: "/connect/events" }
        : feed.length === 0 && Number(ov?.total_given ?? 0) === 0
          ? { text: sp.home.giveHint }
          : { text: t.rest };
    const lent = Number(fund?.total_lent ?? 0);
    const repaid = Number(fund?.total_repaid ?? 0);
    body = (
      <>
        <Card title={sp.home.latest}>
          {feed.length === 0 ? (
            <p className="text-soft">{sp.news.empty}</p>
          ) : (
            <ul className="divide-y divide-black/[0.06]">
              {feed.slice(0, 3).map((r) => (
                <li key={r.partner_name} className="py-4 first:pt-0 last:pb-0">
                  <p className="font-display text-lg font-semibold">
                    {r.partner_name}
                    {r.stage && <span className="ml-2 text-xs font-normal text-clay">{m.stageNames[r.stage as keyof typeof m.stageNames] ?? r.stage}</span>}
                  </p>
                  <p className="text-sm text-soft">{r.mission_field ?? ""}</p>
                  {r.prayer_topics && <p className="mt-1 text-sm leading-relaxed">&ldquo;{r.prayer_topics}&rdquo;</p>}
                </li>
              ))}
            </ul>
          )}
          <Link href="/connect/news" className="mt-4 inline-block text-sm font-medium text-clay underline">{d.seeAll}</Link>
        </Card>
        {lent > 0 && (
          <Card title={sp.home.fundTitle}>
            <p className="leading-relaxed">{sp.home.fundLine.replace("{a}", fmtMoney(repaid, locale)).replace("{b}", fmtMoney(Number(fund?.reflowed ?? 0), locale))}</p>
            <div className="mt-4 h-1.5 rounded-full bg-black/10"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.round((repaid / lent) * 100))}%` }} /></div>
            <Link href="/connect/fund" className="mt-4 inline-block text-sm font-medium text-clay underline">{d.seeAll}</Link>
          </Card>
        )}
      </>
    );
    sponsorStats = [
      [sp.giving.thisYear, fmtMoney(Number(ov?.given_this_year ?? 0), locale)],
      [sp.giving.total, fmtMoney(Number(ov?.total_given ?? 0), locale)],
      [sp.giving.partners, String(ov?.partners_supported ?? 0)],
    ];
  }

  // 이번 달 숫자와 최근 6개월 그래프 (사업가·선교사)
  const showActivity = me.role === "mentor" || me.role === "partner";
  const allCats = catsFor("mentor");
  const rows = showActivity ? await monthlyActivity(supabase, me, 6) : [];
  const thisMonth = rows[rows.length - 1];
  const cats = cbc ? (["attendance", "referrals"] as typeof allCats) : catsFor(me.role);
  const g = m.growth;
  const statHref: Record<string, string> = {
    attendance: "/connect/events", mentoring: "/connect/mentoring", reports: "/connect/report", referrals: "/connect/referrals", letters: "/connect/thanks",
  };

  // 프로필에서 아직 비어 있는 항목
  const p = (me.profile ?? {}) as Record<string, unknown>;
  const wanted: Record<string, string[]> = {
    mentor: cbcOnly ? ["business_name", "industry"] : ["business_name", "industry", "contribution_types"],
    partner: ["mission_field", "sending_org", "business_idea"],
    sponsor: ["sponsor_type", "church_name"],
  };
  const empty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
  const missing: string[] = [];
  if (!me.phone) missing.push("phone");
  if (!me.country) missing.push("country");
  (me.role ? wanted[me.role] : []).forEach((k) => { if (empty(p[k])) missing.push(k); });

  const shortcuts: { href: string; label: string }[] =
    me.role === "partner"
      ? [{ href: "/connect/report", label: d.sc.report }, { href: "/connect/mentoring", label: d.sc.mentoring }, { href: "/connect/growth", label: d.sc.growth }]
      : cbc
        ? [{ href: "/connect/referrals", label: d.sc.referral }, { href: "/connect/one-to-one", label: m.oneToOne.nav }, { href: "/connect/growth", label: d.sc.growth }]
      : me.role === "mentor"
        ? [{ href: "/connect/mentoring", label: d.sc.mentoring }, { href: "/connect/referrals", label: d.sc.referral }, { href: "/connect/growth", label: d.sc.growth }]
        : [{ href: "/connect/giving", label: m.sponsor.navGiving }, { href: "/connect/news", label: m.sponsor.navNews }, { href: "/connect/fund", label: m.sponsor.navFund }];

  if (!cbc) {
    const stat3: RoleStat[] = me.role === "sponsor"
      ? sponsorStats.map(([label, value], i) => ({ icon: ([HandCoins, ChartLineUp, UsersThree] as const)[i % 3], label, value }))
      : cats.slice(0, 3).map((c, i) => ({ icon: ([ChatsCircle, Notebook, Envelope] as const)[i % 3], label: g.labels[c], value: String(thisMonth?.counts[c] ?? 0) }));
    const prof = (me.profile ?? {}) as Record<string, unknown>;
    const sub = me.role === "partner" ? String(prof.mission_field ?? "") || null : me.role === "sponsor" ? String(prof.church_name ?? "") || null : String(prof.business_name ?? prof.industry ?? "") || null;
    const stageLabel = me.stage ? m.stageNames[me.stage as keyof typeof m.stageNames] ?? null : null;
    return (
      <div className="space-y-8">
        <RoleHome name={me.name} photo={me.photo_url ?? null} sub={sub} hello={m.board.v2.hello} greeting={m.greeting} locale={locale} stats={stat3}
          today={today} todayTitle={t.title} shortcuts={shortcuts} shortcutsTitle={d.shortcuts} badge={stageLabel} profileLabel={m.board.v2.profile}
          aside={<>{nextCard}
            {missing.length > 0 && (
            <Card title={d.profileTitle}>
              <p className="text-sm text-soft">{d.profileHint}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {missing.map((k) => (
                  <li key={k} className="rounded-full bg-tint px-3 py-1 text-sm text-accent">{d.profileFields[k as keyof typeof d.profileFields]}</li>
                ))}
              </ul>
              <Link href="/connect/profile" className="mt-4 inline-block text-sm font-medium text-clay underline">{d.profileCta}</Link>
            </Card>
          )}
          </>}>
      {first90 && (
        <Card title={m.first90.title}>
          <p className="text-sm text-soft">{m.first90.sub}</p>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm"><b className="font-medium">{m.first90.day.replace("{n}", String(first90.day))}</b><span className="text-soft">{m.first90.left.replace("{n}", String(first90.days_left))}</span>
            <span className="text-soft">{m.first90.buddy}: {first90.buddy_name ?? m.first90.noBuddy}</span></p>
          <ul className="mt-5 divide-y divide-black/[0.06]">
            {first90.steps.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-4 py-3">
                <span className="flex items-center gap-3 text-sm"><span aria-hidden className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${s.done ? "bg-accent text-white" : "ring-1 ring-inset ring-black/20 text-transparent"}`}>✓</span>
                  <span className={s.done ? "text-soft line-through" : ""}>{m.first90.steps[s.key as keyof typeof m.first90.steps]}</span></span>
                {s.done ? <span className="text-xs text-accent">{m.first90.done}</span> : <Link href={m.first90.go[s.key as keyof typeof m.first90.go]} className="text-xs underline">{m.first90.progress.replace("{a}", String(s.actual)).replace("{b}", String(s.target))}</Link>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {act && !cbc && (
        <Card title={m.activity.title}>
          <p className="mb-4 text-sm text-soft">{m.activity.sub}</p>
          <p className="mb-6 flex gap-2 text-sm">
            {([90, 365, 0] as const).map((d2) => <Link key={d2} href={`/connect?p=${d2}`} className={`rounded-full px-3.5 py-1.5 ring-1 ring-inset ${period === d2 ? "bg-accent text-white ring-accent" : "ring-ink/15"}`}>{m.activity.period[d2]}</Link>)}
          </p>
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
            {([["referrals_given", "/connect/referrals"], ["referrals_received", "/connect/referrals"], ["referrals_won", "/connect/referrals"], ["one_to_one", "/connect/one-to-one"], ["visitors", "/connect/visitors"], ["learning", "/connect/academy"], ["gratitude_sent", "/connect/referrals"], ["gratitude_received", "/connect/referrals"], ["attendance", "/connect/events"]] as const).map(([k, href]) => (
              <li key={k}>
                <p className="text-[13px] text-soft">{m.activity.tiles[k]}</p>
                <p className="mt-1 text-[2rem] font-light leading-none tabular-nums">{act[k] ?? 0}</p>
                <Link href={href} className="mt-2 inline-block text-xs text-accent underline">{m.activity.go[k]}</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {showActivity && thisMonth && !cbc && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card title={d.chartTitle} className="lg:col-span-3">
            <ActivityChart rows={rows} locale={locale} unit={d.chartUnit} aria={d.chartAria} />
            <p className="mt-4 text-xs text-soft">{d.chartNote}</p>
          </Card>
          <div className="grid grid-cols-2 gap-4 lg:col-span-2">
            {cats.map((c) => (
              <Link key={c} href={statHref[c]} className="cbezel c-rise block">
                <div className="cbezel-in flex h-full min-h-32 flex-col justify-between p-5">
                  <p className="text-[13px] text-soft">{g.labels[c]}</p>
                  <p className="serif text-[2.6rem] font-light leading-none tabular-nums">{thisMonth.counts[c]}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
          <div className="space-y-4">{body}</div>
        </RoleHome>
      {demo && <DemoPersona me={me} db={supabase} locale={locale} />}
      {demo && me.role && (
        <Card title={m.demo.tourTitle}>
          <ol className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {(cbc ? m.demo.tourCbc : m.demo.tour[me.role]).map((s, i) => (
              <li key={s.href}>
                <Link href={s.href} className="flex gap-4 border-t border-black/[0.07] py-4 transition-colors duration-500 hover:bg-black/[0.02]">
                  <span className="serif gilt text-xl font-light tabular-nums">{i + 1}</span>
                  <span><b className="block font-display">{s.name}</b><span className="text-sm text-soft">{s.text}</span></span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!cbc && <PageTitle eyebrow="Home">{me.name}{m.greeting}</PageTitle>}
      {cbc && (
        <MemberDashboard g={(gData ?? null) as GrowthData | null} act={act} rows={rows} period={period} metric={metric} dates={metricDates}
          tent={dashHead?.chapter ?? null} termEnd={dashHead?.term_end ?? null} events={upcoming}
          profile={([["photo", !!me.photo_url], ["phone", !!me.phone], ["business_name", !empty((me.profile as Record<string, unknown> | null)?.business_name)], ["industry", !empty((me.profile as Record<string, unknown> | null)?.industry)], ["intro", !empty((me.profile as Record<string, unknown> | null)?.intro)], ["keywords", !empty((me.profile as Record<string, unknown> | null)?.keywords)], ["years", !empty((me.profile as Record<string, unknown> | null)?.years_in_business)], ["website", !empty((me.profile as Record<string, unknown> | null)?.website)], ["church", !empty((me.profile as Record<string, unknown> | null)?.church)], ["faith", !empty((me.profile as Record<string, unknown> | null)?.faith_story)]] as [string, boolean][])}
          t={m.board} m={m} locale={locale} name={me.name} photo={me.photo_url ?? null}
          industry={String((me.profile as Record<string, unknown> | null)?.business_name ?? (me.profile as Record<string, unknown> | null)?.industry ?? "") || null} feed={feed} />
      )}
      {cbc && !cbcOnly && <div className="space-y-4">{body}</div>}
      {demo && <DemoPersona me={me} db={supabase} locale={locale} />}
      {demo && me.role && (
        <Card title={m.demo.tourTitle}>
          <ol className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {(cbc ? m.demo.tourCbc : m.demo.tour[me.role]).map((s, i) => (
              <li key={s.href}>
                <Link href={s.href} className="flex gap-4 border-t border-black/[0.07] py-4 transition-colors duration-500 hover:bg-black/[0.02]">
                  <span className="serif gilt text-xl font-light tabular-nums">{i + 1}</span>
                  <span><b className="block font-display">{s.name}</b><span className="text-sm text-soft">{s.text}</span></span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}
      {!cbc && (
      <Card title={t.title} tone="dark">
        <p className="display max-w-xl text-[1.5rem] leading-snug md:text-[1.9rem]">{today.text}</p>
        {today.href && (
          <Link href={today.href} className="cbtn cbtn-light mt-7">
            {today.cta}
            <span className="cbtn-ico"><ArrowUpRight size={16} weight="light" aria-hidden /></span>
          </Link>
        )}
      </Card>
      )}

      {first90 && (
        <Card title={m.first90.title}>
          <p className="text-sm text-soft">{m.first90.sub}</p>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm"><b className="font-medium">{m.first90.day.replace("{n}", String(first90.day))}</b><span className="text-soft">{m.first90.left.replace("{n}", String(first90.days_left))}</span>
            <span className="text-soft">{m.first90.buddy}: {first90.buddy_name ?? m.first90.noBuddy}</span></p>
          <ul className="mt-5 divide-y divide-black/[0.06]">
            {first90.steps.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-4 py-3">
                <span className="flex items-center gap-3 text-sm"><span aria-hidden className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${s.done ? "bg-accent text-white" : "ring-1 ring-inset ring-black/20 text-transparent"}`}>✓</span>
                  <span className={s.done ? "text-soft line-through" : ""}>{m.first90.steps[s.key as keyof typeof m.first90.steps]}</span></span>
                {s.done ? <span className="text-xs text-accent">{m.first90.done}</span> : <Link href={m.first90.go[s.key as keyof typeof m.first90.go]} className="text-xs underline">{m.first90.progress.replace("{a}", String(s.actual)).replace("{b}", String(s.target))}</Link>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {act && !cbc && (
        <Card title={m.activity.title}>
          <p className="mb-4 text-sm text-soft">{m.activity.sub}</p>
          <p className="mb-6 flex gap-2 text-sm">
            {([90, 365, 0] as const).map((d2) => <Link key={d2} href={`/connect?p=${d2}`} className={`rounded-full px-3.5 py-1.5 ring-1 ring-inset ${period === d2 ? "bg-accent text-white ring-accent" : "ring-ink/15"}`}>{m.activity.period[d2]}</Link>)}
          </p>
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
            {([["referrals_given", "/connect/referrals"], ["referrals_received", "/connect/referrals"], ["referrals_won", "/connect/referrals"], ["one_to_one", "/connect/one-to-one"], ["visitors", "/connect/visitors"], ["learning", "/connect/academy"], ["gratitude_sent", "/connect/referrals"], ["gratitude_received", "/connect/referrals"], ["attendance", "/connect/events"]] as const).map(([k, href]) => (
              <li key={k}>
                <p className="text-[13px] text-soft">{m.activity.tiles[k]}</p>
                <p className="mt-1 text-[2rem] font-light leading-none tabular-nums">{act[k] ?? 0}</p>
                <Link href={href} className="mt-2 inline-block text-xs text-accent underline">{m.activity.go[k]}</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {showActivity && thisMonth && !cbc && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card title={d.chartTitle} className="lg:col-span-3">
            <ActivityChart rows={rows} locale={locale} unit={d.chartUnit} aria={d.chartAria} />
            <p className="mt-4 text-xs text-soft">{d.chartNote}</p>
          </Card>
          <div className="grid grid-cols-2 gap-4 lg:col-span-2">
            {cats.map((c) => (
              <Link key={c} href={statHref[c]} className="cbezel c-rise block">
                <div className="cbezel-in flex h-full min-h-32 flex-col justify-between p-5">
                  <p className="text-[13px] text-soft">{g.labels[c]}</p>
                  <p className="serif text-[2.6rem] font-light leading-none tabular-nums">{thisMonth.counts[c]}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {sponsorStats.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {sponsorStats.map(([label, value]) => (
            <div key={label} className="cbezel c-rise">
              <div className="cbezel-in flex min-h-32 flex-col justify-between p-5">
                <p className="text-[13px] text-soft">{label}</p>
                <p style={{ whiteSpace: "nowrap" }} className="serif text-[1.2rem] font-light leading-tight tabular-nums sm:text-[1.7rem]">{value}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {!cbc && (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">{body}</div>
        <div className="space-y-4">
          {!cbc && nextCard}
          {missing.length > 0 && (
            <Card title={d.profileTitle}>
              <p className="text-sm text-soft">{d.profileHint}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {missing.map((k) => (
                  <li key={k} className="rounded-full bg-tint px-3 py-1 text-sm text-accent">{d.profileFields[k as keyof typeof d.profileFields]}</li>
                ))}
              </ul>
              <Link href="/connect/profile" className="mt-4 inline-block text-sm font-medium text-clay underline">{d.profileCta}</Link>
            </Card>
          )}
          <Card title={d.shortcuts}>
            <ul className="divide-y divide-black/[0.06]">
              {shortcuts.map((x) => (
                <li key={x.href}>
                  <Link href={x.href} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                    <span className="font-medium">{x.label}</span>
                    <span aria-hidden className="text-clay">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      )}
    </div>
  );
}
