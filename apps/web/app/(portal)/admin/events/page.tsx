import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { getMessages } from "@/lib/i18n";
import { eventTypes } from "@/lib/codes";
import { createZoomMeeting, zoomConfigured, zoomParticipants } from "@/lib/zoom";

async function addEvent(fd: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const type = String(fd.get("type"));
  const title = String(fd.get("title") ?? "").trim();
  const start = String(fd.get("start_at") ?? "");
  if (!(eventTypes as readonly string[]).includes(type) || !title || !start) return;
  const end = String(fd.get("end_at") ?? "");
  // datetime-local 은 한국 시간(+09:00)으로 입력받습니다.
  let meetingUrl = String(fd.get("meeting_url") ?? "");
  let zoomId: string | null = null;
  const startIso = new Date(`${start}:00+09:00`).toISOString();
  // 링크를 비워 두고 '줌 회의 자동 생성'을 고르면 줌에서 회의를 만들어 링크를 채웁니다.
  if (!meetingUrl && fd.get("zoom_auto") === "on" && fd.get("meeting_provider") !== "bbb" && zoomConfigured()) {
    try {
      const mins = end ? Math.round((new Date(`${end}:00+09:00`).getTime() - new Date(startIso).getTime()) / 60000) : 60;
      const cid = String(fd.get("chapter_id") ?? "");
      const { data: ch } = cid ? await supabase.from("chapters").select("zoom_host_email").eq("id", cid).maybeSingle() : { data: null };
      const z = await createZoomMeeting({ topic: title, startAt: startIso, minutes: mins > 0 ? mins : 60, hostEmail: ch?.zoom_host_email });
      meetingUrl = z.joinUrl; zoomId = z.id;
    } catch { /* 줌 생성에 실패해도 일정은 등록하고, 링크는 나중에 직접 넣을 수 있습니다 */ }
  }
  await supabase.from("events").insert({
    zoom_meeting_id: zoomId,
    type,
    title,
    start_at: startIso,
    end_at: end ? new Date(`${end}:00+09:00`).toISOString() : null,
    location: String(fd.get("location") ?? "") || null,
    meeting_provider: meetingUrl ? (fd.get("meeting_provider") === "bbb" ? "bbb" : "zoom") : null,
    meeting_url: meetingUrl || null,
    chapter_id: String(fd.get("chapter_id") ?? "") || null,
    ...(Number(fd.get("learning_units")) > 0 ? { learning_units: Math.min(20, Number(fd.get("learning_units"))) } : {}),
    ...(String(fd.get("signup_deadline") ?? "") ? { signup_deadline: new Date(`${String(fd.get("signup_deadline"))}:00+09:00`).toISOString() } : {}),
    ...(Number(fd.get("min_people")) > 0 ? { min_people: Math.min(1000, Number(fd.get("min_people"))) } : {}),
    ...(Number(fd.get("capacity")) > 0 ? { capacity: Math.min(1000, Number(fd.get("capacity"))) } : {}),
  });
  revalidatePath("/admin/events");
  revalidatePath("/events");
}

/** 끝난 줌 회의의 참가자를 회원과 맞춰(이메일 우선, 없으면 이름) 출석에 반영합니다. */
async function syncZoom(fd: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const id = String(fd.get("id"));
  const { data: ev } = await supabase.from("events").select("id,zoom_meeting_id,chapter_id").eq("id", id).maybeSingle();
  if (!ev?.zoom_meeting_id || !zoomConfigured()) return;
  let people: Awaited<ReturnType<typeof zoomParticipants>> = [];
  try { people = await zoomParticipants(ev.zoom_meeting_id); } catch { redirect("/admin/events?zoom=fail"); }
  let q = supabase.from("members").select("id,name,email").eq("status", "active");
  if (ev.chapter_id) q = q.eq("chapter_id", ev.chapter_id);
  const { data: ms } = await q.limit(2000);
  const byEmail = new Map((ms ?? []).map((m) => [String(m.email).toLowerCase(), m.id as string]));
  const nameCount = new Map<string, number>();
  (ms ?? []).forEach((m) => nameCount.set(m.name, (nameCount.get(m.name) ?? 0) + 1));
  const byName = new Map((ms ?? []).filter((m) => nameCount.get(m.name) === 1).map((m) => [m.name, m.id as string]));
  const ids = new Set<string>();
  for (const p of people) {
    const hit = (p.email && byEmail.get(p.email)) || byName.get(p.name.replace(/\s*\(.*\)$/, "").trim());
    if (hit) ids.add(hit);
  }
  if (ids.size) await supabase.from("attendance").upsert([...ids].map((member_id) => ({ event_id: id, member_id })), { onConflict: "event_id,member_id", ignoreDuplicates: true });
  await supabase.from("events").update({ zoom_synced_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/events");
  redirect(`/admin/events?zoom=ok&n=${ids.size}&t=${people.length}`);
}

async function removeEvent(fd: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  await supabase.from("events").delete().eq("id", String(fd.get("id")));
  revalidatePath("/admin/events");
  revalidatePath("/events");
}

export default async function AdminEvents({ searchParams }: { searchParams: Promise<{ zoom?: string; n?: string; t?: string }> }) {
  const sp = await searchParams;
  const zoomOn = zoomConfigured();
  const { supabase } = await requireAdmin();
  const t = getMessages().events.types;
  const { data } = await supabase.from("events").select("*").order("start_at", { ascending: false }).limit(100);
  const { data: tents } = await supabase.from("chapters").select("id,name").order("name");
  return (
    <>
      <h1 className="display mb-2 text-[2rem] md:text-[2.4rem]">{getMessages().admin.events}</h1>
      {sp.zoom === "ok" && <p className="mt-4 rounded-xl bg-tint px-4 py-3 text-sm">줌 참가자 {sp.t}명 중 {sp.n}명을 회원과 맞춰 출석에 반영했어요. 맞지 않은 분은 텐트장이 직접 확인해 주세요.</p>}
      {sp.zoom === "fail" && <p className="mt-4 rounded-xl bg-tint px-4 py-3 text-sm">줌에서 참가자를 가져오지 못했어요. 회의가 끝났는지, 줌 앱 권한(meeting:read)을 확인해 주세요.</p>}
      <form action={addEvent} className="mt-6 grid gap-3 md:grid-cols-2">
        <select name="type" required className="field">
          {eventTypes.map((e) => <option key={e} value={e}>{t[e]}</option>)}
        </select>
        <input name="title" required placeholder="제목" className="field" />
        <label className="text-sm text-soft">시작 (KST)<input name="start_at" type="datetime-local" required className="field mt-1" /></label>
        <label className="text-sm text-soft">종료 (KST)<input name="end_at" type="datetime-local" className="field mt-1" /></label>
        <input name="location" placeholder="장소" className="field" />
        <select name="chapter_id" className="field" defaultValue=""><option value="">전체 모임 (텐트 없음)</option>{(tents ?? []).map((t) => <option key={t.id} value={t.id}>{t.name} 모임</option>)}</select>
        <select name="meeting_provider" className="field"><option value="zoom">Zoom</option><option value="bbb">BigBlueButton</option></select>
        <input name="meeting_url" type="url" placeholder="회의 링크 (회원에게만 공개)" className="field md:col-span-2" />
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="zoom_auto" disabled={!zoomOn} /> 줌 회의 자동 생성 (링크를 비워 둘 때)
          {!zoomOn && <span className="text-xs text-soft">· 줌 연동 설정 전이에요 (ZOOM_ACCOUNT_ID·ZOOM_CLIENT_ID·ZOOM_CLIENT_SECRET)</span>}</label>
        <p className="text-xs text-soft md:col-span-2">참가 조건(선택): 교육·행사에 참석하면 회원의 배움 점수에 자동으로 더해지고, 신청 마감과 인원 조건을 보여 줍니다. 최소 인원 미달 취소는 직접 판단해 주세요.</p>
        <label className="text-sm text-soft">참석 시 배움 단위<input name="learning_units" type="number" min={0} max={20} step="0.5" defaultValue={0} className="field mt-1" /></label>
        <label className="text-sm text-soft">신청 마감 (KST)<input name="signup_deadline" type="datetime-local" className="field mt-1" /></label>
        <label className="text-sm text-soft">최소 인원<input name="min_people" type="number" min={1} className="field mt-1" /></label>
        <label className="text-sm text-soft">정원<input name="capacity" type="number" min={1} className="field mt-1" /></label>
        <button className="cbtn w-full md:col-span-2">일정 등록</button>
      </form>
      <ul className="mt-10 alist divide-y divide-black/[0.06]">
        {(data ?? []).map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-4 py-4">
            <span>
              <span className="text-xs text-clay">{t[e.type as keyof typeof t]}</span>{" "}
              {e.title} <span className="text-soft">{new Date(e.start_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</span>
            </span>
            {e.zoom_meeting_id && zoomOn && new Date(e.start_at).getTime() < Date.now() && (
              <form action={syncZoom}><input type="hidden" name="id" value={e.id} />
                <button className="text-sm text-accent hover:underline">{e.zoom_synced_at ? "출석 다시 가져오기" : "줌 출석 가져오기"}</button></form>
            )}
            <form action={removeEvent}>
              <input type="hidden" name="id" value={e.id} />
              <button className="text-sm text-soft hover:text-clay">삭제</button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
