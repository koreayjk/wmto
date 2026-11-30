"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavIcon } from "./icons";

export type SideGroup = { title?: string; items: { href: string; label: string }[] };

/** 큰 화면의 왼쪽 메뉴. 아주 가는 선 아이콘과 부드러운 알약형 선택 표시. */
export function Sidebar({ groups, footer }: { groups: SideGroup[]; footer?: React.ReactNode }) {
  const path = usePathname();
  return (
    <nav aria-label="Connect" className="flex min-h-full flex-col gap-6">
      <div className="space-y-6">
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.title && <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.08em] text-ink/40">{g.title}</p>}
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const active = i.href === "/connect" ? path === i.href : path.startsWith(i.href);
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-2 py-2 text-[15px] transition-colors ${
                      active ? "font-semibold text-ink" : "font-medium text-ink/55 hover:text-ink"
                    }`}
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${active ? "bg-white text-ink shadow-[0_0_0_1px_rgba(22,24,29,0.12)]" : ""}`}><NavIcon href={i.href} /></span>
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      </div>
      {footer && <div className="mt-auto space-y-3 pt-4">{footer}</div>}
    </nav>
  );
}
