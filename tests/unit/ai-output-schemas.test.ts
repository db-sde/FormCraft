import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { z } from "zod";
import {
  jsonOutputFormat,
  MAX_UNION_FIELDS,
  unionFieldCount,
} from "@/domains/ai/output-format";
import {
  EditDraftReply,
  fromEditReply,
  type EditDraftReply as Reply,
} from "@/domains/ai/form-edit";
import { FormDraft } from "@/domains/ai/form-draft";
import { RuleDraft } from "@/domains/ai/rule-draft";
import {
  AnalysisReply,
  FollowUpReply,
  ReviewReply,
  SummaryReply,
} from "@/domains/ai/response-analysis";
import { Reply as TranslationReply } from "@/domains/translation/translate";
import { ModelReply } from "@/domains/chat-forms/prompt";

/**
 * Bug list HF-30: the API refuses (400) an output schema with more than
 * 16 fields that may be null, before the model runs. Edit with AI had
 * 22, so it never worked. Every schema the app asks a model to fill
 * stays under the limit.
 */
const SCHEMAS: Record<string, z.ZodType> = {
  EditDraftReply,
  FormDraft,
  RuleDraft,
  AnalysisReply,
  SummaryReply,
  ReviewReply,
  FollowUpReply,
  TranslationReply,
  ModelReply,
};

describe("AI output schemas (HF-30)", () => {
  it.each(Object.entries(SCHEMAS))("%s fits the API's union limit", (_, schema) => {
    expect(unionFieldCount(jsonOutputFormat(schema).schema)).toBeLessThanOrEqual(
      MAX_UNION_FIELDS,
    );
  });

  it("counts anyOf and type arrays, nested ones too", () => {
    expect(
      unionFieldCount({
        type: "object",
        properties: {
          a: { type: ["string", "null"] },
          b: { anyOf: [{ type: "integer" }, { type: "null" }] },
          c: {
            type: "array",
            items: { type: "object", properties: { d: { type: ["boolean", "null"] } } },
          },
          e: { type: "string" },
        },
      }),
    ).toBe(3);
  });

  it("turns the model's reply into the edit the engine applies", () => {
    const op = {
      op: "update_question" as const,
      questionNumber: 2,
      afterNumber: -1,
      type: "keep" as const,
      label: "",
      description: null,
      required: true,
      options: [],
      title: "",
      endingId: "",
      primaryColor: "",
      backgroundColor: "",
      fontFamily: "keep",
      buttonStyle: "keep" as const,
      rules: [],
    };
    const reply: Reply = {
      possible: true,
      reason: "",
      summary: "Makes question 2 required and adds a phone question.",
      operations: [
        op,
        {
          ...op,
          op: "add_question",
          questionNumber: -1,
          afterNumber: 2,
          type: "phone",
          label: "Your phone?",
          required: null,
        },
      ],
    };
    expect(EditDraftReply.safeParse(reply).success).toBe(true);
    const draft = fromEditReply(reply);
    expect(draft.operations[0]).toMatchObject({
      questionNumber: 2,
      afterNumber: null,
      type: null,
      label: null,
      required: true,
      fontFamily: null,
      buttonStyle: null,
      rule: null,
    });
    expect(draft.operations[1]).toMatchObject({
      op: "add_question",
      questionNumber: null,
      afterNumber: 2,
      type: "phone",
      label: "Your phone?",
    });
  });
});
