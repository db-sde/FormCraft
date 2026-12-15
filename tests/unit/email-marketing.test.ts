import { describe, expect, it, vi } from "vitest";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { appInfo, BrevoSettings, MailchimpSettings } from "@/domains/connectors/catalog";
import {
  consentQuestionId,
  emailSources,
  marketingProblem,
} from "@/domains/connectors/marketing-rules";
import { splitName, toE164, withNames } from "@/domains/connectors/providers/marketing";
import { activecampaign } from "@/domains/connectors/providers/activecampaign";
import { brevo } from "@/domains/connectors/providers/brevo";
import { TILES } from "@/domains/connectors/directory";
import { CONNECTOR_PLAN_FEATURE } from "@/domains/connectors/plans";

vi.mock("server-only", () => ({}));

/** P2 spec 2: the rules an email-marketing link must meet, and the
 * small conversions every email app shares. */

const schema = (questions: unknown[]) => ({ questions }) as unknown as FormSchemaV1;
const EMAIL = { id: "q_email", type: "email", order: 1, label: "Email", settings: {} };
const CONSENT = {
  id: "q_ok",
  type: "checkbox",
  order: 2,
  label: "Updates",
  settings: { consent: true },
};
const brevoApp = appInfo("brevo")!;

describe("saving an email app", () => {
  it("can't be turned on without an email question, and says why", () => {
    expect(marketingProblem(brevoApp, {}, schema([]))).toMatch(/no email question/);
  });

  it("finds email questions and the email part of contact info", () => {
    expect(
      emailSources(
        schema([
          EMAIL,
          {
            id: "q_contact",
            type: "contact_info",
            order: 3,
            label: "You",
            settings: { fields: ["name", "email"] },
          },
        ]),
      ),
    ).toEqual(["answer:q_email", "answer:q_contact.email"]);
  });

  it("needs a consent box or the owner's lawful reason", () => {
    const s = schema([EMAIL, CONSENT]);
    const base = { listId: "7", emailSource: "answer:q_email" };
    expect(marketingProblem(brevoApp, base, s)).toMatch(/lawful reason/);
    expect(marketingProblem(brevoApp, { ...base, lawfulBasis: true }, s)).toBeNull();
    expect(
      marketingProblem(brevoApp, { ...base, consentQuestionId: "q_ok" }, s),
    ).toBeNull();
    expect(consentQuestionId(s)).toBe("q_ok");
  });

  it("refuses a non-email source, tags from a non-choice question, and Brevo double opt-in without a template", () => {
    const s = schema([EMAIL, CONSENT]);
    const ok = { emailSource: "answer:q_email", consentQuestionId: "q_ok" };
    expect(
      marketingProblem(brevoApp, { ...ok, emailSource: "meta:response_id" }, s),
    ).toMatch(/email question/);
    expect(
      marketingProblem(appInfo("mailchimp")!, { ...ok, tagQuestionId: "q_email" }, s),
    ).toMatch(/choice question/);
    expect(marketingProblem(brevoApp, { ...ok, doubleOptIn: true }, s)).toMatch(
      /confirmation email/,
    );
  });

  it("keeps old Mailchimp settings valid (nothing for owners to redo)", () => {
    const old = MailchimpSettings.parse({
      audienceId: "a",
      emailSource: "answer:q",
      doubleOptIn: true,
      tags: ["x"],
    });
    expect(old).toMatchObject({
      updateExisting: true,
      lawfulBasis: false,
      doubleOptIn: true,
    });
    expect(
      BrevoSettings.parse({ listId: "1", emailSource: "answer:q" }).doubleOptIn,
    ).toBe(false);
  });
});

describe("shared conversions", () => {
  it("sends phones in E.164 or not at all", () => {
    expect(toE164("+91 98220 12345")).toBe("+919822012345");
    expect(toE164("0091-98220-12345")).toBe("+919822012345");
    expect(toE164("98220 12345")).toBeNull();
    expect(toE164(null)).toBeNull();
  });

  it("splits a full name at the first space", () => {
    expect(splitName("Priya  Shah")).toEqual(["Priya", "Shah"]);
    expect(splitName("Anita Rao Desai")).toEqual(["Anita", "Rao Desai"]);
    expect(splitName("Priya")).toEqual(["Priya", ""]);
    expect(
      withNames({ __full_name: "Priya", CITY: "Pune" }, "FIRSTNAME", "LASTNAME"),
    ).toEqual({ FIRSTNAME: "Priya", CITY: "Pune" });
  });
});

describe("connecting", () => {
  it("checks ActiveCampaign's API URL and refuses a Brevo SMTP key", () => {
    expect(
      activecampaign.keys!.prepare({ url: "https://Kiran.api-us1.com/", apiKey: "k" }),
    ).toEqual({
      ok: true,
      settings: { host: "kiran.api-us1.com" },
      secrets: { apiKey: "k" },
    });
    expect(
      activecampaign.keys!.prepare({ url: "https://evil.example.com", apiKey: "k" }).ok,
    ).toBe(false);
    expect(brevo.keys!.prepare({ apiKey: "xsmtpsib-abc" })).toMatchObject({ ok: false });
  });

  it("offers the three apps from Starter, under email marketing", () => {
    for (const p of ["brevo", "activecampaign", "mailerlite"]) {
      expect(CONNECTOR_PLAN_FEATURE[p]).toBe("business_apps");
      expect(TILES.find((t) => t.key === p)?.category).toBe("email_marketing");
      expect(appInfo(p)?.marketing).toBe(true);
    }
  });
});
