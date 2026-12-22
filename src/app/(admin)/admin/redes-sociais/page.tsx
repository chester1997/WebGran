import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { getPlans } from "@/lib/plans/plan-catalog";
import { appUrl } from "@/lib/social/networks";
import { socialConfigForAdmin } from "@/lib/social/settings";
import SocialAdminClient from "./SocialAdminClient";

export const metadata = { title: "Redes sociais | WebGran Admin", robots: { index: false, follow: false } };

export default async function AdminSocialPage() {
  await connection();
  const user = await requireAdmin();
  if (!isOwnerUser(user)) redirect("/admin");
  const [config, plans] = await Promise.all([socialConfigForAdmin(), getPlans().catch(() => [])]);
  return <SocialAdminClient config={config} plans={[{ id: "free", name: "Free" }, ...plans.map((p) => ({ id: p.id, name: p.name }))]} site={appUrl()} />;
}
