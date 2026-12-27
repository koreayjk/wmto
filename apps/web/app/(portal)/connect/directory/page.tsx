import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/me";
import { getPortalLocale } from "@/lib/locale";
import { displayEn, districtEn } from "@/lib/demo-i18n";
import { fmtDate } from "@/lib/format";
import { Card, PageTitle } from "@/components/connect/ui";
import { Avatar } from "@/components/connect/Avatar";
import { Showcase, type ShowItem } from "@/components/connect/Showcase";

type Req = { id: string; from_id?: string; to_id?: string; status: "pending" | "accepted" | "declined"; message: string; created_at: string; name: string; photo_url: string | null; business_name: string | null; industry: string | null; email?: string | null; phone?: string | null };

async function sendRequest(to: string, message: string): Promise<"ok" | "pending" | "limit" | "error"> {
  "use server";
  const r = await requireMe();
  if (r.viewAs || r.demo) return "error";
  const { error } = await r.supabase.rpc("send_connect_request", { p_to: to, p_message: message });
  if (!error) { revalidatePath("/connect/directory"); return "ok"; }
  return error.message.includes("already pending") ? "pending" : error.message.includes("too many") ? "limit" : "error";
}

async function respond(fd: FormData) {
  "use server";
  const r = await requireMe();
  if (r.viewAs || r.demo) return;
  await r.supabase.rpc("respond_connect_request", { p_id: String(fd.get("id")), p_accept: fd.get("accept") === "1" });
  revalidatePath("/connect", "layout");
}

export default async function DirectoryPage() {
  const locale = await getPortalLocale();
  const { me, supabase, viewAs, demo } = await requireMe();
  const en = locale === "en";
  const active = me.status === "active";
  const [{ data, error }, { data: rq }] = active
    ? await Promise.all([supabase.rpc("member_showcase"), supabase.rpc("my_connect_requests")])
    : [{ data: null, error: null }, { data: null }];
  let items = (data ?? []) as ShowItem[];
  // 영어 화면에서는 업종을 분류표의 영어 이름으로, 지역은 로마자로 보여 줍니다(직접 적은 업종은 적은 그대로).
  if (en && items.length > 0) {
    const { data: cats } = await supabase.from("industry_categories").select("id,name_en");
    const byId = new Map((cats ?? []).map((c) => [c.id as number, c.name_en as string]));
    items = items.map((i) => ({ ...i, industry: (i.category_id != null && byId.get(i.category_id)) || i.industry,
      region: i.region && displayEn(i.region), district: i.district && districtEn(i.district), chapter: i.chapter && displayEn(i.chapter) }));
  }
  const industryOf = new Map(items.map((i) => [i.id, i.industry]));
  const named = (x: Req): Req => ({ ...x, industry: industryOf.get(x.from_id ?? x.to_id ?? "") ?? x.industry });
  const incoming = ((rq as { incoming?: Req[] } | null)?.incoming ?? []).map(named);
  const outgoing = ((rq as { outgoing?: Req[] } | null)?.outgoing ?? []).map(named);
  const pend = incoming.filter((x) => x.status === "pending");
  const met = incoming.filter((x) => x.status === "accepted");
  const contact = (x: Req) => x.status === "accepted" && (x.email || x.phone) ? (
    <p className="flex flex-wrap gap-x-4 gap-y-1 break-all rounded-xl bg-tint px-4 py-3 text-[15px]">
      {x.email && <a href={`mailto:${x.email}`} className="underline">{x.email}</a>}
      {x.phone && <a href={`tel:${x.phone.replace(/[^\d+]/g, "")}`} className="underline">{x.phone}</a>}
    </p>
  ) : null;
  const statusLabel = { pending: en ? "Waiting" : "답변 대기", accepted: en ? "Accepted" : "수락됨", declined: en ? "Declined" : "정중히 거절됨" };
  const who = (x: Req) => <span className="flex items-center gap-3"><Avatar name={x.name} url={x.photo_url} size={36} /><span className="min-w-0"><span className="block truncate font-medium">{x.business_name || x.name}</span><span className="block truncate text-[13px] text-soft">{x.name}{x.industry ? ` · ${x.industry}` : ""}</span></span></span>;

  return (
    <div className="space-y-6">
      <PageTitle sub={en ? "Browse member businesses across every tent." : "모든 텐트의 회원 사업을 둘러보고, 만나고 싶은 분께 소개를 요청합니다."}>{en ? "Member businesses" : "회원 사업 둘러보기"}</PageTitle>
      {!active || error ? <p className="text-soft">{en ? "Available once your membership is active." : "회원 승인 후 이용할 수 있습니다."}</p> : (
        <>
          {pend.length > 0 && (
            <Card>
              <h2 className="font-semibold">{en ? "Requests for you" : "받은 소개 요청"} · {pend.length}</h2>
              <ul className="mt-3 divide-y divide-black/[0.06]">
                {pend.map((x) => (
                  <li key={x.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                    {who(x)}
                    <p className="whitespace-pre-line text-[15px] leading-relaxed">{x.message}</p>
                    <form action={respond} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={x.id} />
                      <button name="accept" value="1" className="cbtn cbtn-sm">{en ? "Accept and share contacts" : "수락하고 서로 연락처 공개"}</button>
                      <button name="accept" value="0" className="cbtn cbtn-quiet cbtn-sm">{en ? "Not now" : "이번에는 어렵습니다"}</button>
                      <span className="text-xs text-soft">{fmtDate(x.created_at, locale)}</span>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {met.length > 0 && (
            <Card>
              <h2 className="font-semibold">{en ? "Requests I accepted" : "내가 수락한 요청"}</h2>
              <ul className="mt-3 divide-y divide-black/[0.06]">
                {met.map((x) => (
                  <li key={x.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">{who(x)}<span className="shrink-0 text-xs text-soft">{fmtDate(x.created_at, locale)}</span></div>
                    <p className="whitespace-pre-line text-[15px] leading-relaxed">{x.message}</p>
                    {contact(x)}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {outgoing.length > 0 && (
            <Card>
              <h2 className="font-semibold">{en ? "Requests I sent" : "내가 보낸 요청"}</h2>
              <ul className="mt-3 divide-y divide-black/[0.06]">
                {outgoing.map((x) => (
                  <li key={x.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">{who(x)}<span className="shrink-0 text-xs text-soft">{statusLabel[x.status]} · {fmtDate(x.created_at, locale)}</span></div>
                    {contact(x)}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Showcase items={items} locale={locale} send={sendRequest} canSend={!viewAs && !demo} />
        </>
      )}
    </div>
  );
}
