import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

async function addTent(fd: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  if (!name) return;
  await supabase.from("chapters").insert({ name, region: String(fd.get("region") ?? "").trim().slice(0, 80) || null });
  revalidatePath("/admin/tents");
}

async function setZoomHost(fd: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  await supabase.from("chapters").update({ zoom_host_email: email || null }).eq("id", String(fd.get("tent")));
  revalidatePath("/admin/tents");
}

async function autoAssign() {
  "use server";
  const { supabase } = await requireAdmin();
  await supabase.rpc("assign_unassigned_tents");
  revalidatePath("/admin/tents");
}

async function plant(fd: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const key = String(fd.get("region_key") ?? "");
  if (!key) return;
  await supabase.rpc("plant_tent", { p_region_key: key });
  await supabase.rpc("assign_unassigned_tents");
  revalidatePath("/admin/tents");
}

async function assign(fd: FormData) {
  "use server";
  await requireAdmin();
  const db = createSupabaseAdminClient();
  const tent = String(fd.get("tent") ?? "");
  const { data: c } = tent ? await db.from("chapters").select("id,name").eq("id", tent).maybeSingle() : { data: null };
  await db.from("members").update({ chapter_id: c?.id ?? null, chapter: c?.name ?? null }).eq("id", String(fd.get("member")));
  revalidatePath("/admin/tents");
}

async function addLeader(fd: FormData) {
  "use server";
  await requireAdmin();
  const db = createSupabaseAdminClient();
  const member = String(fd.get("member") ?? "");
  const tent = String(fd.get("tent") ?? "");
  const role = fd.get("role") === "deputy" ? "deputy" : "leader";
  if (!member || !tent) return;
  await db.from("chapter_leaders").upsert({ chapter_id: tent, member_id: member, role_key: role }, { onConflict: "chapter_id,member_id" });
  revalidatePath("/admin/tents");
}

async function removeLeader(fd: FormData) {
  "use server";
  await requireAdmin();
  const db = createSupabaseAdminClient();
  await db.from("chapter_leaders").delete().eq("chapter_id", String(fd.get("tent"))).eq("member_id", String(fd.get("member")));
  revalidatePath("/admin/tents");
}

export default async function AdminTents() {
  const { supabase } = await requireAdmin();
  const [{ data: tents }, { data: people }, { data: leaders }, { data: regionRows }, { data: waiting }] = await Promise.all([
    supabase.from("chapters").select("id,name,region,zoom_host_email").order("name"),
    supabase.from("members").select("id,name,role,chapter_id").eq("status", "active").in("role", ["mentor", "sponsor", "partner"]).order("name").limit(500),
    supabase.from("chapter_leaders").select("chapter_id,member_id,role_key"),
    supabase.from("chapters").select("region_key,base").not("region_key", "is", null),
    supabase.from("members").select("id,name,region,country").eq("status", "active").eq("role", "mentor").is("chapter_id", null).limit(200),
  ]);
  const regions = Array.from(new Map(((regionRows ?? []) as { region_key: string; base: string }[]).map((r) => [r.region_key, r.base])).entries());
  const waitingRows = (waiting ?? []) as { id: string; name: string; region: string | null; country: string | null }[];
  const leaderRows = (leaders ?? []) as { chapter_id: string; member_id: string; role_key: string }[];
  const list = tents ?? [];
  const all = people ?? [];
  const roleName = { mentor: "사업가", partner: "선교사", sponsor: "후원자" } as const;
  return (
    <>
      <h1 className="display mb-2 text-[2rem] md:text-[2.4rem]">텐트</h1>
      <p className="max-w-2xl text-soft">지역별 모임입니다. 사업가·후원자는 계신 지역(시·도, 나라)에 맞는 텐트에 자동으로 들어가고, 한 텐트에는 같은 업종의 사업가가 한 분만 들어가고 정원은 50명이며, 가득 차면 같은 지역에 새 텐트가 열립니다. 지역 정보가 없는 분만 여기서 직접 배정합니다. 선교사는 텐트의 사업가가 "우리 텐트로 모시기"를 하면 그 텐트에 들어오고, 멘토는 텐트원이 이어서 직접 맡습니다.</p>

      <form action={autoAssign} className="mt-6"><button className="cbtn cbtn-quiet">지역 정보로 자동 배정 (텐트 없는 사업가·후원자)</button></form>

      <section className="mt-8 rounded-2xl bg-tint p-6">
        <h2 className="font-display text-lg font-semibold">텐트 플랜팅 (새 텐트 세우기)</h2>
        <p className="mt-1 max-w-2xl text-sm text-soft">텐트는 정원으로 자동 분할되지 않습니다. 같은 업종이 겹쳐 들어갈 곳이 없거나 텐트가 알맞게 자랐을 때, 운영진이 이곳에서 같은 지역에 새 텐트를 세우세요. 세운 뒤에는 대기 중인 사업가가 자동으로 배정됩니다.</p>
        {waitingRows.length > 0 && (
          <p className="mt-3 text-sm"><b>텐트 배정 대기 {waitingRows.length}명</b>: {waitingRows.map((w) => `${w.name}(${w.region ?? w.country ?? "지역 없음"})`).join(", ")}</p>
        )}
        <form action={plant} className="mt-4 flex flex-wrap gap-3">
          <select name="region_key" required defaultValue="" className="field !w-64">
            <option value="" disabled>지역 선택</option>
            {regions.map(([k, base]) => <option key={k} value={k}>{base}</option>)}
          </select>
          <button className="cbtn">새 텐트 세우기</button>
        </form>
      </section>

      <form action={addTent} className="mt-8 flex flex-wrap gap-3">
        <input name="name" required placeholder="텐트 이름 (예: 부산 텐트)" className="field !w-64" />
        <input name="region" placeholder="지역 (예: 한국, 온라인)" className="field !w-48" />
        <button className="cbtn">텐트 만들기</button>
      </form>

      <ul className="mt-8 divide-y divide-black/[0.06]">
        {list.map((t) => {
          const own = all.filter((p) => p.chapter_id === t.id);
          return (
            <li key={t.id} className="py-4">
              <p className="font-display text-lg font-semibold">{t.name} <span className="text-sm font-normal text-soft">{t.region ?? ""} · 구성원 {own.length}명</span></p>
              <p className="mt-1 text-sm text-soft">{own.map((p) => p.name).join(", ") || "아직 없음"}</p>
              <form action={setZoomHost} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <input type="hidden" name="tent" value={t.id} />
                <label className="text-soft">줌 호스트 이메일</label>
                <input name="email" type="email" defaultValue={(t as { zoom_host_email?: string | null }).zoom_host_email ?? ""} placeholder="비우면 연동 계정 소유자" className="field !w-64 !py-1.5" />
                <button className="text-soft underline">저장</button>
              </form>
              {leaderRows.filter((l) => l.chapter_id === t.id).map((l) => (
                <form key={l.member_id} action={removeLeader} className="mt-1 flex items-center gap-2 text-sm">
                  <input type="hidden" name="tent" value={t.id} /><input type="hidden" name="member" value={l.member_id} />
                  <span className="gilt text-[11px] font-semibold">{l.role_key === "deputy" ? "부텐트장" : "텐트장"}</span>
                  <span>{all.find((p) => p.id === l.member_id)?.name ?? "-"}</span>
                  <button className="text-soft underline">해제</button>
                </form>
              ))}
            </li>
          );
        })}
      </ul>

      <h2 className="mt-10 text-sm font-medium">회원을 텐트에 배정</h2>
      <form action={assign} className="mt-3 flex flex-wrap gap-3">
        <select name="member" required className="field !w-64" defaultValue="">
          <option value="" disabled>회원 선택</option>
          {all.map((p) => <option key={p.id} value={p.id}>{p.name} · {roleName[p.role as keyof typeof roleName]}</option>)}
        </select>
        <select name="tent" className="field !w-64" defaultValue="">
          <option value="">텐트 없음</option>
          {list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button className="cbtn">배정</button>
      </form>

      <h2 className="mt-10 text-sm font-medium">텐트장·부텐트장 지정 (방문자 확인 권한)</h2>
      <form action={addLeader} className="mt-3 flex flex-wrap gap-3">
        <select name="tent" required className="field !w-64" defaultValue="">
          <option value="" disabled>텐트 선택</option>
          {list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select name="member" required className="field !w-64" defaultValue="">
          <option value="" disabled>사업가 선택</option>
          {all.filter((p) => p.role === "mentor").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select name="role" className="field !w-40" defaultValue="leader"><option value="leader">텐트장</option><option value="deputy">부텐트장</option></select>
        <button className="cbtn">지정</button>
      </form>
    </>
  );
}
