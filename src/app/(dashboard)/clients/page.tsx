import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAdmin } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing";
import { CLIENT_WORKSPACE_ADDON } from "@/domains/billing/catalog";
import {
  agencyClients,
  agencyOf,
  agencySlots,
  DELETE_AFTER_ARCHIVED_DAYS,
  workspaceColour,
  workspaceInitials,
} from "@/domains/agencies";
import { relative } from "@/lib/admin/format";
import { Button } from "@/components/ui/button";
import {
  ClientsView,
  type ClientCard,
  type TeamPerson,
} from "@/components/agency/clients-view";
import { formatDateTime } from "@/lib/time/format";
import { getViewer } from "@/lib/time/viewer-server";

export const metadata: Metadata = { title: "Clients" };

/** Clients (P1 spec 1, screen agency-01): an agency's client workspaces,
 * its shared limits and the slots it pays for. */
export default async function ClientsPage() {
  const { workspace, workspaces, user } = await getCurrentWorkspace();
  const admin = createAdminClient();
  const found = await agencyOf(admin, workspace.id);

  if (!found || found.agency.status !== "active" || found.kind !== "agency_home") {
    const home =
      found?.agency.status === "active"
        ? workspaces.find((w) => w.id === found.agency.homeWorkspaceId)
        : undefined;
    return (
      <div className="flex max-w-[620px] flex-col gap-4">
        <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.015em] sm:text-[48px]">
          Clients
        </h1>
        {found?.agency.status === "active" ? (
          <p className="text-[15px] leading-normal">
            Clients are managed from{" "}
            {home ? <b>{home.name}</b> : "the agency's own workspace"}. Switch to it from
            the workspace menu.
          </p>
        ) : (
          <>
            <p className="text-[15px] leading-normal">
              Run forms for your clients from one login and one bill. Each client gets its
              own workspace, with its own forms, responses, branding and domain, and can
              sign in to see only theirs. Client workspaces come with the Agency plan: 10
              included, more at ${CLIENT_WORKSPACE_ADDON.usd} or ₹
              {CLIENT_WORKSPACE_ADDON.inr} a month each.
            </p>
            {canAdmin(workspace.role) && (
              <Button asChild className="self-start">
                <Link href="/settings?tab=plan&plan=agency#upgrade">
                  Upgrade to Agency
                </Link>
              </Button>
            )}
          </>
        )}
      </div>
    );
  }

  const { agency } = found;
  const isAdmin = canAdmin(workspace.role);
  const [rows, slots, plan, handovers, themes, forms, team, access, owned] =
    await Promise.all([
      agencyClients(admin, agency.id),
      agencySlots(admin, agency.id),
      getWorkspacePlan(admin, workspace.id),
      admin
        .from("workspace_handovers")
        .select("workspace_id, to_email, expires_at")
        .eq("agency_id", agency.id)
        .eq("status", "pending"),
      admin
        .from("brand_themes")
        .select("id, name")
        .eq("workspace_id", workspace.id)
        .order("updated_at", { ascending: false }),
      admin
        .from("forms")
        .select("id, title")
        .eq("workspace_id", workspace.id)
        .is("deleted_at", null)
        .is("archived_at", null)
        .order("updated_at", { ascending: false })
        .limit(100),
      admin
        .from("workspace_members")
        .select("user_id, role, profiles(full_name, email)")
        .eq("workspace_id", workspace.id)
        .order("created_at", { ascending: true }),
      admin
        .from("agency_members")
        .select("user_id, all_clients, default_workspace_role")
        .eq("agency_id", agency.id),
      admin
        .from("workspaces")
        .select("id, name, plan_id")
        .eq("owner_id", user.id)
        .eq("kind", "standard")
        .neq("plan_id", "enterprise"),
    ]);
  const { data: chosen } = await admin
    .from("agency_member_workspaces")
    .select("user_id, workspace_id")
    .eq("agency_id", agency.id);

  const cards = toCards(rows, handovers.data ?? [], await getViewer());

  const accessBy = new Map((access.data ?? []).map((a) => [a.user_id, a]));
  const people: TeamPerson[] = (team.data ?? []).map((m) => {
    const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
    const a = accessBy.get(m.user_id);
    return {
      userId: m.user_id,
      name: profile?.full_name || profile?.email || "",
      email: profile?.email ?? "",
      homeRole: m.role,
      // Owner and admins are admins everywhere; others default to all
      // clients as editors until someone narrows it.
      everywhere: m.role === "owner" || m.role === "admin",
      allClients: a?.all_clients ?? true,
      role: (a?.default_workspace_role ?? "editor") as TeamPerson["role"],
      clientIds: (chosen ?? [])
        .filter((c) => c.user_id === m.user_id)
        .map((c) => c.workspace_id),
    };
  });

  const e = plan.entitlements;
  return (
    <ClientsView
      agencyName={agency.name}
      supportEmail={agency.supportEmail}
      isAdmin={isAdmin}
      slots={slots}
      addon={CLIENT_WORKSPACE_ADDON}
      limits={{
        responses: e.responses_per_month,
        storageMb: e.storage_mb,
        emails: e.emails_per_month,
        aiCredits: e.ai_credits_per_month,
      }}
      clients={cards}
      themes={(themes.data ?? []).map((t) => ({ id: t.id, name: t.name }))}
      forms={(forms.data ?? []).map((f) => ({ id: f.id, title: f.title }))}
      team={people}
      attachable={(owned.data ?? [])
        .filter((w) => w.id !== workspace.id)
        .map((w) => ({ id: w.id, name: w.name, planId: w.plan_id }))}
    />
  );
}

/** The table's rows, with times worked out once per request. */
function toCards(
  rows: Awaited<ReturnType<typeof agencyClients>>,
  handovers: { workspace_id: string; to_email: string }[],
  viewer: { timeZone: string; locale: string },
): ClientCard[] {
  const now = Date.now();
  const pending = new Map(handovers.map((h) => [h.workspace_id, h]));
  const day = 86_400_000;
  return rows.map((r) => {
    const archivedAt = r.archivedAt ? new Date(r.archivedAt).getTime() : null;
    return {
      id: r.workspaceId,
      name: r.name,
      kind: r.kind === "agency_home" ? "home" : "client",
      initials: workspaceInitials(r.name),
      colour: workspaceColour(r.workspaceId),
      forms: r.forms,
      responses: r.responses,
      emails: r.emails,
      aiCredits: r.aiCredits,
      storageBytes: r.storageBytes,
      customDomain: r.customDomain,
      lastActivity: r.lastActivity ? relative(r.lastActivity, now) : null,
      archived: archivedAt !== null,
      canDelete:
        archivedAt !== null && now - archivedAt >= DELETE_AFTER_ARCHIVED_DAYS * day,
      deletableOn:
        archivedAt !== null
          ? formatDateTime(archivedAt + DELETE_AFTER_ARCHIVED_DAYS * day, {
              ...viewer,
              style: "date",
            })
          : null,
      handoverTo: pending.get(r.workspaceId)?.to_email ?? null,
    };
  });
}
