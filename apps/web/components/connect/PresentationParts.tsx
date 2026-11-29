"use client";

import { useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";

type Labels = Record<string, string>;

/** 자료 열기 버튼: 서버에서 짧게 유효한 주소를 받아 새 탭으로 엽니다. */
export function OpenDeck({ id, open, label, className, errorText }: { id: string; open: (id: string) => Promise<string | null>; label: string; className?: string; errorText: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy} className={className} onClick={async () => {
      setBusy(true);
      try {
        const url = await open(id);
        if (url) window.open(url, "_blank", "noopener,noreferrer"); else alert(errorText);
      } catch { alert(errorText); } finally { setBusy(false); }
    }}>{label}</button>
  );
}

type Prepare = (name: string, size: number) => Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }>;
type Finish = (kind: "pitch" | "feature", title: string, description: string, path: string, name: string, type: string, size: number, eventId?: string) => Promise<{ ok: boolean; error?: string }>;

/** 자료 올리기: 파일은 브라우저가 저장소로 직접 올리고(25MB까지), 서버는 주소 발급과 등록만 합니다. */
export function PresentationUploader({ prepare, finish, labels, errors, disabled, events, defaultEvent, defaultKind }: { prepare: Prepare; finish: Finish; labels: Labels; errors: Labels; disabled?: boolean; events?: { id: string; label: string }[]; defaultEvent?: string; defaultKind?: "pitch" | "feature" }) {
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [kindSel, setKindSel] = useState<"pitch" | "feature">(defaultKind ?? "pitch");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const file = fd.get("file");
    const title = String(fd.get("title") ?? "").trim();
    const kind = fd.get("kind") === "feature" ? "feature" : "pitch";
    if (!(file instanceof File) || file.size === 0) { setMsg(errors.type); return; }
    if (!title) { setMsg(errors.title); return; }
    setBusy(true); setMsg(null);
    try {
      const p = await prepare(file.name, file.size);
      if (!p.ok) { setMsg(errors[p.error] ?? errors.generic); return; }
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
      const up = await sb.storage.from("wmto-slides").uploadToSignedUrl(p.path, p.token, file, { contentType: file.type || undefined });
      if (up.error) { setMsg(errors.generic); return; }
      const f = await finish(kind, title, String(fd.get("description") ?? ""), p.path, file.name, file.type, file.size, kind === "feature" ? String(fd.get("event") ?? "") || undefined : undefined);
      if (!f.ok) { setMsg(errors[f.error ?? "generic"] ?? errors.generic); return; }
      form.current?.reset(); setFileName("");
    } catch { setMsg(errors.generic); } finally { setBusy(false); }
  }

  const input = "field";
  return (
    <form ref={form} onSubmit={submit} data-demo-allow className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[11rem_1fr]">
        <label className="block"><span className="mb-1.5 block text-sm font-medium">{labels.kind}</span>
          <select name="kind" className={input} value={kindSel} onChange={(e) => setKindSel(e.target.value === "feature" ? "feature" : "pitch")}><option value="pitch">{labels.pitch}</option><option value="feature">{labels.feature}</option></select></label>
        <label className="block"><span className="mb-1.5 block text-sm font-medium">{labels.titleLabel}</span><input name="title" maxLength={120} className={input} /></label>
      </div>
      {kindSel === "feature" && events && events.length > 0 && (
        <label className="block"><span className="mb-1.5 block text-sm font-medium">{labels.event}</span>
          <select name="event" className={input} defaultValue={defaultEvent ?? events[0].id}>{events.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}<option value="">{labels.eventNone}</option></select></label>
      )}
      <label className="block"><span className="mb-1.5 block text-sm font-medium">{labels.descLabel}</span><input name="description" maxLength={600} className={input} /></label>
      <label className="flex flex-wrap items-center gap-3 rounded-2xl bg-tint p-3 text-sm">
        <span className="rounded-full bg-white px-4 py-2 font-medium text-accent ring-1 ring-black/10">{labels.file}</span>
        <span className="min-w-0 truncate text-soft">{fileName || labels.fileHint}</span>
        <input name="file" type="file" accept=".pdf,.ppt,.pptx,.png,.jpg,.jpeg,.webp" className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
      </label>
      {msg && <p role="alert" className="rounded-xl bg-[#fdf1ee] px-4 py-2.5 text-sm text-[#8a2f1a]">{msg}</p>}
      <button disabled={busy || disabled} className="cbtn">{busy ? labels.uploading : labels.upload}</button>
    </form>
  );
}
