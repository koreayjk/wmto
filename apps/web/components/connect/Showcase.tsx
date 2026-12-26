"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/connect/Avatar";

export type Offering = { title: string; text?: string };
export type ShowItem = {
  id: string; name: string; photo_url: string | null; is_me: boolean; chapter: string | null; country: string | null; region: string | null; district: string | null;
  business_name: string | null; industry: string | null; category_id: number | null; intro: string | null; keywords: string | null; years: number | null;
  offerings: Offering[] | null; seeking: string | null; website: string | null; business_phone: string | null; business_address: string | null;
};

const L = {
  ko: { search: "사업·이름·키워드 검색", all: "전체 업종", allRegion: "전체 지역", count: (n: number) => `${n}곳`, none: "조건에 맞는 회원이 없습니다", me: "내 카드", edit: "내 카드 편집",
    offer: "하는 일", seeking: "이런 연결을 찾습니다", about: "소개", web: "웹사이트", phone: "사업장 전화", addr: "주소", tent: "텐트", years: (n: number) => `${n}년차`, close: "닫기",
    empty: "아직 소개를 채우지 않았습니다", ask: "소개 요청", askHint: "어떤 일로 만나고 싶은지 적어 주세요. 상대가 수락하면 두 분의 이메일과 전화번호가 서로에게 공개됩니다.", ph: "예: 저희 매장 인테리어를 상담받고 싶습니다", submit: "요청 보내기", ok: "요청을 보냈습니다. 수락하시면 알려 드립니다.", pending: "이미 보낸 요청이 있습니다.", limit: "오늘 보낼 수 있는 요청을 모두 보냈습니다.", error: "보내지 못했습니다. 잠시 후 다시 시도해 주세요." },
  en: { search: "Search business, name, keyword", all: "All industries", allRegion: "All regions", count: (n: number) => `${n}`, none: "No matching members", me: "My card", edit: "Edit my card",
    offer: "What we do", seeking: "Looking for", about: "About", web: "Website", phone: "Business phone", addr: "Address", tent: "Tent", years: (n: number) => `${n} yrs`, close: "Close",
    empty: "Not filled in yet", ask: "Request an introduction", askHint: "Say what you would like to meet about. Once they accept, you will see each other's email and phone number.", ph: "e.g. I would like advice on our shop interior", submit: "Send request", ok: "Request sent. We will tell you when they respond.", pending: "You already have a pending request.", limit: "You have reached today's limit.", error: "Could not send. Please try again." },
};

export function Showcase({ items, locale, send, canSend }: { items: ShowItem[]; locale: "ko" | "en"; send: (to: string, message: string) => Promise<"ok" | "pending" | "limit" | "error">; canSend: boolean }) {
  const t = L[locale];
  const [q, setQ] = useState("");
  const [ind, setInd] = useState("");
  const [reg, setReg] = useState("");
  const [sel, setSel] = useState<ShowItem | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const [msg, setMsg] = useState("");
  const [res, setRes] = useState<"" | "busy" | "ok" | "pending" | "limit" | "error">("");

  const inds = useMemo(() => [...new Set(items.map((i) => i.industry).filter(Boolean) as string[])].sort(), [items]);
  const regs = useMemo(() => [...new Set(items.map((i) => i.region).filter(Boolean) as string[])].sort(), [items]);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return items.filter((i) => (!ind || i.industry === ind) && (!reg || i.region === reg) &&
      (!k || [i.name, i.business_name, i.industry, i.intro, i.keywords, i.seeking, ...(i.offerings ?? []).flatMap((o) => [o.title, o.text])].some((v) => v?.toLowerCase().includes(k))));
  }, [items, q, ind, reg]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (sel && !d.open) { setMsg(""); setRes(""); d.showModal(); }
    if (!sel && d.open) d.close();
  }, [sel]);

  const href = (w: string) => (/^https?:\/\//.test(w) ? w : `https://${w}`);
  const place = (i: ShowItem) => [i.region, i.district].filter(Boolean).join(" ");

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} className="field min-w-0 flex-1 basis-60" />
        <select value={ind} onChange={(e) => setInd(e.target.value)} aria-label={t.all} className="field w-auto">
          <option value="">{t.all}</option>{inds.map((x) => <option key={x}>{x}</option>)}
        </select>
        <select value={reg} onChange={(e) => setReg(e.target.value)} aria-label={t.allRegion} className="field w-auto">
          <option value="">{t.allRegion}</option>{regs.map((x) => <option key={x}>{x}</option>)}
        </select>
      </div>
      <p className="mt-4 text-sm tabular-nums text-soft">{t.count(list.length)}</p>

      {list.length === 0 ? <p className="mt-10 text-center text-soft">{t.none}</p> : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((i) => {
            const off = (i.offerings ?? []).filter((o) => o.title);
            return (
              <li key={i.id}>
                <button type="button" onClick={() => setSel(i)} aria-haspopup="dialog"
                  className="flex h-full w-full flex-col rounded-2xl border border-black/[0.08] bg-white p-5 text-left transition-colors hover:border-[#071D3D]/40">
                  <span className="flex items-center gap-3">
                    <Avatar name={i.name} url={i.photo_url} size={44} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{i.business_name || i.name}</span>
                      <span className="block truncate text-[13px] text-soft">{i.business_name ? i.name : ""}{i.business_name && i.industry ? " · " : ""}{i.industry}</span>
                    </span>
                  </span>
                  {i.intro && <span className="mt-4 line-clamp-3 text-[15px] leading-relaxed text-ink/80">{i.intro}</span>}
                  {off.length > 0 && (
                    <span className="mt-4 flex flex-wrap gap-1.5">
                      {off.slice(0, 3).map((o, n) => <span key={n} className="rounded-full bg-tint px-2.5 py-1 text-xs text-[#071D3D]">{o.title}</span>)}
                      {off.length > 3 && <span className="px-1 py-1 text-xs text-soft">+{off.length - 3}</span>}
                    </span>
                  )}
                  {i.seeking && <span className="mt-4 line-clamp-2 border-t border-black/[0.06] pt-3 text-[13px] text-soft"><span className="font-medium text-ink">{t.seeking}</span> · {i.seeking}</span>}
                  <span className="mt-auto pt-4 text-xs text-soft">{place(i)}{place(i) && i.is_me ? " · " : ""}{i.is_me ? t.me : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <dialog ref={ref} onClose={() => setSel(null)} onClick={(e) => { if (e.target === ref.current) setSel(null); }}
        className="m-auto w-[min(40rem,94vw)] max-h-[90svh] overflow-y-auto rounded-3xl bg-white p-0 text-ink shadow-2xl backdrop:bg-black/50">
        {sel && (
          <div className="relative p-6 sm:p-8">
            <button type="button" onClick={() => setSel(null)} aria-label={t.close} className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full text-xl text-soft hover:bg-black/5">×</button>
            <header className="flex items-center gap-4 pr-10">
              <Avatar name={sel.name} url={sel.photo_url} size={64} />
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">{sel.business_name || sel.name}</h2>
                <p className="text-sm text-soft">{sel.name}{sel.industry ? ` · ${sel.industry}` : ""}{sel.years ? ` · ${t.years(sel.years)}` : ""}</p>
                <p className="text-[13px] text-soft">{[sel.chapter, place(sel)].filter(Boolean).join(" · ")}</p>
              </div>
            </header>
            <div className="mt-6 space-y-6">
              {sel.intro ? <section><h3 className="text-[13px] font-medium text-soft">{t.about}</h3><p className="mt-1.5 whitespace-pre-line leading-relaxed">{sel.intro}</p></section> : <p className="text-sm text-soft">{t.empty}</p>}
              {(sel.offerings ?? []).filter((o) => o.title).length > 0 && (
                <section><h3 className="text-[13px] font-medium text-soft">{t.offer}</h3>
                  <ul className="mt-2 divide-y divide-black/[0.06]">
                    {(sel.offerings ?? []).filter((o) => o.title).map((o, n) => (
                      <li key={n} className="py-3"><p className="font-medium">{o.title}</p>{o.text && <p className="mt-1 text-[15px] leading-relaxed text-soft">{o.text}</p>}</li>
                    ))}
                  </ul>
                </section>
              )}
              {sel.seeking && <section><h3 className="text-[13px] font-medium text-soft">{t.seeking}</h3><p className="mt-1.5 whitespace-pre-line leading-relaxed">{sel.seeking}</p></section>}
              {(sel.website || sel.business_phone || sel.business_address) && (
                <dl className="space-y-1.5 border-t border-black/[0.06] pt-4 text-[15px]">
                  {sel.website && <div className="flex gap-3"><dt className="w-24 shrink-0 text-soft">{t.web}</dt><dd className="min-w-0 break-all"><a href={href(sel.website)} target="_blank" rel="noopener noreferrer" className="text-[#071D3D] underline">{sel.website}</a></dd></div>}
                  {sel.business_phone && <div className="flex gap-3"><dt className="w-24 shrink-0 text-soft">{t.phone}</dt><dd>{sel.business_phone}</dd></div>}
                  {sel.business_address && <div className="flex gap-3"><dt className="w-24 shrink-0 text-soft">{t.addr}</dt><dd>{sel.business_address}</dd></div>}
                </dl>
              )}
              {sel.is_me ? <Link href="/connect/profile" className="cbtn cbtn-sm">{t.edit}</Link> : canSend && (
                <form className="space-y-3 border-t border-black/[0.06] pt-4" onSubmit={async (e) => {
                  e.preventDefault();
                  if (!msg.trim() || res === "busy") return;
                  setRes("busy");
                  try { setRes(await send(sel.id, msg)); } catch { setRes("error"); }
                }}>
                  <h3 className="text-[13px] font-medium text-soft">{t.ask}</h3>
                  {res === "ok" ? <p className="text-[15px] font-medium text-[#071D3D]">{t.ok}</p> : (
                    <>
                      <p className="text-[13px] text-soft">{t.askHint}</p>
                      <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} maxLength={500} placeholder={t.ph} className="field" />
                      <button disabled={res === "busy" || !msg.trim()} className="cbtn cbtn-sm disabled:opacity-60">{t.submit}</button>
                      {(res === "pending" || res === "limit" || res === "error") && <p role="alert" className="text-sm text-red-700">{t[res]}</p>}
                    </>
                  )}
                </form>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
