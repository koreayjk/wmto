import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "@/app/globals.css";
import { cbcCopy, isCbcLocale } from "@/lib/cbc-copy";

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isCbcLocale(locale)) return {};
  const c = cbcCopy[locale].meta;
  // 카톡·SNS 미리보기는 한국어/영어 주소 모두 영어로 보여 줍니다(검색 결과 제목·설명은 각 언어 그대로).
  const o = cbcCopy.en.meta;
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: c.title, description: c.description,
    alternates: { canonical: locale === "en" ? "/en" : "/", languages: { ko: "/", en: "/en" } },
    openGraph: { title: o.title, description: o.description, locale: locale === "en" ? "en_US" : "ko_KR", type: "website", images: [{ url: "/brand/og-cbc-en.png", width: 1200, height: 630, alt: o.title }], siteName: "CBC" },
    twitter: { card: "summary_large_image", title: o.title, description: o.description, images: ["/brand/og-cbc-en.png"] },
  };
}

export default async function CbcLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isCbcLocale(locale)) notFound();
  return (
    <html lang={locale}>
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
