import { WorkspaceShell } from "@/components/app-shell/workspace-shell";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { pausedNotice } from "@/domains/forms/staff-pause";
import { getFormPhoneSummary } from "@/domains/forms/queries";
import { canEdit } from "@/domains/workspaces";
import { FormPhoneBottom, FormPhoneTop } from "@/components/forms/form-phone-chrome";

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
  const { supabase, workspace } = await getCurrentWorkspace();
  const [{ data: form }, summary] = await Promise.all([
    supabase
      .from("forms")
      .select("staff_paused_at, staff_pause_message")
      .eq("id", id)
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
    getFormPhoneSummary(supabase, id, workspace.id),
  ]);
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
      {children}
    </WorkspaceShell>
  );
}
