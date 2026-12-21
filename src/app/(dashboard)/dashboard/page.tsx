import type { Metadata } from "next";
import { workspaceProductBrand } from "@/lib/white-label/workspace-brand";
import { titleWithWorkspace } from "@/domains/white-label/names";
import { WaitingForYou } from "./waiting-for-you";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import Link from "next/link";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { Plus } from "lucide-react";
import { listFolders, listFormsForWorkspace } from "@/domains/forms";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createFormAction } from "../actions";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { FormsBrowser } from "@/components/dashboard/forms-browser";
import { OnboardingDialog } from "@/components/dashboard/onboarding-dialog";
import { getUsage, getWorkspacePlan, usageWarnings } from "@/domains/billing";
import { canEdit, canAdmin } from "@/domains/workspaces";
import { formsWithEmailWarning } from "@/domains/notifications";
import { referralsFor } from "@/domains/flywheel/server";
import { ReferralsNote } from "@/components/dashboard/referrals-note";

export async function generateMetadata(): Promise<Metadata> {
  const [{ workspace }, brand] = await Promise.all([
    getCurrentWorkspace(),
    workspaceProductBrand(),
  ]);
  // The layout adds the product name; a white-label product named after
  // the workspace would say it twice (retest N-9).
  return {
    title: titleWithWorkspace("Forms", workspace.name, brand?.name),
  };
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string }>;
}) {
  const archivedView = (await searchParams).archived === "1";
  const { supabase, workspace, user, workspaces } = await getCurrentWorkspace();
  // Move to workspace… (P1 spec 12): an admin here and in another of
  // the agency's workspaces.
  const canMoveForms =
    Boolean(workspace.agencyId) &&
    canAdmin(workspace.role) &&
    !workspace.archived &&
    workspaces.some(
      (w) =>
        w.id !== workspace.id &&
        w.agencyId === workspace.agencyId &&
        w.kind !== "standard" &&
        !w.archived &&
        canAdmin(w.role),
    );
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [listed, plan, usage, folders, referrals] = await Promise.all([
    listFormsForWorkspace(supabase, workspace.id, { archived: archivedView }),
    getWorkspacePlan(supabase, workspace.id),
    getUsage(supabase, workspace.id),
    listFolders(supabase, workspace.id),
    // People this workspace's forms brought this month (growth flywheel).
    archivedView
      ? null
      : referralsFor(supabase, workspace.id, monthStart).catch(() => null),
  ]);
  // A coral dot on forms whose notification emails stopped going.
  const warned = archivedView
    ? new Set<string>()
    : await formsWithEmailWarning(
        supabase,
        listed.map((f) => f.id),
      ).catch(() => new Set<string>());
  const forms = listed.map((f) => (warned.has(f.id) ? { ...f, emailWarning: true } : f));

  if (archivedView) {
    return (
      <div className="flex flex-col gap-4">
        <RefreshOnFocus />
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="font-heading text-[32px] leading-none font-bold tracking-[-0.015em]">
            Archived forms
          </h1>
          <Link href="/dashboard" className="text-sm font-semibold underline">
            Back to forms
          </Link>
        </div>
        <p className="text-muted-foreground text-sm">
          Archived forms are unpublished, and their links say they&apos;re no longer
          available. Responses, files and settings are kept and can still be read and
          exported. Restore a form to bring it back as it was, then publish it again.
        </p>
        {forms.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nothing archived.</p>
        ) : (
          <FormsBrowser
            forms={forms}
            workspaceName={workspace.name}
            canEdit={canEdit(workspace.role)}
            folders={folders}
            currentUserId={user.id}
            // The same plan rule as the main list (bug list HF-78: folders
            // showed here on plans without them, and nowhere else).
            folderLock={plan.entitlements.folders ? null : notOnPlanMessage("folders")}
            archivedView
          />
        )}
      </div>
    );
  }

  if (forms.length === 0) {
    const fullName = (user.user_metadata?.full_name as string | undefined) ?? "";
    return (
      <div className="flex min-h-[calc(100dvh-5rem)] flex-col gap-[22px]">
        <WaitingForYou email={user.email} />
        <div>
          <div className="text-muted-foreground text-[13px] sm:text-[15px]">
            0 forms in {workspace.name}
          </div>
          <h1 className="font-heading mt-2 text-[38px] leading-none font-bold tracking-[-0.015em] sm:text-[56px] sm:tracking-[-0.015em]">
            Forms
          </h1>
        </div>
        <div className="border-ink bg-card grid flex-1 place-items-center rounded-xl border border-dashed px-6 py-14">
          <div className="flex max-w-[440px] flex-col items-center gap-3.5 text-center">
            <div aria-hidden className="relative mb-1.5 h-[110px] w-[150px]">
              <div className="border-ink absolute top-3 left-2.5 h-20 w-24 rounded-lg border bg-[var(--qt-text-bg)]" />
              <div className="border-ink bg-primary shadow-card absolute top-1 left-11 grid h-20 w-24 place-items-center rounded-lg border">
                <Plus className="size-[30px] text-[#17181c]" />
              </div>
            </div>
            <h2 className="font-heading text-[30px] leading-[1.1] font-bold tracking-[-0.02em]">
              No forms yet
            </h2>
            <p className="text-muted-foreground text-[15.5px] leading-[1.55] text-pretty">
              Your first one takes about two minutes. Start with a blank form, or borrow
              one of our templates and make it yours.
            </p>
            <div className="mt-1.5 flex flex-wrap justify-center gap-3">
              <form action={createFormAction}>
                <SubmitButton
                  size="auth"
                  className="shadow-card px-5 text-[15px]"
                  icon={<Plus />}
                  pendingLabel="Creating…"
                >
                  Start from scratch
                </SubmitButton>
              </form>
              <Button
                asChild
                size="auth"
                variant="outline"
                className="px-5 text-[15px] font-semibold"
              >
                <Link href="/templates">Browse templates</Link>
              </Button>
            </div>
          </div>
        </div>
        <OnboardingDialog firstName={fullName.trim().split(/\s+/)[0] ?? ""} />
      </div>
    );
  }

  const warnings = usageWarnings(usage, plan.entitlements);
  // The workspace's own mail server isn't sending (P3 spec 39). Admins
  // only: the settings row isn't readable by others.
  const { data: smtp } = canAdmin(workspace.role)
    ? await supabase
        .from("smtp_settings")
        .select("enabled, state, host")
        .eq("workspace_id", workspace.id)
        .maybeSingle()
    : { data: null };

  return (
    <>
      <WaitingForYou email={user.email} />
      {warnings.length > 0 && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3.5 py-2.5 text-[13.5px] text-[var(--alert-error-fg)]"
        >
          <span className="flex-1">{warnings.map((w) => w.message).join(" ")}</span>
          <Link
            href="/settings?tab=plan"
            className="font-semibold underline underline-offset-2"
          >
            See your plan
          </Link>
        </div>
      )}
      {smtp?.enabled && smtp.state === "failing" && (
        <div
          role="alert"
          data-testid="smtp-failing-banner"
          className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3.5 py-2.5 text-[13.5px] text-[var(--alert-error-fg)]"
        >
          <span className="flex-1">
            Your mail server ({smtp.host}) isn&apos;t sending. Emails follow your fallback
            rule until it works again.
          </span>
          <Link
            href="/settings?tab=email"
            className="font-semibold underline underline-offset-2"
          >
            Fix SMTP settings
          </Link>
        </div>
      )}
      <RefreshOnFocus />
      {referrals && <ReferralsNote referrals={referrals} />}
      <FormsBrowser
        forms={forms}
        workspaceName={workspace.name}
        canEdit={canEdit(workspace.role)}
        folders={folders}
        currentUserId={user.id}
        canMoveForms={canMoveForms}
        folderLock={plan.entitlements.folders ? null : notOnPlanMessage("folders")}
        usage={{
          planName: plan.planName,
          used: usage.completedResponses,
          limit: plan.entitlements.responses_per_month,
        }}
        aiLocked={!plan.entitlements.ai_form_tools}
      />
      <p className="mt-6 text-sm max-md:mt-0 max-md:mb-20">
        <Link href="/dashboard?archived=1" className="text-muted-foreground underline">
          Archived forms
        </Link>
      </p>
    </>
  );
}
