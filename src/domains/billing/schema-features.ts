import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { timerOf } from "@/domains/quiz/timer";
import { outcomesOf } from "@/domains/quiz/outcomes";
import {
  featureName,
  featureVerb,
  MINIMUM_PLAN_HINT,
  type Entitlements,
  type Feature,
} from "./entitlements";
import { PLAN_ENTITLEMENTS } from "./catalog";

/** One thing in a form that its workspace's plan doesn't allow. */
export type PlanIssue = {
  /** The entitlement it needs, when it's a feature. */
  feature?: Feature;
  /** What the form uses, in words ("AI follow-up questions"). */
  label: string;
  verb: "isn't" | "aren't";
  /** Which plan allows it ("Available on Starter and up."). */
  hint: string;
};

/**
 * Paid features a form carries in its own schema (pricing doc). They're
 * checked when the form is published, so a form can't go live using a
 * feature its workspace's plan doesn't include. A form published before
 * a downgrade keeps working as published until it's published again.
 */
export function planFeaturesUsed(schema: FormSchemaV1): Feature[] {
  return [
    ...new Set(
      featureUses(schema)
        .map((u) => u.feature)
        .filter((f): f is Feature => !!f),
    ),
  ];
}

type Use = { feature: Feature; label?: string; verb?: "isn't" | "aren't" };

function featureUses(schema: FormSchemaV1): Use[] {
  const uses: Use[] = [];
  // Named for what's actually there, not the feature's whole name, which
  // also lists the parts the form doesn't use (QA FC17-31).
  const pools = schema.pools ?? [];
  if (pools.some((p) => (p as { adaptive?: boolean }).adaptive)) {
    uses.push({ feature: "advanced_logic", label: "Adaptive questions", verb: "aren't" });
  }
  if (pools.some((p) => !(p as { adaptive?: boolean }).adaptive)) {
    uses.push({ feature: "advanced_logic", label: "Random groups", verb: "aren't" });
  }
  if (schema.questions.some((q) => (q as { profileKey?: string }).profileKey)) {
    uses.push({
      feature: "advanced_logic",
      label: "Ask-once (progressive) questions",
      verb: "aren't",
    });
  }
  if (
    schema.questions.some(
      (q) => q.type === "email" && (q.settings as { verify?: boolean }).verify,
    )
  ) {
    uses.push({ feature: "email_otp" });
  }
  if (schema.themeVariants?.length) uses.push({ feature: "dynamic_themes" });
  if (schema.variants?.length) uses.push({ feature: "ab_testing" });
  // Text, pictures and dividers on endings are every plan (P1 spec 13).
  if (schema.endings.some((e) => e.blocks?.some((b) => b.kind === "embed"))) {
    uses.push({ feature: "ending_media" });
  }
  // HTML blocks (P2 spec 7) are Business and up.
  if (
    [...schema.questions, ...schema.endings].some((h) =>
      h.blocks?.some((b) => b.kind === "html"),
    )
  ) {
    uses.push({ feature: "custom_code", label: "HTML blocks", verb: "aren't" });
  }
  // Name only what's used (QA FC15-49).
  const theme = schema.theme as { customCss?: string; customFont?: unknown };
  if (theme.customCss?.trim()) {
    uses.push({ feature: "custom_fonts", label: "Custom CSS", verb: "isn't" });
  }
  if (theme.customFont) {
    uses.push({ feature: "custom_fonts", label: "Uploaded fonts", verb: "aren't" });
  }
  // AI follow-ups spend AI credits, which start on Starter (QA FC15-37).
  if (
    schema.questions.some(
      (q) =>
        q.type === "long_text" && (q.settings as { aiFollowUp?: boolean }).aiFollowUp,
    )
  ) {
    uses.push({
      feature: "ai_form_tools",
      label: "AI follow-up questions",
      verb: "aren't",
    });
  }
  // Quiz timer (P3 spec 49): Starter and up; extra-time links Pro.
  const timer = timerOf(schema);
  if (timer) {
    uses.push({ feature: "quiz_timer" });
    if (timer.extra.links)
      uses.push({
        feature: "quiz_extra_time_links",
        label: "Extra-time links",
        verb: "aren't",
      });
  }
  // Outcome quizzes (P3 spec 56): Starter and up. Free can build and
  // preview one.
  if (outcomesOf(schema)) uses.push({ feature: "outcome_quiz", verb: "aren't" });
  // Choices from a Google Sheet or Airtable (P2 spec 11): Pro and up,
  // like the source itself (bug list HF-10).
  if (schema.questions.some((q) => (q.settings as { fromSheet?: boolean }).fromSheet)) {
    uses.push({ feature: "data_lookups", label: "Choices from a sheet", verb: "aren't" });
  }
  // A Calendly or Cal.com page on an ending: Starter and up (HF-10).
  if (schema.endings.some((e) => e.scheduler)) {
    uses.push({ feature: "ending_scheduler", verb: "aren't" });
  }
  return uses;
}

/**
 * The draft without lead checks its plan doesn't include (bug list
 * HF-10, HF-12, D-10): the mail-server, throwaway, team-address and
 * work-email checks on email questions and mobile-only on phone
 * questions are Pro and up. Below Pro the server ignores them anyway, so
 * they're taken out on save rather than blocking a publish, and the
 * builder shows them off. Returns the same object when nothing changes.
 */
export function withoutUnavailableChecks(
  schema: FormSchemaV1,
  entitlements: Entitlements,
): FormSchemaV1 {
  if (entitlements.lead_checks) return schema;
  let changed = false;
  const questions = schema.questions.map((q) => {
    const checks = (q.settings as { checks?: Record<string, unknown> }).checks;
    if (!checks) return q;
    const gated =
      q.type === "email"
        ? (["mx", "disposable", "role", "workOnly"] as const)
        : q.type === "phone"
          ? (["mobileOnly"] as const)
          : [];
    if (!gated.some((k) => checks[k] !== undefined)) return q;
    changed = true;
    const kept = { ...checks };
    for (const k of gated) delete kept[k];
    return { ...q, settings: { ...q.settings, checks: kept } } as typeof q;
  });
  return changed ? { ...schema, questions } : schema;
}

function minutes(seconds: number): string {
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} seconds`;
}

/** The smallest plan whose recordings are at least this long. */
function recordingHint(seconds: number): string {
  for (const plan of ["starter", "pro"] as const) {
    const allowed = PLAN_ENTITLEMENTS[plan].recording_seconds;
    if (allowed === null || allowed >= seconds) {
      return `Available on ${plan === "starter" ? "Starter" : "Pro"} and up.`;
    }
  }
  return "Shorten it to fit your plan.";
}

/** Everything in this form the plan doesn't allow, in a stable order. */
export function planIssues(
  schema: FormSchemaV1,
  entitlements: Entitlements,
): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const seen = new Set<string>();
  for (const use of featureUses(schema)) {
    if (entitlements[use.feature]) continue;
    const label = use.label ?? featureName(use.feature);
    if (seen.has(label)) continue;
    seen.add(label);
    issues.push({
      feature: use.feature,
      label,
      verb: use.verb ?? featureVerb(use.feature),
      hint: MINIMUM_PLAN_HINT[use.feature],
    });
  }
  // Recordings longer than the plan allows (QA FC15-38).
  const cap = entitlements.recording_seconds;
  if (cap !== null) {
    const longest = Math.max(
      0,
      ...schema.questions
        .filter((q) => q.type === "media")
        .map((q) => (q.settings as { maxSeconds?: number }).maxSeconds ?? 60),
    );
    if (longest > cap) {
      issues.push({
        label: `Video and audio answers longer than ${minutes(cap)}`,
        verb: "aren't",
        hint: recordingHint(longest),
      });
    }
  }
  return issues;
}

/** One sentence naming what isn't on the plan, or null. */
export function planIssuesMessage(issues: PlanIssue[], ending: string): string | null {
  if (issues.length === 0) return null;
  const names = issues.map((i) => i.label);
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const verb = issues.length === 1 ? issues[0].verb : "aren't";
  const distinct = [...new Set(issues.map((i) => i.hint).filter(Boolean))];
  // One plan for all: its hint once. Different plans: which needs which
  // (retest N-10: "Available on Pro and up. Available on Starter and up.").
  const hints =
    distinct.length <= 1
      ? (distinct[0] ?? "")
      : distinct
          .map((hint) => {
            const labels = issues.filter((i) => i.hint === hint).map((i) => i.label);
            const named =
              labels.length === 1
                ? labels[0]
                : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
            const plan = /on (?:the )?(\w+) and up/.exec(hint ?? "")?.[1];
            return plan ? `${named}: ${plan} and up.` : `${named}: ${hint}`;
          })
          .join(" ");
  return `This form uses ${list}, which ${verb} included in your plan. ${hints} ${ending}`
    .replace(/\s+/g, " ")
    .trim();
}

/** What stops this form publishing on this plan, or null. */
export function publishBlockedBy(
  schema: FormSchemaV1,
  entitlements: Entitlements,
): string | null {
  const issues = planIssues(schema, entitlements);
  return planIssuesMessage(
    issues,
    `Remove ${issues.length === 1 ? "it" : "them"} or upgrade to publish.`,
  );
}

/** The same check for a saved draft: a warning, never a refusal, so
 * nothing being built is lost (QA run 15: check on save as well). */
export function draftPlanWarning(
  schema: FormSchemaV1,
  entitlements: Entitlements,
): string | null {
  const issues = planIssues(schema, entitlements);
  return planIssuesMessage(
    issues,
    `You can keep editing, but ${issues.length === 1 ? "it" : "they"} must be removed, or the plan upgraded, before you publish.`,
  );
}
