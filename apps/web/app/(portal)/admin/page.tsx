import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { getMessages } from "@/lib/i18n";
import { applicationStatuses, type ApplicationStatus, type ApplicationType } from "@/lib/codes";

type Row = {
  id: string; type: ApplicationType; message: string | null; details: Record<string, unknown>;
  status: ApplicationStatus; created_at: string;
  members: { name: string; email: string; phone: string | null; country: string | null; role: string | null; chapter: string | null; district: string | null; region: string | null; status: string; mentor_profiles: { business_name: string | null; industry: string | null; stage: string | null } | null } | null;
};

const statusLabel: Record<ApplicationStatus, string> = { new: "신규", contacted: "연락함", done: "완료" };

async function setStatus(fd: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const status = String(fd.get("status"));
  if (!(applicationStatuses as readonly string[]).includes(status)) return;
  await supabase.from("applications").update({ status }).eq("id", String(fd.get("id")));
  revalidatePath("/admin");
}

export default async function AdminApplications({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { supabase } = await requireAdmin();
  const { status } = await searchParams;
  const m = getMessages().apply;

  let q = supabase
    .from("applications")
    .select("id,type,message,details,status,created_at,members(name,email,phone,country,role,chapter,district,region,status,mentor_profiles(business_name,industry,stage))")
    .order("created_at", { ascending: false })
    .limit(200);
  if (status && (applicationStatuses as readonly string[]).includes(status)) q = q.eq("status", status);
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <h1 className="display mb-2 text-[2rem] md:text-[2.4rem]">{getMessages().admin.applications}</h1>
      <div className="mt-5 mb-8 flex flex-wrap gap-2 text-sm">
        <a href="/admin" className="rounded-full bg-white/70 px-4 py-1.5 ring-1 ring-black/10 transition-colors duration-500 hover:bg-white">전체</a>
        {applicationStatuses.map((s) => (
          <a key={s} href={`/admin?status=${s}`} className="rounded-full bg-white/70 px-4 py-1.5 ring-1 ring-black/10 transition-colors duration-500 hover:bg-white">{statusLabel[s]}</a>
        ))}
      </div>
      <div className="mt-6 alist divide-y divide-black/[0.06]">
        {rows.length === 0 && <p className="py-8 text-soft">신청이 없습니다.</p>}
        {rows.map((r) => (
          <article key={r.id} className="grid gap-3 py-5 md:grid-cols-[1fr_auto]">
            <div>
              <p className="text-xs text-clay">
                {m.types[r.type].name} · {new Date(r.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
              </p>
              <p className="mt-1 font-medium">
                {r.members?.name} <span className="font-normal text-soft">{r.members?.email}{r.members?.phone ? ` · ${r.members.phone}` : ""}{r.members?.country ? ` · ${r.members.country}` : ""}</span>
              </p>
              {r.members && (() => {
                const mm = r.members, bp = mm.mentor_profiles;
                const rows: [string, string | null | undefined][] = [
                  ["회사·사업", bp?.business_name], ["업종", bp?.industry], ["지역", [mm.country, mm.region, mm.district].filter(Boolean).join(" · ") || null],
                  ["텐트", mm.chapter], ["회원 상태", { applicant: "신청자", active: "활성 회원", inactive: "비활성" }[mm.status] ?? mm.status],
                ];
                return (
                  <dl className="mt-3 grid max-w-xl grid-cols-[5.5rem_1fr] gap-x-3 gap-y-1 text-sm">
                    {rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd>{v}</dd></div>)}
                  </dl>
                );
              })()}
              {r.message && <p className="mt-2 whitespace-pre-line">{r.message}</p>}
              {Object.keys(r.details ?? {}).some((k) => { const v = (r.details as Record<string, unknown>)[k]; return Array.isArray(v) ? v.length > 0 : v != null && v !== ""; }) && (
                <p className="mt-2 break-all text-xs text-soft">{JSON.stringify(r.details)}</p>
              )}
            </div>
            <form action={setStatus} className="flex flex-wrap items-start gap-2">
              <input type="hidden" name="id" value={r.id} />
              <select name="status" defaultValue={r.status} className="field !w-auto !py-1.5 !text-sm">
                {applicationStatuses.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
              </select>
              <button className="cbtn cbtn-sm">저장</button>
            </form>
          </article>
        ))}
      </div>
    </>
  );
}
