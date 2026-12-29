import { demoTitleFilter } from "@/lib/demo";
import { displayEn } from "@/lib/demo-i18n";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/me";
import { getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";

const CHECKIN_BEFORE_MS = 30 * 60_000;
const KST = "Asia/Seoul";

async function checkIn(fd: FormData) {
  "use server";
  const { me, supabase } = await requireMe();
  // 시간 조건은 DB 정책(attendance_self_insert)이 최종 검증합니다.
  await supabase.from("attendance").insert({ event_id: String(fd.get("event_id")), member_id: me.id });
  revalidatePath("/connect/events");
}

type Ev = { learning_units: number; signup_deadline: string | null; min_people: number | null; capacity: number | null; chapter_id: string | null; id: string; type: string; title: string; start_at: string; end_at: string | null; location: string | null; meeting_url: string | null };

/** 한국 시간 기준 날짜(YYYY-MM-DD)와 하루 중 분(0~1439) */
const kstDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: KST });
const kstMinutes = (d: Date) => { const [h, m] = d.toLocaleTimeString("en-GB", { timeZone: KST, hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number); return h * 60 + m; };
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400_000);

async function absence(fd: FormData) {
  "use server";
  const r = await requireMe();
  if (r.viewAs || r.demo) return;
  const id = String(fd.get("event_id"));
  if (fd.get("cancel")) await r.supabase.rpc("cancel_absence", { p_event: id });
  else await r.supabase.rpc("notify_absence", { p_event: id, p_reason: String(fd.get("reason") ?? "other"), p_note: String(fd.get("note") ?? "") });
  revalidatePath("/connect/events");
}

async function signup(fd: FormData) {
  "use server";
  const r = await requireMe();
  if (r.viewAs || r.demo) return;
  const id = String(fd.get("event_id"));
  if (fd.get("cancel")) await r.supabase.rpc("cancel_signup", { p_event: id });
  else await r.supabase.rpc("signup_event", { p_event: id });
  revalidatePath("/connect/events");
}

export default async function Events() {
  const locale = await getPortalLocale();
  const { me, supabase } = await requireMe();
  const m = getMessages(locale);
  const c = m.connect.events;
  const tl = c.tl;
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  // 새 컬럼(참가 조건)이 아직 없는 데이터베이스에서도 일정이 보이도록, 실패하면 기본 컬럼만 다시 읽습니다.
  const loadEvents = async () => {
    const full = await supabase.from("events").select("id,chapter_id,type,title,start_at,end_at,location,meeting_url,learning_units,signup_deadline,min_people,capacity").filter(...demoTitleFilter(me.email)).gte("start_at", since).order("start_at");
    if (!full.error) return full;
    const basic = await supabase.from("events").select("id,chapter_id,type,title,start_at,end_at,location,meeting_url").filter(...demoTitleFilter(me.email)).gte("start_at", since).order("start_at");
    return { ...basic, data: (basic.data ?? []).map((e) => ({ ...e, learning_units: 0, signup_deadline: null, min_people: null, capacity: null })) };
  };
  const [{ data: events }, { data: att }, { data: mine }, { data: notices }, { data: sums }] = await Promise.all([
    loadEvents(),
    supabase.from("attendance").select("event_id").eq("member_id", me.id),
    supabase.rpc("my_tents"),
    me.role === "mentor" ? supabase.from("absence_notices").select("event_id").eq("member_id", me.id) : Promise.resolve({ data: [] }),
    supabase.rpc("event_signup_summary"),
  ]);
  const sumBy = new Map(((sums ?? []) as { event_id: string; signups: number; mine: boolean }[]).map((s) => [s.event_id, s]));
  const cd = c.cond;
  const noticed = new Set(((notices ?? []) as { event_id: string }[]).map((n) => n.event_id));
  const am = m.connect.absence;
  // 전체 모임과 내 텐트의 모임만 보여 줍니다(다른 텐트의 정기 모임은 제외).
  const myTents = new Set(((mine ?? []) as { id: string }[]).map((x) => x.id));
  const attended = new Set((att ?? []).map((a) => a.event_id));
  const now = new Date();
  const nowMs = now.getTime();
  const today = kstDate(now);
  const endOf = (e: Ev) => new Date(e.end_at ?? new Date(e.start_at).getTime() + 3 * 3600_000).getTime();
  const list = ((events ?? []) as Ev[]).filter((e) => !e.chapter_id || myTents.has(e.chapter_id));
  const upcoming = list.filter((e) => endOf(e) >= nowMs);
  const past = list.filter((e) => endOf(e) < nowMs).reverse().slice(0, 12);

  const next = upcoming[0];
  let countdown: { d: number; h: number; mi: number; live: boolean } | null = null;
  if (next) {
    const ms = new Date(next.start_at).getTime() - nowMs;
    countdown = ms <= 0 ? { d: 0, h: 0, mi: 0, live: true } : { d: Math.floor(ms / 86400_000), h: Math.floor((ms % 86400_000) / 3600_000), mi: Math.floor((ms % 3600_000) / 60_000), live: false };
  }

  const bucket = (e: Ev) => {
    const n = dayDiff(today, kstDate(new Date(e.start_at)));
    if (n <= 0) return tl.today;
    if (n === 1) return tl.tomorrow;
    if (n <= 7) return tl.thisWeek;
    if (n <= 31) return tl.thisMonth;
    return tl.later;
  };
  const groups: [string, Ev[]][] = [];
  for (const e of upcoming) { const b = bucket(e); const g = groups[groups.length - 1]; if (g && g[0] === b) g[1].push(e); else groups.push([b, [e]]); }

  const loc = locale === "en" ? "en-US" : "ko-KR";
  const entry = (e: Ev, isPast: boolean) => {
    const s = new Date(e.start_at);
    const en = new Date(e.end_at ?? s.getTime() + 3600_000 * 2);
    const n = dayDiff(today, kstDate(s));
    const live = !isPast && s.getTime() <= nowMs && endOf(e) >= nowMs;
    const open = s.getTime() - CHECKIN_BEFORE_MS <= nowMs;
    const t0 = kstMinutes(s), t1 = Math.max(t0 + 30, kstMinutes(en));
    const time = (d: Date) => d.toLocaleTimeString(loc, { timeZone: KST, hour: "numeric", minute: "2-digit", hour12: locale === "en" });
    const chip = live ? tl.now : isPast ? tl.ago.replace("{n}", String(Math.abs(n))) : n === 0 ? tl.today : tl.dday.replace("{n}", String(n));
    return (
      <li key={e.id} className={`grid grid-cols-[4.2rem_minmax(0,1fr)] gap-x-5 border-t border-black/[0.07] py-7 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-x-8 ${isPast ? "opacity-55" : ""}`}>
        <div className="text-center sm:text-left">
          <span className={`block text-[10px] font-medium uppercase tracking-[0.22em] ${live ? "text-accent" : "gilt"}`}>{s.toLocaleDateString(loc, { month: "short", timeZone: KST })}</span>
          <span className={`serif block text-[2.5rem] font-light leading-none tabular-nums ${live ? "text-accent" : ""}`}>{s.toLocaleDateString("en-US", { day: "numeric", timeZone: KST })}</span>
          <span className="mt-1 block text-[11px] text-soft">{s.toLocaleDateString(loc, { weekday: "short", timeZone: KST })}</span>
        </div>
        <article className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] uppercase tracking-[0.18em]">
            <span className={`flex items-center gap-1.5 font-semibold ${live ? "text-accent" : isPast ? "text-soft" : "gilt"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${live ? "animate-pulse bg-accent" : isPast ? "bg-black/20" : "bg-[#b8975a]"}`} />{chip}
            </span>
            <span className="text-soft">{m.events.types[e.type as keyof typeof m.events.types]}</span>
          </p>
          <h3 className="mt-2 font-display text-xl font-medium tracking-tight">{e.title}</h3>
          <p className="mt-1 text-sm text-soft">{time(s)} – {time(en)}{e.location ? ` · ${locale === "en" ? displayEn(e.location) : e.location}` : ""}</p>
          <div className="mt-3 flex items-center gap-3" aria-label={tl.dayBar}>
            <span className="relative h-px w-44 bg-black/15">
              <span className="absolute -top-[2px] h-[5px] rounded-full bg-accent/70" style={{ left: `${(t0 / 1440) * 100}%`, width: `${Math.max(2, ((t1 - t0) / 1440) * 100)}%` }} />
            </span>
            <span className="text-[10px] tracking-[0.2em] text-soft/80">0 · 6 · 12 · 18 · 24</span>
          </div>
          {e.chapter_id && <a href={`/connect/meeting/${e.id}`} className="mt-3 inline-block text-sm text-accent underline">{m.connect.meeting.open}</a>}
          {!isPast && (e.learning_units > 0 || e.signup_deadline || e.min_people || e.capacity) && (() => {
            const sm = sumBy.get(e.id);
            const closed = !!e.signup_deadline && new Date(e.signup_deadline).getTime() < nowMs;
            const full = !!e.capacity && (sm?.signups ?? 0) >= e.capacity && !sm?.mine;
            const bits = [e.learning_units > 0 ? cd.units.replace("{n}", String(e.learning_units)) : null, e.signup_deadline ? cd.deadline.replace("{d}", new Date(e.signup_deadline).toLocaleString(loc, { timeZone: KST, month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })) : null,
              cd.people.replace("{a}", String(sm?.signups ?? 0)), e.min_people ? cd.min.replace("{n}", String(e.min_people)) : null, e.capacity ? cd.cap.replace("{n}", String(e.capacity)) : null].filter(Boolean);
            const low = !!e.min_people && (sm?.signups ?? 0) < e.min_people;
            return (
              <div className="mt-3 text-sm">
                <p className="text-soft">{bits.join(" · ")}</p>
                {low && <p className="mt-0.5 text-xs text-soft">{cd.lowHint}</p>}
                <form action={signup} className="mt-2 flex items-center gap-3"><input type="hidden" name="event_id" value={e.id} />
                  {sm?.mine ? <><span className="text-accent">✓ {cd.signedUp}</span><button name="cancel" value="1" className="text-xs text-soft underline">{cd.cancel}</button></>
                    : closed ? <span className="text-xs text-soft">{cd.closed}</span> : full ? <span className="text-xs text-soft">{cd.full}</span> : <button className="cbtn cbtn-quiet cbtn-sm">{cd.signup}</button>}
                </form>
              </div>
            );
          })()}
          {!isPast && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {e.meeting_url && <a href={e.meeting_url} target="_blank" rel="noopener noreferrer" className="cbtn cbtn-sm">{m.connect.join}</a>}
              {attended.has(e.id) ? (
                <span className="text-sm text-soft">✓ {c.checkedIn}</span>
              ) : open ? (
                <form action={checkIn}><input type="hidden" name="event_id" value={e.id} /><button className="cbtn cbtn-quiet cbtn-sm">{c.checkIn}</button></form>
              ) : (
                <span className="text-xs text-soft">{c.checkInHint}</span>
              )}
            </div>
          )}
          {!isPast && !live && !attended.has(e.id) && me.role === "mentor" && e.chapter_id && (
            noticed.has(e.id) ? (
              <form action={absence} className="mt-3 flex items-center gap-3 text-sm text-soft"><input type="hidden" name="event_id" value={e.id} /><span>✓ {am.done}</span><button name="cancel" value="1" className="underline">{am.cancel}</button></form>
            ) : (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-soft underline">{am.title}</summary>
                <form action={absence} className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="event_id" value={e.id} />
                  <select name="reason" className="field !w-auto !py-1.5 !text-sm">{(Object.keys(am.reason) as (keyof typeof am.reason)[]).map((k) => <option key={k} value={k}>{am.reason[k]}</option>)}</select>
                  <input name="note" maxLength={300} placeholder={am.note} className="field !w-56 !py-1.5 !text-sm" />
                  <button className="cbtn cbtn-quiet cbtn-sm">{am.send}</button>
                </form>
                <p className="mt-1 text-xs text-soft">{am.hint}</p>
              </details>
            )
          )}
          {isPast && attended.has(e.id) && <p className="mt-2 text-sm text-soft">✓ {c.checkedIn}</p>}
        </article>
      </li>
    );
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-14">
      <header className="lg:col-span-2">
        <p className="gilt text-[11px] font-medium uppercase tracking-[0.3em]">Schedule</p>
        <h1 className="display mt-3 text-[2rem] leading-[1.15] md:text-[2.4rem]">{c.title}</h1>
        <p className="mt-3 text-soft">{tl.sub}</p>
      </header>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="cbezel c-rise"><div className="cbezel-in dark p-8" style={{ background: "linear-gradient(160deg,#0f4a40,#082b25)" }}>
          <p className="text-[12px] tracking-[0.14em] text-white/60">{tl.until}</p>
          {next && countdown ? (
            <>
              <p className="mt-4 flex items-end gap-1 font-display font-light leading-none tabular-nums">
                {countdown.live ? <span className="text-3xl">{tl.now}</span> : (
                  <>
                    <span className="serif text-[4.2rem]">{countdown.d}</span><span className="pb-2 pr-3 text-lg text-white/60">{tl.d}</span>
                    <span className="serif text-[2.4rem]">{countdown.h}</span><span className="pb-1 pr-3 text-base text-white/60">{tl.h}</span>
                    <span className="serif text-[2.4rem]">{countdown.mi}</span><span className="pb-1 text-base text-white/60">{tl.m}</span>
                  </>
                )}
              </p>
              <p className="mt-5 font-display text-lg">{next.title}</p>
              <p className="mt-1 text-sm text-white/65">{new Date(next.start_at).toLocaleString(loc, { timeZone: KST, month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit", hour12: locale === "en" })}</p>
            </>
          ) : <p className="mt-4 text-white/70">{c.empty}</p>}
        </div></div>
      </aside>

      <section>
        {groups.length === 0 && <p className="text-soft">{c.empty}</p>}
        {groups.map(([name, evs]) => (
          <div key={name} className="mb-10">
            <h2 className="gilt mb-1 text-[11px] font-medium uppercase tracking-[0.24em]">{name}</h2>
            <ol>{evs.map((e) => entry(e, false))}</ol>
          </div>
        ))}
        {past.length > 0 && (
          <div className="mt-4">
            <h2 className="gilt mb-1 text-[11px] font-medium uppercase tracking-[0.24em]">{c.past}</h2>
            <ol>{past.map((e) => entry(e, true))}</ol>
          </div>
        )}
      </section>
    </div>
  );
}
