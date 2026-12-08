import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { toXlsx } from "@/domains/exports/xlsx";
import { readableRecall } from "@/domains/logic/recall-pattern";
import { questionColumnLabel } from "@/domains/responses/format";
import { zoneLabel, zoneShort } from "@/lib/admin/format";
import { describe as describeEntry, type AuditEntry } from "@/lib/admin/events";

/** QA run 24 (7-8 Dec 2026): the fixes that are plain functions. */

function sheetXml(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18);
    const nameLength = buf.readUInt16LE(at + 26);
    const extra = buf.readUInt16LE(at + 28);
    const name = buf.subarray(at + 30, at + 30 + nameLength).toString("utf8");
    const start = at + 30 + nameLength + extra;
    if (name === "xl/worksheets/sheet1.xml")
      return inflateRawSync(buf.subarray(start, start + size)).toString("utf8");
    at = start + size;
  }
  throw new Error("no sheet");
}

describe("Excel quote prefix whatever the value's type (FC17-P18)", () => {
  it("marks a one-item list that reads as a formula", () => {
    const sheet = sheetXml(
      toXlsx(["Pick"], [{ Pick: ["=1+1"] }, { Pick: ["Fine"] }, { Pick: 5 }], "R"),
    );
    expect(sheet).toMatch(/<c r="A2" s="2" t="inlineStr">/);
    expect(sheet).toMatch(/<c r="A3" t="inlineStr">/);
    expect(sheet).toContain('<c r="A4"><v>5</v></c>');
  });
});

describe("recall placeholders in the creator's lists (FC24-17)", () => {
  const questions = [
    { id: "q1", label: "What's your name?" },
    { id: "q2", label: "A very long question label that goes on and on" },
  ];

  it("shows the recalled question, clipped, instead of the raw token", () => {
    expect(readableRecall("Thanks, {{answer:q1}}.", questions)).toBe(
      "Thanks, [What's your name?].",
    );
    expect(readableRecall("Re {{answer:q2}}", questions)).toBe(
      "Re [A very long question label…]",
    );
    expect(readableRecall("Gone {{answer:zz}}", questions)).toBe("Gone [an answer]");
    expect(readableRecall("Total {{calc:total}}, {{score}}", questions)).toBe(
      "Total [total], [score]",
    );
    expect(readableRecall("No tokens", questions)).toBe("No tokens");
  });

  it("names response columns the same way", () => {
    const q = { id: "q3", type: "short_text", label: "And you, {{answer:q1}}?" };
    expect(
      questionColumnLabel(
        q as Parameters<typeof questionColumnLabel>[0],
        questions as Parameters<typeof questionColumnLabel>[1],
      ),
    ).toContain("[What's your name?]");
  });
});

describe("admin clock times name their zone (RT2-02)", () => {
  it("is the short name, or the offset when there is none", () => {
    const at = new Date("2026-12-08T05:30:00Z");
    expect(zoneShort("Asia/Kolkata", "en-US", at)).toBe("IST");
    expect(zoneLabel("Asia/Kolkata", "en-US", at)).toBe("IST (UTC+5:30)");
    expect(zoneShort("UTC", "en-US", at)).toMatch(/^UTC(\+0)?$/);
  });
});

describe("notice rows in the audit trail (AD24-08)", () => {
  const base: AuditEntry = {
    id: 1,
    at: "2026-12-08T05:30:00Z",
    action: "message.drafted",
    outcome: "succeeded",
    reason: null,
    target_type: "message",
    target_id: "m1",
    workspace_id: null,
    staff_name: "Asha",
    actor_email: null,
    details: { kind: "service", recipients: 1 },
  };
  const words = (e: AuditEntry) =>
    describeEntry(e)
      .parts.map((p) => (typeof p === "string" ? p : p.text))
      .join("");

  it("names the notice and who it was for", () => {
    const named = {
      ...base,
      target_message_subject: "Planned maintenance",
      target_message_audience: "QA Business",
    };
    expect(words(named)).toBe(
      "drafted a service notice “Planned maintenance” for 1 owner (to QA Business)",
    );
    expect(words({ ...named, action: "message.cancelled" })).toBe(
      "cancelled the notice “Planned maintenance” (to QA Business)",
    );
  });

  it("still reads without them (rows from before migration 111)", () => {
    expect(words({ ...base, action: "message.cancelled" })).toBe("cancelled the notice");
  });
});
