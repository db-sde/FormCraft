import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { parseFormSchema } from "@/domains/forms/schema";
import { encryptionConflict } from "@/domains/encryption/manage";
import { resolveEntitlements, minimumPlan } from "@/domains/billing/entitlements";
import { customDomainStatus } from "@/domains/domains/custom-domains";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { flowForForm } from "@/domains/approvals/engine";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import {
  DEFAULT_WELCOME,
  PortalFormInput,
  PortalSettingsInput,
  answerQuestions,
  defaultHidden,
  emailQuestions,
  joinProblem,
} from "./settings";
import { GRACE_DAYS } from "./portal";

type Client = SupabaseClient<Database>;

/**
 * The owner's side of the respondent portal (P3 spec 31, screen
 * portal-01): Workspace settings → Respondent portal.
 */

export type PortalFormOption = {
  id: string;
  title: string;
  responses: number;
  approvals: boolean;
  emailQuestions: { id: string; label: string }[];
  questions: { id: string; label: string }[];
  problem: string | null;
  /** Its portal settings, when it's in the portal. */
  joined: Omit<PortalFormInput, "formId"> | null;
  /** What a new one starts with. */
  defaults: Omit<PortalFormInput, "formId">;
};

export type PortalOverview = {
  entitled: boolean;
  lockedPlan: string | null;
  address: string;
  onCustomDomain: boolean;
  /** A verified domain this site doesn't serve yet (HF-114). */
  domainWaiting: string | null;
  fallbackAddress: string;
  settings: PortalSettingsInput;
  forms: PortalFormOption[];
  activeSessions: number;
  closesOn: string | null;
};

const appOrigin = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");

export async function portalOverview(workspaceId: string): Promise<PortalOverview> {
  const admin = createAdminClient();
  const [
    { data: ws },
    { data: settings },
    { data: forms },
    { data: joined },
    domain,
    white,
  ] = await Promise.all([
    admin
      .from("workspaces")
      .select(
        "name, slug, entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements)",
      )
      .eq("id", workspaceId)
      .single(),
    admin
      .from("portal_settings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    admin
      .from("forms")
      .select(
        "id, title, draft:form_versions(schema, status), completed:responses(count)",
      )
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .eq("draft.status", "draft")
      .eq("completed.status", "completed")
      .order("created_at"),
    admin.from("portal_forms").select("*").eq("workspace_id", workspaceId),
    customDomainStatus(admin, workspaceId),
    effectiveWhiteLabel(admin, workspaceId),
  ]);
  const entitlements = resolveEntitlements(
    (ws?.plans as unknown as { entitlements: unknown } | null)?.entitlements,
    ws?.entitlement_overrides as never,
  );
  const joinedBy = new Map((joined ?? []).map((j) => [j.form_id, j]));
  const options: PortalFormOption[] = [];
  for (const f of forms ?? []) {
    const draft = (f.draft as unknown as { schema: unknown }[])[0];
    if (!draft) continue;
    const schema = parseFormSchema(draft.schema);
    const emails = emailQuestions(schema);
    const row = joinedBy.get(f.id);
    const defaults = {
      identityQuestionId: emails[0]?.id ?? "",
      showAnswers: true,
      hiddenQuestionIds: defaultHidden(schema),
      showStatus: true,
      showDocuments: true,
    };
    options.push({
      id: f.id,
      title: f.title || "Untitled form",
      responses: (f.completed as unknown as { count: number }[])[0]?.count ?? 0,
      approvals: (await flowForForm(admin, f.id)) !== null,
      emailQuestions: emails,
      questions: answerQuestions(schema).map((q) => ({
        id: q.id,
        label: readableTitle(q.label, schema.questions, "Question"),
      })),
      problem: joinProblem(schema),
      joined: row
        ? {
            identityQuestionId: row.identity_question_id,
            showAnswers: row.show_answers,
            hiddenQuestionIds: row.hidden_question_ids,
            showStatus: row.show_status,
            showDocuments: row.show_documents,
          }
        : null,
      defaults,
    });
  }
  const { count: active } = await admin
    .from("portal_sessions")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString());
  const fallbackAddress = `${appOrigin()}/portal/${ws?.slug ?? ""}`;
  const warned = settings?.downgrade_warned_at;
  return {
    entitled: entitlements.respondent_portal,
    lockedPlan: entitlements.respondent_portal ? null : minimumPlan("respondent_portal"),
    address:
      domain.status === "serving" ? `https://${domain.hostname}/portal` : fallbackAddress,
    onCustomDomain: domain.status === "serving",
    domainWaiting: domain.status === "verified_dns" ? domain.hostname : null,
    fallbackAddress,
    settings: {
      enabled: settings?.enabled ?? false,
      name: settings?.name ?? (ws?.name ?? "Our portal").slice(0, 60),
      welcome: settings?.welcome ?? DEFAULT_WELCOME,
      helpEmail: settings?.help_email ?? white?.supportEmail ?? null,
      sessionDays: (settings?.session_days ?? 7) as 1 | 7 | 30,
      sharedComputers: settings?.shared_computers ?? false,
    },
    forms: options,
    activeSessions: active ?? 0,
    closesOn:
      warned && settings?.enabled && !entitlements.respondent_portal
        ? new Date(new Date(warned).getTime() + GRACE_DAYS * 86_400_000).toISOString()
        : null,
  };
}

export type SaveResult =
  | { ok: true; turnedOn: boolean; turnedOff: boolean; formsChanged: boolean }
  | { ok: false; message: string };

/**
 * Saves settings and the forms in one go. The server checks each form
 * is the workspace's, its email question is an email question, and at
 * least one form is in before the portal turns on. A form that joins
 * (or changes its email question) has its responses filled in.
 */
export async function savePortal(
  admin: Client,
  workspaceId: string,
  input: { settings: unknown; forms: unknown },
  entitled: boolean,
): Promise<SaveResult> {
  const settings = PortalSettingsInput.safeParse(input.settings);
  if (!settings.success) {
    return {
      ok: false,
      message: settings.error.issues[0]?.message ?? "Check the settings.",
    };
  }
  const formsParsed = PortalFormInput.array().max(500).safeParse(input.forms);
  if (!formsParsed.success) return { ok: false, message: "Check the forms." };
  const s = settings.data;
  if (s.enabled && !entitled) {
    return {
      ok: false,
      message: "The respondent portal is available on Business and up.",
    };
  }
  const wanted = formsParsed.data;
  if (s.enabled && wanted.length === 0) {
    return { ok: false, message: "Add at least one form to the portal." };
  }
  // Each form must be this workspace's, live, and its question an email one.
  const ids = wanted.map((f) => f.formId);
  const { data: rows } = ids.length
    ? await admin
        .from("forms")
        .select("id, title, draft:form_versions(schema, status)")
        .eq("workspace_id", workspaceId)
        .is("deleted_at", null)
        .in("id", ids)
        .eq("draft.status", "draft")
    : { data: [] };
  const byId = new Map((rows ?? []).map((r) => [r.id, r]));
  for (const f of wanted) {
    const row = byId.get(f.formId);
    const draft = row ? (row.draft as unknown as { schema: unknown }[])[0] : null;
    if (!row || !draft)
      return { ok: false, message: "One of those forms isn't in this workspace." };
    const schema = parseFormSchema(draft.schema);
    if (!emailQuestions(schema).some((q) => q.id === f.identityQuestionId)) {
      return {
        ok: false,
        message: `${row.title || "A form"}: ${joinProblem(schema) ?? "choose one of its email questions"}.`,
      };
    }
    // An encrypted email can't be the sign-in (P3 spec 38).
    const conflict = await encryptionConflict(admin, f.formId, {
      context: { portalIdentityId: f.identityQuestionId },
    });
    if (conflict) return { ok: false, message: `${row.title || "A form"}: ${conflict}` };
  }
  const [{ data: before }, { data: beforeForms }] = await Promise.all([
    admin
      .from("portal_settings")
      .select("enabled")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    admin
      .from("portal_forms")
      .select("form_id, identity_question_id")
      .eq("workspace_id", workspaceId),
  ]);
  const { error } = await admin.from("portal_settings").upsert({
    workspace_id: workspaceId,
    enabled: s.enabled,
    name: s.name,
    welcome: s.welcome,
    help_email: s.helpEmail,
    session_days: s.sessionDays,
    shared_computers: s.sharedComputers,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  const old = new Map(
    (beforeForms ?? []).map((f) => [f.form_id, f.identity_question_id]),
  );
  const removed = [...old.keys()].filter((id) => !ids.includes(id));
  if (removed.length) await admin.from("portal_forms").delete().in("form_id", removed);
  if (wanted.length) {
    const { error: formsError } = await admin.from("portal_forms").upsert(
      wanted.map((f) => ({
        form_id: f.formId,
        workspace_id: workspaceId,
        identity_question_id: f.identityQuestionId,
        show_answers: f.showAnswers,
        hidden_question_ids: f.hiddenQuestionIds,
        show_status: f.showStatus,
        show_documents: f.showDocuments,
      })),
    );
    if (formsError) throw formsError;
  }
  const refill = wanted.filter((f) => old.get(f.formId) !== f.identityQuestionId);
  for (const f of refill) await backfill(admin, f.formId);
  // Removed forms leave the portal at once: clear their emails.
  for (const formId of removed) {
    await admin
      .from("responses")
      .update({ identity_email: null })
      .eq("form_id", formId)
      .not("identity_email", "is", null);
  }
  const turnedOff = Boolean(before?.enabled) && !s.enabled;
  if (turnedOff) await signEveryoneOut(admin, workspaceId);
  return {
    ok: true,
    turnedOn: !before?.enabled && s.enabled,
    turnedOff,
    formsChanged: refill.length > 0 || removed.length > 0,
  };
}

/** Fills a form's responses in batches of 1,000 (P3 spec 31). */
export async function backfill(admin: Client, formId: string): Promise<number> {
  let total = 0;
  for (let i = 0; i < 1000; i++) {
    const { data, error } = await admin.rpc("portal_backfill", {
      p_form_id: formId,
      p_limit: 1000,
    });
    if (error) throw error;
    total += data ?? 0;
    if (!data) break;
  }
  return total;
}

/** Ends every open session (the settings button, or the portal turned off). */
export async function signEveryoneOut(
  admin: Client,
  workspaceId: string,
): Promise<number> {
  const { data } = await admin
    .from("portal_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null)
    .select("id");
  return (data ?? []).length;
}

/**
 * The daily job: prunes codes (a day) and sessions (90 days after they
 * end); warns owners once when the plan no longer has the portal (it
 * closes 14 days later) and clears the warning when it does again.
 */
export async function runPortalCron(
  admin: Client,
  deps: { send?: Send | null; now?: Date } = {},
): Promise<{ warned: number; cleared: number; pruned: number }> {
  const now = deps.now ?? new Date();
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const longAgo = new Date(now.getTime() - 90 * 86_400_000).toISOString();
  const [{ data: codes }, { data: sessions }] = await Promise.all([
    admin.from("portal_codes").delete().lt("created_at", dayAgo).select("id"),
    admin.from("portal_sessions").delete().lt("expires_at", longAgo).select("id"),
  ]);
  const { data: portals } = await admin
    .from("portal_settings")
    .select(
      "workspace_id, name, downgrade_warned_at, workspaces!inner(name, owner_id, entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements))",
    )
    .eq("enabled", true);
  let warned = 0;
  let cleared = 0;
  const send = deps.send === undefined ? defaultSender() : deps.send;
  for (const p of portals ?? []) {
    const ws = p.workspaces as unknown as {
      name: string;
      owner_id: string;
      entitlement_overrides: unknown;
      plans: { entitlements: unknown } | null;
    };
    const entitled = resolveEntitlements(
      ws.plans?.entitlements,
      ws.entitlement_overrides as never,
    ).respondent_portal;
    if (entitled && p.downgrade_warned_at) {
      await admin
        .from("portal_settings")
        .update({ downgrade_warned_at: null })
        .eq("workspace_id", p.workspace_id);
      cleared += 1;
    } else if (!entitled && !p.downgrade_warned_at) {
      await admin
        .from("portal_settings")
        .update({ downgrade_warned_at: now.toISOString() })
        .eq("workspace_id", p.workspace_id);
      warned += 1;
      const { data: owner } = await admin.auth.admin.getUserById(ws.owner_id);
      const to = owner?.user?.email;
      if (send && to) {
        const closes = new Date(now.getTime() + GRACE_DAYS * 86_400_000);
        const date = new Intl.DateTimeFormat("en-IN", {
          day: "numeric",
          month: "long",
          timeZone: "Asia/Kolkata",
        }).format(closes);
        const { brand, fromName, from } = await workspaceEmailBrand(
          admin,
          p.workspace_id,
        );
        await send({
          to: [to],
          subject: `Your respondent portal closes on ${date}`,
          html: renderEmailHtml({
            tag: "Portal",
            tagColor: "#fde9e2",
            title: `${p.name} closes on ${date}`,
            body: `${ws.name}'s plan no longer includes the respondent portal. Respondents can still sign in until ${date}; after that the portal shows that it's closed. Move to Business or up to keep it open.`,
            fine: "You get this because you own the workspace.",
            brand,
          }),
          text: `${ws.name}'s plan no longer includes the respondent portal. It closes on ${date}. Move to Business or up to keep it open.`,
          fromName,
          from,
          idempotencyKey: `portal-downgrade:${p.workspace_id}:${now.toISOString().slice(0, 10)}`,
        });
      }
    }
  }
  return { warned, cleared, pruned: (codes?.length ?? 0) + (sessions?.length ?? 0) };
}
