import type { QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * Lead checks (P2 spec 5): what a question asks for, with the defaults
 * filled in. Questions made before checks existed have no `checks` and
 * keep their old behaviour (only the typo suggestion for emails), so no
 * live form starts refusing answers it used to take.
 */

type EmailQuestion = Extract<QuestionV1, { type: "email" }>;
type PhoneQuestion = Extract<QuestionV1, { type: "phone" }>;

export type EmailChecks = {
  typos: boolean;
  mx: boolean;
  disposable: boolean;
  role: boolean;
  workOnly: boolean;
  allowedDomains: string[];
  message: string | null;
};

export type PhoneChecks = {
  valid: boolean;
  allowedCountries: string[];
  mobileOnly: boolean;
  blockFake: boolean;
};

export type EmailBlockReason =
  "format" | "not_allowed" | "free" | "disposable" | "role" | "no_mail";

export type PhoneBlockReason = "invalid" | "country" | "landline" | "fake";

export const DEFAULT_BLOCKED_MESSAGE = "Please use your work email";

export function emailChecksOf(question: EmailQuestion): EmailChecks {
  const c = question.settings.checks;
  return {
    typos: c?.typos !== false,
    mx: !!c?.mx,
    disposable: !!c?.disposable,
    role: !!c?.role,
    workOnly: !!c?.workOnly,
    allowedDomains: c?.allowedDomains ?? [],
    message: c?.message?.trim() || null,
  };
}

export function phoneChecksOf(question: PhoneQuestion): PhoneChecks | null {
  const c = question.settings.checks;
  if (!c) return null;
  return {
    valid: !!c.valid,
    allowedCountries: c.allowedCountries ?? [],
    mobileOnly: !!c.mobileOnly,
    blockFake: !!c.blockFake,
  };
}

/** The checks that need Pro: ignored below it, on the server and here.
 * Work email only is one of them (bug list D-10). */
export function proEmailChecks(checks: EmailChecks): boolean {
  return checks.mx || checks.disposable || checks.role || checks.workOnly;
}

/** Whether the server has something to say about an address: a check
 * that reads a list or the domain's mail server. */
export function emailNeedsServer(checks: EmailChecks): boolean {
  return (
    checks.mx ||
    checks.disposable ||
    checks.role ||
    checks.workOnly ||
    checks.allowedDomains.length > 0
  );
}

/** How many checks are on, for the question list ("3 checks"). */
export function checkCount(question: QuestionV1): number {
  if (question.type === "email") {
    const c = emailChecksOf(question);
    return [
      c.typos,
      c.mx,
      c.disposable,
      c.role,
      c.workOnly,
      c.allowedDomains.length > 0,
    ].filter(Boolean).length;
  }
  if (question.type === "phone") {
    const c = phoneChecksOf(question);
    if (!c) return 0;
    return [c.valid, c.allowedCountries.length > 0, c.mobileOnly, c.blockFake].filter(
      Boolean,
    ).length;
  }
  return 0;
}

/** The message for an address a policy refuses: the owner's own words
 * when they wrote some, else one that fits the reason. */
export function emailBlockedMessage(
  checks: EmailChecks,
  reason: EmailBlockReason,
): string {
  if (reason === "format") return "Enter a valid email address.";
  if (reason === "no_mail") {
    return "We couldn't find a mail server for that domain. Check the address.";
  }
  if (checks.message) return checks.message;
  switch (reason) {
    case "free":
      return DEFAULT_BLOCKED_MESSAGE;
    case "disposable":
      return "Please use a permanent email address, not a throwaway one.";
    case "role":
      return "Please use your own email address, not a team one like info@.";
    case "not_allowed":
      return checks.allowedDomains.length === 1
        ? `Please use your ${checks.allowedDomains[0]} email address.`
        : `Please use an email address at ${checks.allowedDomains.join(", ")}.`;
  }
}

/** The part after the @, lowercased, or null. */
export function emailDomainOf(address: string): string | null {
  const at = address.trim().lastIndexOf("@");
  if (at < 1) return null;
  const domain = address
    .trim()
    .slice(at + 1)
    .toLowerCase();
  return domain || null;
}

/** A domain and the ones it sits under: a.b.example.com → itself,
 * b.example.com, example.com (never a bare top-level domain). */
export function domainAndParents(domain: string): string[] {
  const parts = domain.split(".");
  const out: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) out.push(parts.slice(i).join("."));
  return out;
}

/** Whether an address is at one of these domains or a subdomain of one. */
export function inAllowedDomains(domain: string, allowed: string[]): boolean {
  return allowed.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/** Consent questions (P2 spec 5): a checkbox or switch marked as one, or
 * a consent notice. Their text and answer go into the certificate. */
export function isConsentQuestion(question: QuestionV1): boolean {
  if (question.type === "checkbox") return !!question.settings.consent;
  if (question.type === "yes_no") {
    return question.settings.display === "switch" && !!question.settings.consent;
  }
  return question.type === "consent";
}
