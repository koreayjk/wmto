/** Zoom Server-to-Server OAuth 연동. 환경변수가 없으면 모든 함수가 '설정 필요' 상태로 동작합니다. */
const BASE = "https://api.zoom.us/v2";

export const zoomConfigured = () => !!(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);

let cached: { token: string; exp: number } | null = null;

async function token(): Promise<string> {
  if (cached && cached.exp > Date.now() + 30_000) return cached.token;
  const basic = Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(process.env.ZOOM_ACCOUNT_ID ?? "")}`, {
    method: "POST", headers: { Authorization: `Basic ${basic}` }, cache: "no-store",
  });
  if (!res.ok) throw new Error(`zoom token ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  if (!res.ok) throw new Error(`zoom ${path} ${res.status}`);
  return (await res.json()) as T;
}

/** 줌 회의를 만들고 참가 링크와 번호를 돌려줍니다. */
export async function createZoomMeeting(o: { topic: string; startAt: string; minutes: number; hostEmail?: string | null }): Promise<{ id: string; joinUrl: string }> {
  const m = await api<{ id: number; join_url: string }>(`/users/${o.hostEmail ? encodeURIComponent(o.hostEmail) : "me"}/meetings`, {
    method: "POST",
    body: JSON.stringify({ topic: o.topic, type: 2, start_time: o.startAt, duration: Math.max(15, Math.min(480, o.minutes)), timezone: "Asia/Seoul",
      settings: { join_before_host: true, waiting_room: false, mute_upon_entry: true, approval_type: 2 } }),
  });
  return { id: String(m.id), joinUrl: m.join_url };
}

export type ZoomParticipant = { name: string; email: string };

/** 끝난 회의의 참가자(중복 제거). 이메일이 비어 있을 수 있습니다. */
export async function zoomParticipants(meetingId: string): Promise<ZoomParticipant[]> {
  const out = new Map<string, ZoomParticipant>();
  let next = "";
  for (let i = 0; i < 10; i++) {
    const r = await api<{ participants?: { name?: string; user_email?: string }[]; next_page_token?: string }>(
      `/past_meetings/${encodeURIComponent(meetingId)}/participants?page_size=300${next ? `&next_page_token=${encodeURIComponent(next)}` : ""}`);
    for (const p of r.participants ?? []) {
      const email = (p.user_email ?? "").trim().toLowerCase();
      const name = (p.name ?? "").trim();
      out.set(email || name, { name, email });
    }
    if (!r.next_page_token) break;
    next = r.next_page_token;
  }
  return [...out.values()];
}
