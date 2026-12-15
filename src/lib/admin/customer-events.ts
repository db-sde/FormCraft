/**
 * A customer's own activity in plain sentences (admin handoff §5.3):
 * "ana@… (owner) published the form “Spring waitlist”" instead of
 * `form.published`. Unknown codes fall back to the code in words.
 */
import { humanize } from "./format";

export type CustomerEvent = {
  at: string;
  action: string;
  outcome: string | null;
  actor_email: string | null;
  actor_role: string | null;
  form_title: string | null;
  target_email: string | null;
};

const FORM_VERBS: Record<string, string> = {
  "form.published": "published",
  "form.unpublished": "unpublished",
  "form.deleted": "moved to Trash",
  "form.restored_from_trash": "restored from Trash",
  "form.deleted_forever": "deleted forever",
  "form.restored": "restored",
  "form.archived": "archived",
  "form.version_restored": "restored an earlier version of",
  "form.availability_changed": "changed when people can answer",
  "form.kiosk_changed": "changed kiosk mode on",
  "form.duplicate_blocking_changed": "changed duplicate blocking on",
  "form.response_edits_changed": "changed respondent edits on",
  "form.consent_certificates_changed": "changed consent certificates on",
  "custom_code.changed": "changed the custom code on",
  "response.edit_link_reissued": "made a new edit link for a response on",
  "response.edits_stopped": "stopped edits to a response on",
  "form.seo_changed": "changed the link preview of",
  "form.captcha_changed": "changed spam protection on",
  "export.responses": "exported the responses of",
  "response.deleted": "deleted a response to",
  "response.answer_corrected": "corrected an answer on",
  "experiment.started": "started an A/B test on",
  "experiment.stopped": "stopped an A/B test on",
};

const PLAIN: Record<string, string> = {
  "member.invited": "invited a team member",
  "member.joined": "joined the workspace",
  "member.left": "left the workspace",
  "member.removed": "removed a team member",
  "member.role_changed": "changed a team member's role",
  "invitation.revoked": "revoked an invitation",
  "integration.connected": "connected an app",
  "integration.disconnected": "disconnected an app",
  "integration.secret_rotated": "rotated a webhook secret",
  "integration.secret_revealed": "viewed a webhook secret",
  "integration.headers_changed": "changed webhook headers",
  "api_key.created": "created an API key",
  "api_key.revoked": "revoked an API key",
  "api.hook_created": "added an API hook",
  "api.hook_deleted": "removed an API hook",
  "domain.added": "added a custom domain",
  "domain.verified": "verified a custom domain",
  "domain.removed": "removed a custom domain",
  "billing.checkout_started": "started checkout",
  "billing.subscription_changed": "changed their subscription",
  "billing.subscription_cancelled": "cancelled their subscription",
  "payment.refunded": "refunded a payment",
  "retention.changed": "changed how long responses are kept",
  "retention.purged": "had old responses deleted on schedule",
  "security.sso_changed": "changed single sign-on",
  "security.scim_token_created": "created a SCIM token",
  "security.scim_token_revoked": "revoked a SCIM token",
  "permissions.changed": "changed team permissions",
  "template.created": "saved a template",
  "template.deleted": "deleted a template",
  "email_template.saved": "saved an email template",
  "email_template.reset": "reset an email template",
  "brand_theme.saved": "saved a brand theme",
  "brand_theme.deleted": "deleted a brand theme",
  "brand_kit.file_added": "added a picture to the brand kit",
  "brand_kit.file_removed": "removed a picture from the brand kit",
  "brand_kit.file_replaced": "replaced a brand kit file everywhere",
  "brand_kit.shared": "changed who sees a brand kit item",
  "form.moved": "moved a form between workspaces",
  "block.created": "created a saved block",
  "block.deleted": "deleted a saved block",
  "block.archived": "archived a saved block",
  "block.restored": "restored a saved block",
  "block.version_published": "published a saved block",
  "privacy.data_exported": "exported a person's data",
  "privacy.data_deleted": "deleted a person's data",
  "export.leads": "exported contacts",
  "workspace.plan": "had their plan changed by Haikuform staff",
  "workspace.status": "had their account status changed by Haikuform staff",
  "plan.update": "had their plan's limits changed by Haikuform staff",
  "privacy.erase": "had a person's data erased by Haikuform staff",
  "message.send": "were sent a notice by Haikuform staff",
  "ai.settings": "had AI settings changed by Haikuform staff",
  "support.form_paused": "had a form paused by Haikuform staff",
  "support.form_resumed": "had a form resumed by Haikuform staff",
  "support.trial_started": "were put on a trial by Haikuform staff",
  "support.trial_ended": "had their trial ended by Haikuform staff",
  "support.trial_converted": "kept their paid plan after a trial, by Haikuform staff",
};

const ROLE: Record<string, string> = {
  owner: "owner",
  admin: "admin",
  editor: "editor",
  member: "member",
  viewer: "viewer",
};

export function customerSentence(e: CustomerEvent): { actor: string; text: string } {
  const who = e.actor_email
    ? `${e.actor_email}${e.actor_role ? ` (${ROLE[e.actor_role] ?? e.actor_role})` : ""}`
    : PLAIN[e.action]?.includes("by Haikuform staff")
      ? "The workspace"
      : "Someone";
  const form = e.form_title ? `the form “${e.form_title}”` : "a form";
  let text: string;
  if (FORM_VERBS[e.action]) text = `${FORM_VERBS[e.action]} ${form}`;
  else if (PLAIN[e.action]) text = PLAIN[e.action]!;
  else text = humanize(e.action).toLowerCase();
  if (e.target_email && /^member\.|^invitation\./.test(e.action))
    text += ` (${e.target_email})`;
  if (e.outcome && e.outcome !== "succeeded") text += ` (${e.outcome})`;
  return { actor: who, text };
}
