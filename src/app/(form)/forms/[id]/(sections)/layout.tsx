import { WorkspaceShell } from "@/components/app-shell/workspace-shell";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { pausedNotice } from "@/domains/forms/staff-pause";
import { getFormPhoneSummary } from "@/domains/forms/queries";
import { canEdit } from "@/domains/workspaces";
import { FormPhoneBottom, FormPhoneTop } from "@/components/forms/form-phone-chrome";
import { EncryptionVault } from "@/components/encryption/vault";
import { readEncryptionSettings } from "@/domains/encryption/rules";
import { DEFAULT_RELOCK_MINUTES } from "@/domains/encryption/limits";

/** A form's Responses, Integrations, Settings and Share pages sit inside
 * the app frame (Part 5); only the builder is full-screen. A form that
 * Haikuform staff paused says so on each of them. */
export default async function FormSectionsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const [{ data: form }, summary] = await Promise.all([
    supabase
      .from("forms")
      .select("title, staff_paused_at, staff_pause_message, encryption")
      .eq("id", id)
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
    getFormPhoneSummary(supabase, id, workspace.id),
  ]);
  const encryption = readEncryptionSettings(form?.encryption);
  const notice = form?.staff_paused_at ? pausedNotice(form.staff_pause_message) : null;
  return (
    <WorkspaceShell
      phoneHeader={
        summary && (
          <FormPhoneTop formId={id} title={summary.title} state={summary.state} />
        )
      }
      phoneFooter={
        summary && (
          <FormPhoneBottom
            formId={id}
            responseCount={summary.responseCount}
            viewOnly={!canEdit(workspace.role)}
          />
        )
      }
    >
      {notice && (
        <div
          role="status"
          className="mx-4 mt-4 mb-2 rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-3 py-2.5 text-[13.5px] text-[var(--alert-warning-fg)] sm:mx-8"
        >
          {notice}
        </div>
      )}
      {/* Encrypted forms (P3 spec 38): the reader's unlocked key, kept in
          this tab while they move between the form's pages. */}
      <EncryptionVault
        formId={id}
        formTitle={form?.title ?? "This form"}
        myName={
          (user.user_metadata?.full_name as string | undefined) || user.email || "member"
        }
        active={encryption !== null}
        relockMinutes={encryption?.relockMinutes ?? DEFAULT_RELOCK_MINUTES}
      >
        {children}
      </EncryptionVault>
    </WorkspaceShell>
  );
}
