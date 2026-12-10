/** 화면에 버튼을 보여 줄 소셜 로그인. Supabase 에서 제공자를 켠 뒤 환경변수 AUTH_PROVIDERS=google,apple 로 알려 줍니다. */
export const enabledProviders = (): ("google" | "apple")[] =>
  (process.env.AUTH_PROVIDERS ?? "").split(",").map((s) => s.trim()).filter((s): s is "google" | "apple" => s === "google" || s === "apple");
