import { describe, expect, it } from "vitest";
import { PLAN_ENTITLEMENTS, type PlanId } from "@/domains/billing/catalog";
import {
  ENTITLEMENT_DEFAULTS,
  minimumPlan,
  type Entitlements,
  type Feature,
} from "@/domains/billing/entitlements";
import {
  draftPlanWarning,
  publishBlockedBy,
  withoutUnavailableChecks,
} from "@/domains/billing/schema-features";
import { downgradeImpact } from "@/domains/billing/downgrade";
import { upgradeHref } from "@/components/shared/plan-gate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/**
 * Plan limits (bug list group 2): one map, the same answer on save and
 * publish for every plan.
 */

function form(
  questions: unknown[],
  extra: Record<string, unknown> = {},
  endings: unknown[] = [{ id: "end", title: "Thanks", isDefault: true }],
): FormSchemaV1 {
  return {
    schemaVersion: 1,
    meta: { title: "Plan gates" },
    theme: {},
    endings,
    questions,
    logic: [],
    ...extra,
  } as unknown as FormSchemaV1;
}

const choice = (settings: Record<string, unknown>) => ({
  id: "q1",
  type: "single_select",
  order: 0,
  label: "Pick one",
  required: false,
  settings: { options: [{ id: "a", label: "A" }], ...settings },
});
const email = (settings: Record<string, unknown>) => ({
  id: "e1",
  type: "email",
  order: 0,
  label: "Email",
  required: false,
  settings,
});

/** Each gated setting in a form, and the feature it needs (HF-10). */
const GATED: { name: string; feature: Feature; schema: FormSchemaV1 }[] = [
  {
    name: "choices from a sheet",
    feature: "data_lookups",
    schema: form([choice({ fromSheet: true })]),
  },
  {
    name: "a booking page on an ending",
    feature: "ending_scheduler",
    schema: form([], {}, [
      {
        id: "end",
        title: "Thanks",
        isDefault: true,
        scheduler: { provider: "calendly", url: "https://calendly.com/you/intro" },
      },
    ]),
  },
  {
    name: "confirm with a code",
    feature: "email_otp",
    schema: form([email({ verify: true })]),
  },
];

const PLANS = Object.keys(PLAN_ENTITLEMENTS) as PlanId[];

describe("gated settings × plans (HF-10)", () => {
  for (const g of GATED) {
    for (const plan of PLANS) {
      const allowed = PLAN_ENTITLEMENTS[plan][g.feature];
      it(`${g.name} on ${plan}: ${allowed ? "publishes" : "refused"}`, () => {
        const blocked = publishBlockedBy(g.schema, PLAN_ENTITLEMENTS[plan]);
        const warning = draftPlanWarning(g.schema, PLAN_ENTITLEMENTS[plan]);
        if (allowed) {
          expect(blocked).toBeNull();
          expect(warning).toBeNull();
        } else {
          expect(blocked).toMatch(/Remove (it|them) or upgrade to publish\.$/);
          expect(blocked).toContain(`Available on ${minimumPlan(g.feature)}`);
          expect(warning).not.toBeNull();
        }
      });
    }
  }

  it("names choices from a sheet in words (PLN-13)", () => {
    expect(publishBlockedBy(GATED[0].schema, PLAN_ENTITLEMENTS.starter)).toBe(
      "This form uses Choices from a sheet, which aren't included in your plan. Available on Pro and up. Remove it or upgrade to publish.",
    );
  });
});

describe("lead checks below Pro (HF-12, D-10)", () => {
  const checks = { typos: true, mx: true, disposable: true, role: true, workOnly: true };
  const schema = form([
    email({ checks }),
    {
      id: "p1",
      type: "phone",
      order: 1,
      label: "Phone",
      required: false,
      settings: { checks: { valid: true, mobileOnly: true } },
    },
  ]);

  for (const plan of PLANS) {
    it(`${plan}: ${PLAN_ENTITLEMENTS[plan].lead_checks ? "kept" : "dropped on save"}`, () => {
      const saved = withoutUnavailableChecks(schema, PLAN_ENTITLEMENTS[plan]);
      if (PLAN_ENTITLEMENTS[plan].lead_checks) {
        expect(saved).toBe(schema);
        return;
      }
      const [e, p] = saved.questions as unknown as {
        settings: { checks: Record<string, unknown> };
      }[];
      expect(e.settings.checks).toEqual({ typos: true });
      expect(p.settings.checks).toEqual({ valid: true });
      // They never block a publish: the server ignores them anyway.
      expect(publishBlockedBy(schema, PLAN_ENTITLEMENTS[plan])).toBeNull();
    });
  }
});

describe("plan values (D-8, D-9)", () => {
  it("Enterprise has client workspaces and white-label, with slots", () => {
    expect(PLAN_ENTITLEMENTS.enterprise.client_workspaces).toBe(true);
    expect(PLAN_ENTITLEMENTS.enterprise.white_label).toBe(true);
    expect(PLAN_ENTITLEMENTS.enterprise.client_workspace_slots).toBe(10);
  });

  it("Agency has 10 client slots and no limit below Business's", () => {
    const agency = PLAN_ENTITLEMENTS.agency;
    const business = PLAN_ENTITLEMENTS.business;
    expect(agency.client_workspace_slots).toBe(10);
    expect(agency.address_lookups_per_month).toBe(2_500);
    for (const key of Object.keys(ENTITLEMENT_DEFAULTS) as (keyof Entitlements)[]) {
      const a = agency[key];
      const b = business[key];
      if (typeof b === "boolean") expect(a || !b, key).toBe(true);
      else if (b === null) expect(a, key).toBeNull();
      else expect(a === null || (a as number) >= b, key).toBe(true);
    }
  });
});

describe("upgrade links (HF-11)", () => {
  it("open the plan page with the plan picked", () => {
    expect(upgradeHref("data_lookups")).toBe("/settings?tab=plan&plan=pro#upgrade");
    expect(upgradeHref("ending_scheduler")).toBe(
      "/settings?tab=plan&plan=starter#upgrade",
    );
    expect(upgradeHref("white_label")).toBe("/settings?tab=plan&plan=agency#upgrade");
  });
});

describe("what stops working on a smaller plan (HF-13)", () => {
  const base = {
    planName: "Starter",
    liveForms: [] as { title: string; schema: FormSchemaV1 }[],
    members: 2,
    storageMb: 100,
    clientWorkspaces: 0,
  };

  it("is nothing when nothing is over", () => {
    expect(downgradeImpact(base, PLAN_ENTITLEMENTS.starter)).toEqual([]);
  });

  it("lists live forms, members and storage over the smaller plan", () => {
    const lines = downgradeImpact(
      {
        ...base,
        liveForms: [{ title: "Leads", schema: GATED[0].schema }],
        members: 5,
        storageMb: 20_000,
      },
      PLAN_ENTITLEMENTS.starter,
    );
    expect(lines).toEqual([
      `"Leads" uses Choices from a sheet. It keeps running as it is, but can't be published again on Starter until that's removed.`,
      "You have 5 members; Starter includes 3. Nobody is removed, but you can't add anyone until you're under that.",
      "Your files take 20 GB; Starter includes 10 GB. Nothing is deleted, but new uploads stop until you're under that.",
    ]);
  });

  it("says client workspaces need handing over when the plan has none", () => {
    expect(
      downgradeImpact(
        { ...base, planName: "Business", clientWorkspaces: 3 },
        PLAN_ENTITLEMENTS.business,
      ),
    ).toEqual([
      "Business doesn't include client workspaces. Your 3 client workspaces would need to be handed over or archived first.",
    ]);
  });
});

describe("a stored form that doesn't read", () => {
  it("doesn't stop the downgrade check", () => {
    expect(
      downgradeImpact(
        {
          planName: "Starter",
          liveForms: [{ title: "Old", schema: {} as FormSchemaV1 }],
          members: 1,
          storageMb: 0,
          clientWorkspaces: 0,
        },
        PLAN_ENTITLEMENTS.starter,
      ),
    ).toEqual([]);
  });
});

describe("Agency upsell (HF-11)", () => {
  it("shows to owners outside an agency, never to an agency's clients", async () => {
    const { agencyUpsellFor } = await import("@/domains/workspaces/agency-upsell");
    const own = { kind: "personal", agencyId: null, role: "owner" as const };
    expect(agencyUpsellFor(own, [own])).toBe(true);
    expect(agencyUpsellFor({ ...own, role: "editor" as const }, [own])).toBe(false);
    const client = {
      kind: "client",
      agencyId: "a",
      viaAgency: false,
      role: "admin" as const,
    };
    expect(agencyUpsellFor(client, [own, client])).toBe(false);
    expect(agencyUpsellFor(own, [own, client])).toBe(false);
    // The agency's own staff, seeing a client through the agency, still can.
    expect(agencyUpsellFor(own, [own, { ...client, viaAgency: true }])).toBe(true);
  });
});
