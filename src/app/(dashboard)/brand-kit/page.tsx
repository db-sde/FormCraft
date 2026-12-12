import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canAdmin } from "@/domains/workspaces";
import { listBrandKit } from "@/domains/brand-kit";
import { BrandKitView } from "@/components/brand-kit/brand-kit-view";

export const metadata: Metadata = { title: "Brand kit" };

/**
 * The shared brand kit (P1 spec 12, kit-01): an agency keeps its logos,
 * pictures, themes and templates here once and chooses which client
 * workspaces see each. Only an agency's own workspace has one.
 */
export default async function BrandKitPage() {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (workspace.kind !== "agency_home" || !workspace.agencyId) redirect("/dashboard");
  const [items, { data: clients }] = await Promise.all([
    listBrandKit(supabase, workspace.id),
    supabase
      .from("workspaces")
      .select("id, name")
      .eq("agency_id", workspace.agencyId)
      .eq("kind", "client")
      .is("archived_at", null)
      .order("name"),
  ]);
  return (
    <BrandKitView
      items={items}
      clients={clients ?? []}
      canManage={canAdmin(workspace.role) && !workspace.viaAgency}
    />
  );
}
