import Link from "next/link";
import { requireMe, hasMission } from "@/lib/me";
import { getMessages } from "@/lib/i18n";
import { getPortalLocale } from "@/lib/locale";
import { PageTitle } from "@/components/connect/ui";

export default async function More() {
  const locale = await getPortalLocale();
  const { me, demo } = await requireMe();
  const m = getMessages(locale).connect.more;
  const it = m.items;
  const links: { href: string; name: string; text: string }[] = [{ href: "/connect/tent", name: getMessages(locale).connect.tent.title, text: getMessages(locale).connect.tent.sub }];
  links.unshift({ href: "/connect/notifications", name: getMessages(locale).connect.notifications.nav, text: getMessages(locale).connect.notifications.title });
  if (me.role === "partner") links.push({ href: "/connect/matching", ...it.matching }, { href: "/connect/thanks", ...it.thanks });
  if (me.role === "mentor") links.push({ href: "/connect/one-to-one", name: getMessages(locale).connect.oneToOne.nav, text: getMessages(locale).connect.oneToOne.title }, { href: "/connect/visitors", name: getMessages(locale).connect.visitors.nav, text: getMessages(locale).connect.visitors.title }, ...(hasMission(me) ? [{ href: "/connect/matching", ...it.requests }] : demo ? [] : [{ href: "/connect/mission", name: getMessages(locale).connect.mission.nav, text: getMessages(locale).connect.mission.title }]), { href: "/connect/referrals", ...it.referrals }, ...(hasMission(me) ? [{ href: "/connect/thanks", ...it.thanks }] : []));
  if (me.role === "sponsor") {
    const sp = getMessages(locale).connect.sponsor;
    links.push({ href: "/connect/giving", name: sp.navGiving, text: sp.giving.sub }, { href: "/connect/news", name: sp.navNews, text: sp.news.sub }, { href: "/connect/fund", name: sp.navFund, text: sp.fund.sub });
  }
  if (me.role === "mentor" && hasMission(me)) {
    const sp = getMessages(locale).connect.sponsor;
    links.push({ href: "/connect/fund", name: sp.navFund, text: sp.fund.sub });
  }
  links.push({ href: "/connect/academy", ...it.academy });
  if (me.role === "mentor" || me.role === "partner") links.push({ href: "/connect/growth", ...it.growth });
  if (me.role === "mentor") links.push({ href: "/connect/presentations", name: getMessages(locale).connect.presentations.nav, text: getMessages(locale).connect.presentations.title });
  if (me.role === "mentor") links.push({ href: "/connect/circles", name: getMessages(locale).connect.circles.nav, text: getMessages(locale).connect.circles.title });
  if (me.role === "mentor") links.push({ href: "/connect/testimonials", name: getMessages(locale).connect.testimonials.nav, text: getMessages(locale).connect.testimonials.title });
  if (me.role === "mentor") links.push({ href: "/connect/records", name: getMessages(locale).connect.records.nav, text: getMessages(locale).connect.records.title });
  links.push({ href: "/connect/profile", ...it.profile }, { href: "/connect/privacy", name: getMessages(locale).connect.privacy.nav, text: getMessages(locale).connect.privacy.title });
  return (
    <div className="space-y-4">
      <PageTitle eyebrow="More">{m.title}</PageTitle>
      <ul className="divide-y divide-black/[0.06]">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex items-center justify-between gap-4 py-5">
              <span>
                <span className="block font-display text-lg font-semibold">{l.name}</span>
                <span className="text-sm text-soft">{l.text}</span>
              </span>
              <span aria-hidden className="text-clay">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
