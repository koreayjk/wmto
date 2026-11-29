import Link from "next/link";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/me";
import { getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { fmtDateTime } from "@/lib/format";
import { Card, PageTitle } from "@/components/connect/ui";
import { Avatar } from "@/components/connect/Avatar";
import { OpenDeck, PresentationUploader } from "@/components/connect/PresentationParts";
import { autoAssignSpeakers, finishUpload, openPresentation, prepareUpload, removePresentation } from "./actions";

type Deck = { id: string; title: string; description?: string | null; file_name: string | null; file_type: string | null; created_at?: string };
type Sched = { event_id: string; held_on: string; title: string; member_id: string; name: string; photo_url: string | null; topic: string | null; business_name: string | null; deck: Deck | null };
type LibRow = { member_id: string; name: string; photo_url: string | null; business_name: string | null; industry: string | null; pitch: Deck | null; features: Deck[] };
type Mine = { id: string; kind: "pitch" | "feature"; title: string; description: string | null; file_name: string | null; file_size: number | null; created_at: string };

const kb = (n: number | null) => (n ? (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`) : "");

export default async function PresentationsPage({ searchParams }: { searchParams: Promise<{ t?: string; event?: string }> }) {
  const locale = await getPortalLocale();
  const { me, supabase, demo, viewAs } = await requireMe();
  if (me.role !== "mentor") redirect("/connect");
  const m = getMessages(locale).connect;
  const t = m.presentations;
  const { t: want, event: wantEvent } = await searchParams;

  const { data: mine } = await supabase.rpc("my_tents");
  const tents = (mine ?? []) as { id: string; name: string }[];
  if (tents.length === 0) {
    return <div className="space-y-4"><PageTitle sub={t.sub}>{t.title}</PageTitle><Card><p className="text-soft">{m.tent.noTent}</p></Card></div>;
  }
  const cur = tents.find((x) => x.id === want) ?? tents[0];
  const [{ data: sd }, { data: ld }, { data: md }, { data: lead }, { data: ad }] = await Promise.all([
    supabase.rpc("featured_schedule", { p_chapter: cur.id }),
    supabase.rpc("tent_presentations", { p_chapter: cur.id }),
    supabase.from("presentations").select("id,kind,title,description,file_name,file_size,created_at").eq("member_id", me.id).order("created_at", { ascending: false }),
    !demo && !viewAs ? supabase.from("chapter_leaders").select("chapter_id").eq("member_id", me.id).eq("chapter_id", cur.id).limit(1) : Promise.resolve({ data: [] }),
    supabase.rpc("tent_feature_archive", { p_chapter: cur.id }),
  ]);
  const archive = (ad ?? []) as { event_id: string; held_on: string; title: string; member_id: string; name: string; photo_url: string | null; topic: string | null; decks: number }[];
  const allSched = (sd ?? []) as Sched[];
  const sched = allSched.filter((s) => new Date(s.held_on).getTime() >= Date.now() - 3 * 3600_000);
  const myEvents = allSched.filter((s) => s.member_id === me.id).map((s) => ({ id: s.event_id, label: `${fmtDateTime(s.held_on, locale)} · ${s.title}` }));
  const lib = (ld ?? []) as LibRow[];
  const myList = (md ?? []) as Mine[];
  const isLeader = ((lead ?? []) as unknown[]).length > 0;
  const now = sched[0];
  const upcoming = sched.slice(1, 5);
  const myTurn = sched.find((s) => s.member_id === me.id);
  const withPitch = lib.filter((r) => r.pitch);
  const withoutPitch = lib.filter((r) => !r.pitch);
  const btn = "cbtn cbtn-sm";
  const errs = t.mine.errors as Record<string, string>;
  const labels = { ...t.mine } as unknown as Record<string, string>;

  return (
    <div className="space-y-4">
      <PageTitle eyebrow="Presentations" sub={t.sub}>{t.title}</PageTitle>
      <p className="col-span-full -mt-3 text-sm text-soft">{cur.name}</p>

      <div className="col-span-full grid items-start gap-5 lg:grid-cols-2">
        <Card title={t.featured.title}>
          {now ? (
            <div>
              <p className="text-xs text-soft">{fmtDateTime(now.held_on, locale)} · {now.title}</p>
              <p className="mt-3 flex items-center gap-3"><Avatar name={now.name} url={now.photo_url} size={52} />
                <span><b className="font-display text-xl">{now.name}</b>{now.business_name && <span className="block text-sm text-soft">{now.business_name}</span>}</span></p>
              {now.topic && <p className="mt-3 text-sm"><span className="text-soft">{t.featured.topic}: </span>{now.topic}</p>}
              <p className="mt-4">
                {now.deck
                  ? <OpenDeck id={now.deck.id} open={openPresentation} label={t.featured.deck} className={btn} errorText={errs.generic} />
                  : <span className="text-sm text-soft">{t.featured.noDeck}</span>}
              </p>
              {myTurn && myTurn.event_id === now.event_id ? <p className="mt-3 rounded-xl bg-tint px-3 py-2 text-sm text-accent">{t.featured.you}</p> : null}
            </div>
          ) : <p className="text-soft">{t.featured.none}</p>}
          {upcoming.length > 0 && (
            <div className="mt-5 border-t border-black/[0.07] pt-4">
              <h3 className="text-sm font-semibold">{t.featured.upcoming}</h3>
              <ul className="mt-2 divide-y divide-black/[0.06] text-sm">
                {upcoming.map((s) => (
                  <li key={s.event_id} className="flex items-center justify-between gap-3 py-2">
                    <span><b>{s.name}</b>{s.topic ? <span className="text-soft"> · {s.topic}</span> : null}{s.member_id === me.id && myTurn?.event_id === s.event_id ? <span className="ml-2 rounded-full bg-tint px-2 py-0.5 text-xs text-accent">{t.featured.you.split("!")[0]}</span> : null}</span>
                    <span className="shrink-0 text-soft">{fmtDateTime(s.held_on, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {isLeader && (
            <div className="mt-5 border-t border-black/[0.07] pt-4">
              <h3 className="text-sm font-semibold">{t.leader.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-soft">{t.leader.autoHint}</p>
              <form action={autoAssignSpeakers} className="mt-3 flex flex-wrap items-center gap-3">
                <input type="hidden" name="chapter" value={cur.id} />
                <button className="cbtn cbtn-sm">{t.leader.auto}</button>
                <Link href="/connect/events" className="text-sm text-accent underline">{t.leader.edit}</Link>
              </form>
            </div>
          )}
        </Card>

        <Card title={t.mine.title}>
          <p className="text-sm leading-relaxed text-soft">{t.mine.pitchHint}</p>
          {myList.length === 0 ? <p className="mt-4 text-soft">{t.mine.empty}</p> : (
            <ul className="mt-4 divide-y divide-black/[0.06]">
              {myList.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0"><span className="rounded-full bg-tint px-2 py-0.5 text-xs font-semibold text-accent">{p.kind === "pitch" ? t.mine.pitch : t.mine.feature}</span>
                    <b className="ml-2 break-words">{p.title}</b>
                    <span className="block text-xs text-soft">{p.file_name} {kb(p.file_size)}</span></span>
                  <span className="flex shrink-0 items-center gap-2">
                    <OpenDeck id={p.id} open={openPresentation} label={t.mine.open} className={btn} errorText={errs.generic} />
                    {!demo && !viewAs && (
                      <form action={removePresentation}><input type="hidden" name="id" value={p.id} /><button className="rounded-full px-3 py-1.5 text-sm text-soft ring-1 ring-inset ring-black/10 hover:bg-black/[0.04]">{t.mine.remove}</button></form>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 border-t border-black/[0.07] pt-4">
            <h3 className="mb-3 text-sm font-semibold">{t.mine.add}</h3>
            <PresentationUploader prepare={prepareUpload as never} finish={finishUpload as never} labels={labels} errors={errs} disabled={false} events={myEvents} defaultEvent={myEvents.find((e) => e.id === wantEvent)?.id} defaultKind={myEvents.some((e) => e.id === wantEvent) ? "feature" : undefined} />
          </div>
        </Card>
      </div>

      <Card title={t.archive.title} className="lg:col-span-full">
        <p className="mb-4 text-sm text-soft">{t.archive.sub}</p>
        {archive.length === 0 ? <p className="text-soft">{t.archive.none}</p> : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {archive.slice(0, 12).map((a) => (
              <li key={a.event_id}>
                <Link href={`/connect/meeting/${a.event_id}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06] hover:ring-accent/40">
                  <Avatar name={a.name} url={a.photo_url} size={44} />
                  <span className="min-w-0 flex-1"><b className="block font-display">{a.name}</b><span className="block truncate text-xs text-soft">{fmtDateTime(a.held_on, locale)}{a.topic ? ` · ${a.topic}` : ""}</span></span>
                  <span className="shrink-0 text-xs text-accent">{t.archive.decks.replace("{n}", String(a.decks))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t.library.title} className="lg:col-span-full">
        <p className="mb-4 text-sm text-soft">{t.library.sub}</p>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {withPitch.map((r) => (
            <li key={r.member_id} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
              <Avatar name={r.name} url={r.photo_url} size={44} />
              <span className="min-w-0 flex-1"><b className="block font-display">{r.name}</b><span className="block truncate text-xs text-soft">{r.business_name ?? r.industry}</span></span>
              <OpenDeck id={r.pitch!.id} open={openPresentation} label={t.library.open} className={btn} errorText={errs.generic} />
            </li>
          ))}
        </ul>
        {withoutPitch.length > 0 && (
          <p className="mt-4 text-xs leading-relaxed text-soft">{t.library.none}: {withoutPitch.map((r) => r.name).join(", ")}</p>
        )}
      </Card>
    </div>
  );
}
