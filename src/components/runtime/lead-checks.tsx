"use client";

import { createContext, useContext } from "react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { emailChecksOf, emailNeedsServer, phoneChecksOf } from "@/domains/leads/checks";

/**
 * Lead checks in the browser (P2 spec 5): run when the respondent leaves
 * an email or phone field and again on Next, for speed. The server runs
 * them all again on submit, and that's the rule. Phone checks run here
 * (their metadata loads when first needed); email checks ask the server,
 * which knows the lists and the form's plan. A check that can't run
 * (offline, server error) lets the answer through.
 */

export type LeadCheckResult =
  { ok: true; hasMail?: boolean | null } | { ok: false; message: string };

export type LeadChecker = {
  /** Whether this answer has checks to run. */
  applies: (question: QuestionV1, value: unknown) => boolean;
  /** The result already known for this exact answer. */
  cached: (question: QuestionV1, value: unknown) => LeadCheckResult | undefined;
  check: (
    question: QuestionV1,
    value: unknown,
    options?: { probe?: boolean },
  ) => Promise<LeadCheckResult>;
};

export const LeadChecksContext = createContext<LeadChecker | null>(null);

export function useLeadChecks(): LeadChecker | null {
  return useContext(LeadChecksContext);
}

/** Where an input reports what its check found, so the runtime shows it
 * as that question's error (and clears it). */
export const LeadProblemContext = createContext<
  ((questionId: string, message: string | null) => void) | null
>(null);

export function useLeadProblem() {
  return useContext(LeadProblemContext);
}

const OK: LeadCheckResult = { ok: true };

export function createLeadChecker(options: {
  /** The published form; unset (builder preview): no server checks. */
  formId?: string;
  /** The workspace has the Pro lead checks. */
  pro: boolean;
}): LeadChecker {
  const results = new Map<string, LeadCheckResult>();
  const running = new Map<string, Promise<LeadCheckResult>>();
  const keyOf = (question: QuestionV1, value: unknown) =>
    `${question.id}\u0000${typeof value === "string" ? value.trim() : ""}`;

  function applies(question: QuestionV1, value: unknown): boolean {
    if (typeof value !== "string" || value.trim() === "") return false;
    if (question.type === "email") {
      return !!options.formId && emailNeedsServer(emailChecksOf(question));
    }
    return question.type === "phone" && phoneChecksOf(question) !== null;
  }

  async function run(
    question: QuestionV1,
    value: string,
    probe: boolean,
  ): Promise<LeadCheckResult> {
    if (question.type === "phone") {
      const { checkPhone } = await import("@/domains/leads/phone-checks");
      const outcome = checkPhone(
        value,
        question.settings.defaultCountry,
        phoneChecksOf(question),
        { pro: options.pro },
      );
      return outcome.ok ? OK : { ok: false, message: outcome.message };
    }
    if (question.type !== "email" || !options.formId) return OK;
    try {
      const res = await fetch("/api/responses/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          formId: options.formId,
          questionId: question.id,
          email: value,
          ...(probe ? { probe: true } : {}),
        }),
      });
      if (!res.ok) return OK;
      const data = (await res.json()) as
        { ok: true; hasMail?: boolean | null } | { ok: false; message: string };
      return data.ok ? { ok: true, hasMail: data.hasMail ?? null } : data;
    } catch {
      return OK;
    }
  }

  return {
    applies,
    cached: (question, value) => results.get(keyOf(question, value)),
    check(question, value, { probe = false } = {}) {
      const key = keyOf(question, value);
      const known = results.get(key);
      if (known && (!probe || !known.ok || known.hasMail !== undefined)) {
        return Promise.resolve(known);
      }
      const inFlight = running.get(key);
      if (inFlight) return inFlight;
      const text = typeof value === "string" ? value.trim() : "";
      const promise = run(question, text, probe)
        .catch(() => OK)
        .then((result) => {
          results.set(key, result);
          running.delete(key);
          return result;
        });
      running.set(key, promise);
      return promise;
    },
  };
}

/** When each consent box was ticked, by this browser's clock, for the
 * response's consent certificate. */
export function consentTickRecorder() {
  const ticks: Record<string, string> = {};
  return {
    note(question: QuestionV1, value: unknown) {
      const ticked =
        question.type === "consent"
          ? !!(value as { acknowledged?: unknown } | null)?.acknowledged
          : value === true ||
            (typeof value === "object" &&
              value !== null &&
              (value as { value?: unknown }).value === true);
      if (ticked && !ticks[question.id]) ticks[question.id] = new Date().toISOString();
      if (!ticked) delete ticks[question.id];
    },
    ticks: () => ({ ...ticks }),
  };
}

/** The page the form is on: for an embed, the page around it (as much as
 * the browser tells us). No query string: it can carry answers. */
export function consentPageUrl(embedded: boolean): string | undefined {
  try {
    const raw = embedded && document.referrer ? document.referrer : window.location.href;
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`;
  } catch {
    return undefined;
  }
}
