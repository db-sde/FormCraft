import Link from "next/link";
import type { AuditRecord } from "@/domains/audit";
import { SettingsSection } from "@/components/dashboard/account-settings";

/** An action with no label yet reads as words, never its raw key
 * ("response.answer_corrected", QA FC24-21). */
function readable(action: string): string {
  return action.replace(/[._]+/g, " ").trim();
}

const LABEL: Record<string, string> = {
  "form.published": "Published a form",
  "form.unpublished": "Unpublished a form",
  "form.deleted": "Deleted a form",
  "form.archived": "Archived a form",
  "form.restored": "Restored an archived form",
  "form.seo_changed": "Changed a form's link preview",
  "brand_theme.saved": "Saved a brand theme",
  "brand_theme.deleted": "Deleted a brand theme",
  "brand_kit.file_added": "Added a picture to the brand kit",
  "brand_kit.file_removed": "Removed a picture from the brand kit",
  "brand_kit.file_replaced": "Replaced a brand kit file everywhere",
  "brand_kit.shared": "Changed who sees a brand kit item",
  "form.moved": "Moved a form between workspaces",
  "email_template.saved": "Saved an email template",
  "email_template.reset": "Reset an email template",
  "billing.checkout_started": "Started checkout",
  "billing.subscription_changed": "Plan changed by billing",
  "billing.subscription_cancelled": "Cancelled the subscription",
  "feature_flag.changed": "Changed a feature switch",
  "form.version_restored": "Restored a form version",
  "form.availability_changed": "Changed when a form closes",
  "form.password_set": "Set a form password",
  "form.password_removed": "Removed a form password",
  "form.captcha_changed": "Changed a form's spam check",
  "form.kiosk_changed": "Changed a form's kiosk mode",
  "response.deleted": "Deleted a response",
  "form.restored_from_trash": "Restored a form from Trash",
  "form.deleted_forever": "Deleted a form forever",
  "folder.deleted": "Deleted a folder",
  "folder.restored": "Restored a folder from Trash",
  "folder.deleted_forever": "Deleted a folder forever",
  "response.restored": "Restored responses from Trash",
  "response.deleted_forever": "Deleted responses forever",
  "trash.emptied": "Emptied Trash",
  "response.answer_corrected": "Corrected an answer",
  "block.deleted": "Deleted a question block",
  "experiment.started": "Started an A/B test",
  "experiment.stopped": "Ended an A/B test",
  "privacy.data_exported": "Exported a person's data",
  "privacy.data_deleted": "Deleted a person's data",
  "security.sso_changed": "Changed single sign-on",
  "security.scim_token_created": "Made a SCIM token",
  "security.scim_token_revoked": "Turned SCIM off",
  "payment.refunded": "Recorded a refund",
  "template.created": "Saved a template",
  "template.deleted": "Deleted a template",
  "block.created": "Created a question block",
  "block.version_published": "Published a block version",
  "block.restored": "Restored a block version",
  "block.archived": "Archived a question block",
  "member.invited": "Invited someone",
  "member.joined": "Joined the workspace",
  "member.role_changed": "Changed a role",
  "member.removed": "Removed a member",
  "member.left": "Left the workspace",
  "invitation.revoked": "Cancelled an invitation",
  "integration.connected": "Connected an integration",
  "integration.disconnected": "Disconnected an integration",
  "integration.secret_rotated": "Made a new webhook signing secret",
  "integration.secret_revealed": "Revealed a webhook signing secret",
  "integration.headers_changed": "Changed a webhook's headers",
  "api_key.created": "Created an API key",
  "api_key.revoked": "Revoked an API key",
  "api.hook_created": "API subscribed a hook",
  "api.hook_deleted": "API removed a hook",
  "domain.added": "Added a domain",
  "domain.verified": "Verified a domain",
  "domain.removed": "Removed a domain",
  "export.responses": "Exported responses",
  "export.leads": "Exported leads",
  "plan.changed": "Plan changed",
  "retention.changed": "Changed retention",
  "retention.purged": "Deleted expired responses",
  "permissions.changed": "Changed permissions",
  "security.mfa_enabled": "Turned on two-step sign-in",
  "security.mfa_disabled": "Turned off two-step sign-in",
  "security.recovery_code_used": "Used a recovery code",
  "support.status_changed": "Changed the workspace's status",
  "support.plan_changed": "Changed the plan",
  "support.form_paused": "Paused a form",
  "support.form_resumed": "Resumed a form",
  "support.trial_started": "Started a trial",
  "support.trial_ended": "Ended the trial and returned the plan before it",
  "support.trial_converted": "Ended the trial: the paid plan stays",
  "agency.client_created": "Made a client workspace",
  "agency.client_archived": "Archived a client workspace",
  "agency.client_restored": "Restored a client workspace",
  "agency.client_deleted": "Deleted a client workspace",
  "agency.client_attached": "Brought a workspace in as a client",
  "agency.handover_started": "Started a handover",
  "agency.handover_cancelled": "Cancelled a handover",
  "agency.handover_accepted": "Handover accepted",
  "agency.slots_changed": "Changed extra client slots",
  "agency.access_changed": "Changed agency team access",
  "agency.settings_changed": "Changed agency settings",
  "workspace.white_label_changed": "Changed white-label settings",
  "workspace.email_domain_added": "Added an email sending domain",
  "workspace.email_domain_removed": "Removed an email sending domain",
  "workspace.email_domain_resumed": "Resumed sending from an email domain",
  "workspace.app_host_added": "Added a client sign-in address",
  "workspace.app_host_removed": "Removed the client sign-in address",
};

function details(record: AuditRecord): string {
  const parts = Object.entries(record.metadata)
    .filter(([, v]) => v !== null && v !== "")
    .map(([k, v]) => `${k}: ${String(v)}`);
  return parts.join(" · ");
}

/** Settings → Audit log (P3.14): who did what, newest first. */
export function AuditLog({
  records,
  olderHref,
  supportOnly = false,
}: {
  records: AuditRecord[];
  olderHref: string | null;
  /** The plan lacks the full log: only Haikuform support's access is
   * listed, and the panel says so (QA FC15-15). */
  supportOnly?: boolean;
}) {
  return (
    <SettingsSection
      title={supportOnly ? "Support access" : "Audit log"}
      description={
        supportOnly
          ? "Anything Haikuform support does in this workspace, on every plan. Entries can't be edited."
          : "Security and admin activity in this workspace. Only owners and admins can see it; entries can't be edited."
      }
      wide
      last
    >
      {records.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {supportOnly
            ? "Haikuform support hasn't accessed this workspace."
            : "Nothing recorded yet."}
        </p>
      ) : (
        <ol className="border-ink bg-card overflow-hidden rounded-lg border text-[13.5px]">
          {records.map((r) => (
            <li
              key={r.id}
              className="border-border grid gap-1 border-b px-3.5 py-2.5 last:border-b-0 sm:grid-cols-[170px_minmax(0,1fr)]"
            >
              <time
                className="text-muted-foreground text-[12.5px]"
                dateTime={r.createdAt}
              >
                {new Date(r.createdAt).toLocaleString("en", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
              <span className="min-w-0">
                <b>
                  {r.actorName ||
                    r.actorEmail ||
                    (r.metadata.apiKeyId ? "API key" : "Haikuform")}
                </b>{" "}
                {(LABEL[r.action] ?? readable(r.action)).toLowerCase()}
                {r.outcome !== "succeeded" && (
                  <span className="ml-1.5 rounded-sm bg-[var(--chip-changes-bg)] px-1.5 py-px text-[11.5px] font-semibold">
                    {r.outcome}
                  </span>
                )}
                {r.reason && (
                  <span className="block text-[12.5px]">Reason: {r.reason}</span>
                )}
                {details(r) && (
                  <span className="text-muted-foreground block truncate text-[12.5px]">
                    {details(r)}
                  </span>
                )}
                {r.requestId && (
                  <span className="text-muted-foreground block truncate font-mono text-[11px]">
                    request {r.requestId}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {olderHref && (
        <Link
          href={olderHref}
          className="self-start text-sm font-semibold underline underline-offset-2"
        >
          Older entries
        </Link>
      )}
    </SettingsSection>
  );
}
