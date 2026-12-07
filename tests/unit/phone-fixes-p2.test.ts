import { describe, expect, it } from "vitest";
import { niceScale } from "@/components/admin/bar-chart";
import { featureAnchor } from "@/domains/marketing/features";
import { previewFromSchema } from "@/domains/forms/queries";
import { uiStrings } from "@/domains/forms/i18n";

describe("phone fixes P2", () => {
  it("tops a chart's axis just above the peak in round steps (P2-10)", () => {
    expect(niceScale(120)).toEqual({ top: 125, step: 25 });
    expect(niceScale(100)).toEqual({ top: 120, step: 20 });
    expect(niceScale(7)).toEqual({ top: 8, step: 2 });
    expect(niceScale(3)).toEqual({ top: 4, step: 1 });
    expect(niceScale(0)).toEqual({ top: 4, step: 1 });
  });

  it("gives each feature its own anchor (P2-12)", () => {
    expect(featureAnchor("Logic and branching")).toBe("feature-logic-and-branching");
    expect(featureAnchor("AI form writer")).toBe("feature-ai-form-writer");
  });

  it("draws an old default form's card in Haikuform's look (P2-11)", () => {
    const old = previewFromSchema({ theme: {}, questions: [] });
    expect(old.theme.primaryColor).toBe("#C93A23");
    const chosen = previewFromSchema({
      theme: { primaryColor: "#0f172a", backgroundColor: "#fafafa" },
      questions: [],
    });
    expect(chosen.theme.primaryColor).toBe("#0f172a");
  });

  it("says the response was sent in every language (P2-1)", () => {
    expect(uiStrings("en").responseSent).toBe("Your response has been sent.");
    expect(uiStrings("fr").responseSent).not.toBe(uiStrings("en").responseSent);
  });
});
