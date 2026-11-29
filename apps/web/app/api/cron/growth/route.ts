import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * 매주 월요일 00:00(한국시간) 성장 점수를 확정해 저장합니다(Vercel Cron, 일요일 15:00 UTC).
 * CRON_SECRET이 없으면 아무것도 하지 않습니다.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await createSupabaseAdminClient().rpc("snapshot_growth");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, members: data });
}
