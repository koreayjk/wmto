import { pic } from "@/lib/gallery";

/** 부모를 가득 채우는 사진(부모: relative + overflow-hidden). 작은 화면엔 작은 파일을 보냅니다. */
export function Pix({ n, en, priority = false, pos = "50% 50%", alt, className = "" }: { n: number; en?: boolean; priority?: boolean; pos?: string; alt?: string; className?: string }) {
  const p = pic(n, en);
  const a = alt ?? p.alt;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={p.src}
      srcSet={`${p.sm} 720w, ${p.src} 1800w`}
      sizes="(min-width: 1024px) 1100px, 100vw"
      alt={a}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      {...(priority ? { fetchPriority: "high" as const } : {})}
      style={{ objectPosition: pos }}
      className={`absolute inset-0 h-full w-full object-cover ${className}`}
    />
  );
}
