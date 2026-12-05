import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from "@/lib/i18n";

const YEAR = 60 * 60 * 24 * 365;

/**
 * 1) 공개 사이트: 한국어는 주소에 접두사가 없고(내부적으로 /ko 로 연결), 영어는 /en 으로 시작합니다.
 * 2) 회원 앱·관리자: 로그인 세션 갱신, 언어는 쿠키(wmto-locale)로 정합니다. 관리자는 항상 한국어.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ───── 회원 앱 · 관리자 · 인증 ─────
  if (pathname.startsWith("/admin") || pathname.startsWith("/connect") || pathname.startsWith("/auth")) {
    const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
    const locale: Locale = pathname.startsWith("/admin") ? "ko" : isLocale(cookieLocale) ? cookieLocale : defaultLocale;
    const headers = new Headers(request.headers);
    headers.set("x-locale", locale);
    let response = NextResponse.next({ request: { headers } });

    // 미리 불러오기(prefetch) 요청은 세션 갱신을 건너뛰어 서버 부담과 대기를 줄입니다. 실제 이동 때 갱신됩니다.
    if (pathname.startsWith("/auth") || request.headers.get("next-router-prefetch")) return response;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return response;
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers } });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    // 만료된 세션은 갱신하고, 유효한 세션은 서명만 확인합니다(인증 서버 왕복 없음).
    await supabase.auth.getClaims();
    return response;
  }

  // ───── 공개 사이트 ─────
  // 루트(/, /en)는 CBC 첫 화면, 선교 사역 소개(WMTO)는 /wmto(영어 /wmto/en) 아래에 있습니다.
  const first = pathname.split("/")[1];
  const SITE_PAGES = ["about", "mentor", "partner", "sponsor", "camp", "fund", "stories", "events", "apply"];
  // 예전 주소(/about, /en/about …)는 새 주소로 안내합니다.
  if (SITE_PAGES.includes(first) || (first === "en" && SITE_PAGES.includes(pathname.split("/")[2] ?? ""))) {
    const url = request.nextUrl.clone();
    url.pathname = "/wmto" + pathname;
    return NextResponse.redirect(url, 308);
  }
  if (first === "ko") {
    const url = request.nextUrl.clone();
    url.pathname = pathname.replace(/^\/ko/, "") || "/";
    return NextResponse.redirect(url, 308);
  }
  let isEn = first === "en";
  let internal: string; // 내부(앱 라우트) 경로
  if (first === "wmto") {
    const inner = pathname.slice("/wmto".length) || "/";
    isEn = inner === "/en" || inner.startsWith("/en/");
    internal = isEn ? inner : `/ko${inner === "/" ? "" : inner}`;
  } else if (pathname === "/" || pathname === "/en") {
    internal = `/cbc/${isEn ? "en" : "ko"}`;
  } else if (pathname === "/join" || pathname === "/en/join") {
    internal = `/cbc/${isEn ? "en" : "ko"}/join`;
  } else if (pathname === "/privacy" || pathname === "/en/privacy") {
    internal = `/cbc/${isEn ? "en" : "ko"}/privacy`;
  } else if (pathname === "/terms" || pathname === "/en/terms") {
    internal = `/cbc/${isEn ? "en" : "ko"}/terms`;
  } else {
    internal = isEn ? pathname : `/ko${pathname}`;
  }
  const headers = new Headers(request.headers);
  headers.set("x-locale", isEn ? "en" : "ko");
  const response = NextResponse.rewrite(new URL(internal + request.nextUrl.search, request.url), { request: { headers } });
  // 마지막으로 본 언어를 기억해 회원 앱 로그인 화면 등에서 이어 씁니다.
  const want: Locale = isEn ? "en" : "ko";
  if (request.cookies.get(LOCALE_COOKIE)?.value !== want) {
    response.cookies.set(LOCALE_COOKIE, want, { path: "/", maxAge: YEAR, sameSite: "lax" });
  }
  return response;
}

export const config = {
  // 정적 파일(확장자가 있는 주소), 내부 경로, API, 매니페스트는 제외
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
