import { requireMe } from "@/lib/me";
import { getPortalLocale } from "@/lib/locale";
import { PageTitle } from "@/components/connect/ui";
import { Showcase, type ShowItem } from "@/components/connect/Showcase";

export default async function DirectoryPage() {
  const locale = await getPortalLocale();
  const { me, supabase } = await requireMe();
  const en = locale === "en";
  const { data, error } = me.status === "active" ? await supabase.rpc("member_showcase") : { data: null, error: null };
  const items = (data ?? []) as ShowItem[];
  return (
    <div className="space-y-6">
      <PageTitle sub={en ? "Browse member businesses across every tent." : "모든 텐트의 회원 사업을 둘러봅니다."}>{en ? "Member businesses" : "회원 사업 둘러보기"}</PageTitle>
      {me.status !== "active" || error
        ? <p className="text-soft">{en ? "Available once your membership is active." : "회원 승인 후 이용할 수 있습니다."}</p>
        : <Showcase items={items} locale={locale} />}
    </div>
  );
}
