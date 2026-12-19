import Link from "next/link";
import { Pix } from "@/components/Pix";
import type { ReactNode } from "react";
import { oauth } from "@/app/(portal)/connect/login/actions";
import { enabledProviders } from "@/lib/auth-providers";

export function AuthCard({ title, sub, children, footer }: { title: string; sub?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="cbc-scope mx-auto max-w-md pt-6 md:pt-12">
      <div aria-hidden className="relative mb-4 h-32 overflow-hidden rounded-3xl md:h-40">
        <Pix n={10} pos="50% 45%" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#071D3D]/50 to-transparent" />
      </div>
      <div className="cbezel c-rise"><div className="cbezel-in p-7 md:p-9">
        <h1 className="display text-[2rem]">{title}</h1>
        {sub && <p className="mt-3 text-soft">{sub}</p>}
        <div className="mt-8">{children}</div>
      </div></div>
      {footer && <div className="mt-8 space-y-3 px-2 text-center text-sm text-soft">{footer}</div>}
    </div>
  );
}

const G = (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.5z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 010-9.4l-7.9-6.1a24 24 0 000 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
);
const A = (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden fill="currentColor"><path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.9-.8-3.1-.8-1.6 0-3.1.9-3.9 2.4-1.7 2.9-.4 7.2 1.2 9.6.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.1.7 1.3 0 2.1-1.2 2.9-2.3.9-1.3 1.3-2.6 1.3-2.7 0 0-2.7-1-2.7-4.1zM14 5.7c.6-.8 1.1-1.8 1-2.9-1 0-2.1.6-2.8 1.4-.6.7-1.1 1.8-1 2.8 1.1.1 2.2-.5 2.8-1.3z"/></svg>
);

/** 구글·애플 버튼. 켜 둔 제공자(AUTH_PROVIDERS)만 보입니다. */
export function SocialButtons({ google, apple, or, note }: { google: string; apple: string; or: string; note: string }) {
  const on = enabledProviders();
  if (!on.length) return null;
  return (
    <div>
      <div className="space-y-3">
        {on.map((p) => (
          <form key={p} action={oauth}>
            <input type="hidden" name="provider" value={p} />
            <button className="flex w-full items-center justify-center gap-3 rounded-full border border-black/15 bg-white px-5 py-3 text-[15px] font-medium transition-colors hover:bg-black/[0.03]">
              {p === "google" ? G : A}{p === "google" ? google : apple}
            </button>
          </form>
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-soft">{note}</p>
      <p className="my-6 flex items-center gap-3 text-xs text-soft"><span className="h-px flex-1 bg-black/10" />{or}<span className="h-px flex-1 bg-black/10" /></p>
    </div>
  );
}

export const AuthLink = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="font-medium text-accent underline">{children}</Link>;
