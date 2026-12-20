import { describe, expect, it } from "vitest";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  checkLogic,
  freeName,
  pathIssueText,
  renameDuplicateNames,
} from "@/components/builder/logic/check-logic";
import { recallChoices } from "@/domains/logic/recall";
import { isNewKind } from "@/components/builder/question-meta";
import {
  blockDocument,
  blockSrc,
  WAIT_FOR_ANSWERS,
} from "@/domains/custom-code/block-page";
import { BLOCK_MIN_HEIGHT, heightProblem } from "@/domains/custom-code/rules";

/** Bug list group 8: builder, sharing and dashboard. */

const base = {
  schemaVersion: 1,
  meta: { title: "Quiz" },
  theme: {},
  logic: [],
  questions: [
    { id: "q1", type: "short_text", order: 0, label: "Your name", settings: {} },
    { id: "q2", type: "short_text", order: 1, label: "Your city", settings: {} },
    { id: "q3", type: "short_text", order: 2, label: "Anything else", settings: {} },
  ],
  endings: [
    { id: "end", title: "Thanks", isDefault: true },
    { id: "spare", title: "Never used" },
  ],
} as unknown as FormSchemaV1;

describe("logic check (HF-73)", () => {
  it("counts rule problems and path problems together", () => {
    const schema = {
      ...base,
      variables: [{ id: "v1", name: "score", type: "number" }],
      calculations: [
        {
          id: "c1",
          name: "score",
          format: { kind: "number", decimals: 0 },
          store: true,
        },
      ],
    } as unknown as FormSchemaV1;
    const check = checkLogic(schema);
    expect(check.rules.some((i) => i.code === "duplicate_name")).toBe(true);
    expect(check.paths.some((i) => i.kind === "unused_ending")).toBe(true);
    expect(check.count).toBe(check.rules.length + check.paths.length);
    const unused = check.paths.find((i) => i.kind === "unused_ending")!;
    expect(pathIssueText(unused)).toMatch(/“Never used” is never used/);
  });

  it("names a new score with the first free name", () => {
    const schema = {
      ...base,
      variables: [{ id: "v1", name: "score", type: "number" }],
      calculations: [
        {
          id: "c1",
          name: "score_2",
          format: { kind: "number", decimals: 0 },
          store: true,
        },
      ],
    } as unknown as FormSchemaV1;
    expect(freeName(schema, "score")).toBe("score_3");
    expect(freeName(base, "score")).toBe("score");
  });

  it("Fix renames the clash, keeping the URL field's name", () => {
    const schema = {
      ...base,
      variables: [{ id: "v1", name: "source", type: "number" }],
      hiddenFields: [{ name: "source" }],
    } as unknown as FormSchemaV1;
    const patch = renameDuplicateNames(schema);
    expect(patch.hiddenFields![0]!.name).toBe("source");
    expect(patch.variables![0]!.name).toBe("source_2");
    const fixed = { ...schema, ...patch } as FormSchemaV1;
    expect(checkLogic(fixed).rules.some((i) => i.code === "duplicate_name")).toBe(false);
  });
});

describe("@ recall (HF-72)", () => {
  it("offers earlier answers first, calculations after", () => {
    const schema = {
      ...base,
      calculations: [
        { id: "c1", name: "total", format: { kind: "number", decimals: 0 }, store: true },
      ],
    } as unknown as FormSchemaV1;
    const tokens = recallChoices(schema, "q3").map((c) => c.token);
    expect(tokens).toEqual(["{{answer:q1}}", "{{answer:q2}}", "{{calc:total}}"]);
  });
});

describe("labels (HF-79)", () => {
  it("the slider is tagged New with the other new types", () => {
    expect(isNewKind("slider", new Date("2026-12-20T00:00:00Z"))).toBe(true);
    expect(isNewKind("slider", new Date("2027-01-11T00:00:00Z"))).toBe(false);
  });
});

describe("HTML blocks (HF-77)", () => {
  it("can be as short as 20px", () => {
    expect(BLOCK_MIN_HEIGHT).toBe(20);
  });
  it("a block passed answers stays hidden until they come", () => {
    const page = blockDocument("<p>Hi</p>");
    expect(page).toContain(`wait=hash==="${WAIT_FOR_ANSWERS}"`);
    expect(page).toContain('root.style.visibility="hidden"');
  });
  it("a block loads with its answers in the address (retest HF-77)", () => {
    expect(blockSrc("/b/1", null)).toBe("/b/1");
    const src = blockSrc("/b/1", { name: "Ada & Co" });
    expect(src.startsWith(`/b/1${WAIT_FOR_ANSWERS}=`)).toBe(true);
    expect(
      JSON.parse(decodeURIComponent(src.slice(`/b/1${WAIT_FOR_ANSWERS}=`.length))),
    ).toEqual({ name: "Ada & Co" });
    // Too long for an address: it waits for the message instead.
    expect(blockSrc("/b/1", { long: "x".repeat(7000) })).toBe(`/b/1${WAIT_FOR_ANSWERS}`);
    // The page reads them before the owner's code.
    const page = blockDocument("<p>Hi</p>");
    expect(page.indexOf("window.haikuform.answers=first")).toBeLessThan(
      page.indexOf("<p>Hi</p>"),
    );
  });
  it("a height out of range says why (retest HF-77)", () => {
    expect(heightProblem(5)).toBe(`Minimum ${BLOCK_MIN_HEIGHT} px.`);
    expect(heightProblem(99999)).toMatch(/^Maximum \d+ px\.$/);
    expect(heightProblem(20.5)).toMatch(/^Use a whole number/);
  });
});
