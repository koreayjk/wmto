"use server";

import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/me";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const SLIDE_BUCKET = "wmto-slides";
const MAX_BYTES = 25 * 1024 * 1024;
const EXT = ["pdf", "ppt", "pptx", "png", "jpg", "jpeg", "webp"];

type Prepared = { ok: true; path: string; token: string } | { ok: false; error: "type" | "size" | "demo" | "generic" };

/** 1단계: 브라우저가 저장소에 직접 올릴 수 있도록, 짧게 유효한 업로드 주소(토큰)를 만들어 줍니다. */
export async function prepareUpload(fileName: string, fileSize: number): Promise<Prepared> {
  const r = await requireMe();
  if (r.demo || r.viewAs) return { ok: false, error: "demo" };
  if (r.me.role !== "mentor") return { ok: false, error: "generic" };
  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  if (!EXT.includes(ext)) return { ok: false, error: "type" };
  if (!(fileSize > 0) || fileSize > MAX_BYTES) return { ok: false, error: "size" };
  const path = `${r.me.id}/${Date.now()}.${ext}`;
  const { data, error } = await createSupabaseAdminClient().storage.from(SLIDE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) { console.error("slide upload url failed", error?.message); return { ok: false, error: "generic" }; }
  return { ok: true, path, token: data.token };
}

/** 2단계: 올린 파일을 내 자료로 등록합니다. */
export async function finishUpload(kind: "pitch" | "feature", title: string, description: string, path: string, fileName: string, fileType: string, fileSize: number, eventId?: string): Promise<{ ok: boolean; error?: "title" | "generic" | "demo" }> {
  const r = await requireMe();
  if (r.demo || r.viewAs) return { ok: false, error: "demo" };
  if (!title.trim()) return { ok: false, error: "title" };
  const { error } = await r.supabase.rpc("register_presentation", { p_kind: kind, p_title: title, p_description: description, p_path: path, p_name: fileName, p_type: fileType, p_size: fileSize, p_event: kind === "feature" && /^[0-9a-f-]{36}$/i.test(eventId ?? "") ? eventId : null });
  if (error) {
    console.error("register_presentation", error.message);
    await createSupabaseAdminClient().storage.from(SLIDE_BUCKET).remove([path]);
    return { ok: false, error: "generic" };
  }
  revalidatePath("/connect/presentations");
  revalidatePath("/connect/meeting/[id]", "page");
  return { ok: true };
}

export async function removePresentation(fd: FormData) {
  const r = await requireMe();
  if (r.demo || r.viewAs) return;
  const { data } = await r.supabase.rpc("delete_presentation", { p_id: String(fd.get("id") ?? "") });
  if (typeof data === "string" && !data.startsWith("/demo/")) await createSupabaseAdminClient().storage.from(SLIDE_BUCKET).remove([data]);
  revalidatePath("/connect/presentations");
}

/** 자료 열기: 같은 텐트 회원인지 DB 가 확인한 뒤, 10분 동안만 유효한 주소를 돌려줍니다. */
export async function openPresentation(id: string): Promise<string | null> {
  const r = await requireMe();
  const { data: path, error } = await r.supabase.rpc("presentation_access", { p_id: id });
  if (error || typeof path !== "string") return null;
  if (path.startsWith("/demo/")) return path; // 데모 자료는 공개 폴더의 정적 파일
  const { data } = await createSupabaseAdminClient().storage.from(SLIDE_BUCKET).createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

export async function autoAssignSpeakers(fd: FormData) {
  const r = await requireMe();
  if (r.demo || r.viewAs) return;
  await r.supabase.rpc("auto_featured", { p_chapter: String(fd.get("chapter") ?? ""), p_weeks: 8 });
  revalidatePath("/connect/presentations");
}
