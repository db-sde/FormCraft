import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  archiveSlug,
  archiveTitle,
  moveErrorMessage,
  paymentName,
  turnedOffNames,
  workspaceAssetUrls,
} = await import("@/domains/forms/move");

const WS = "11111111-2222-4333-8444-555555555555";
const FORM = "66666666-7777-4888-8999-000000000000";
const FILE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("moving forms (P1 spec 12, part B)", () => {
  it("names the archive left behind, and gives it its own slug", () => {
    expect(archiveTitle("Site visit RSVP", new Date("2026-12-10T12:00:00Z"))).toBe(
      "Site visit RSVP (moved 10 Dec)",
    );
    expect(archiveTitle("x".repeat(300), new Date("2026-12-10T12:00:00Z"))).toHaveLength(
      200,
    );
    const slug = archiveSlug("site-visit-rsvp");
    expect(slug).toMatch(/^site-visit-rsvp-moved-[0-9a-f]{6}$/);
    expect(archiveSlug("a".repeat(81)).length).toBeLessThanOrEqual(81);
  });

  it("words what the move turned off", () => {
    expect(
      turnedOffNames(
        {
          archive_form_id: null,
          responses_left: 0,
          webhooks: [{ kind: "webhook", url: "https://hooks.example.com/x", config: {} }],
          connectors: ["airtable"],
          lookups: ["CRM"],
          sheets: true,
          meta_capi: true,
          payment_provider: "razorpay",
          redirects: 0,
          redirect_to: "",
        },
        "Razorpay",
      ),
    ).toEqual([
      "Google Sheets",
      "Razorpay",
      "Webhook to hooks.example.com",
      "Airtable",
      "Data lookup “CRM”",
      "Meta Conversions API",
    ]);
    expect(
      paymentName({
        provider: "razorpay",
        amount: 5,
        amountVariableId: null,
        currency: "inr",
        description: "Fee",
      }),
    ).toBe("Razorpay");
    expect(paymentName(null)).toBeNull();
  });

  it("finds the pictures a form keeps in its workspace's folder", () => {
    const base = "http://127.0.0.1:54321/storage/v1/object/public/theme-assets";
    const text = JSON.stringify({
      theme: { logoUrl: `${base}/${WS}/library/${FILE}.png` },
      questions: [
        { image: `${base}/${WS}/${FORM}/${FILE}.jpg` },
        { image: `${base}/other/${FILE}.png` },
      ],
    });
    expect(workspaceAssetUrls(text, WS)).toEqual([
      `${base}/${WS}/library/${FILE}.png`,
      `${base}/${WS}/${FORM}/${FILE}.jpg`,
    ]);
  });

  it("says why a move was refused", () => {
    expect(moveErrorMessage("not_admin_in_both")).toBe(
      "You need to be an admin in both workspaces to move a form.",
    );
    expect(moveErrorMessage("something else")).toBe("Couldn't move the form. Try again.");
  });
});
