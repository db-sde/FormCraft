import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  MAX_ATTEMPTS,
  failureOutcome,
  ownerEmailKey,
  ownerEmailState,
  suppressedMessage,
  timelineLine,
} from "@/domains/notifications/owner-rules";
import { buildOwnerResponseEmail } from "@/domains/notifications/template";
import { readEmailEvent, verifyEmailEvent } from "@/domains/notifications/email-events";

describe("owner email rules (P0-8)", () => {
  it("keys one email per response and recipient, whatever the case", () => {
    expect(ownerEmailKey("r1", " Owner@Example.com ")).toBe("r1:owner@example.com");
    expect(ownerEmailKey("r1", "a@x.com")).not.toBe(ownerEmailKey("r2", "a@x.com"));
  });

  it("retries after 1, 5 and 30 minutes, then fails", () => {
    const now = Date.parse("2026-12-07T10:00:00Z");
    const at = (n: number) => {
      const o = failureOutcome(n, now);
      return o.status === "retrying"
        ? (Date.parse(o.nextAttemptAt) - now) / 60_000
        : null;
    };
    expect([at(1), at(2), at(3)]).toEqual([1, 5, 30]);
    expect(MAX_ATTEMPTS).toBe(4);
    expect(failureOutcome(4, now)).toEqual({ status: "failed" });
  });

  it("shows a form as not sending only while its latest attempt failed", () => {
    expect(
      ownerEmailState({ enabled: true, consecutiveFailures: 0, lastSuccessAt: "x" }),
    ).toBe("sending");
    expect(
      ownerEmailState({ enabled: true, consecutiveFailures: 2, lastSuccessAt: "x" }),
    ).toBe("not_sending");
    expect(
      ownerEmailState({ enabled: false, consecutiveFailures: 2, lastSuccessAt: null }),
    ).toBe("off");
    expect(
      ownerEmailState({ enabled: true, consecutiveFailures: 0, lastSuccessAt: null }),
    ).toBe("waiting");
  });

  it("never says Skipped without a reason on the timeline", () => {
    expect(
      timelineLine({ status: "sent", recipient: "o@x.com", last_error: null }),
    ).toEqual({ title: "Email to o@x.com: Sent", outcome: "ok" });
    expect(
      timelineLine({ status: "retrying", recipient: "o@x.com", last_error: "Timeout" }),
    ).toMatchObject({ title: "Email to o@x.com: Retrying", detail: "Timeout" });
    const failed = timelineLine({
      status: "failed",
      recipient: "o@x.com",
      last_error: null,
    });
    expect(failed.title).toBe("Email to o@x.com: Failed");
    expect(failed.detail).toBeTruthy();
    expect(suppressedMessage("o@x.com")).toBe(
      "We couldn't deliver to o@x.com. Check it in Integrations > Email.",
    );
  });
});

describe("buildOwnerResponseEmail", () => {
  const base = {
    formTitle: "Customer Feedback",
    submittedAt: "2026-12-07T16:41:00.000Z",
    responseUrl: "https://app.example.com/forms/f/responses/r",
    settingsUrl: "https://app.example.com/forms/f/integrations?section=email",
    recipient: "owner@example.com",
  };

  it("has the subject, the answers, the button and a plain-text part", () => {
    const email = buildOwnerResponseEmail({
      ...base,
      answers: [
        { label: "Your name", value: "Asha" },
        { label: "CV", value: "cv.pdf", href: base.responseUrl },
      ],
    });
    expect(email.subject).toBe("New response to Customer Feedback");
    expect(email.html).toContain("View full response");
    expect(email.html).toContain("Asha");
    expect(email.html).toContain(`href="${base.responseUrl}"`);
    expect(email.html).toContain("Manage notification emails");
    expect(email.html.toLowerCase()).toContain("#c93a23");
    expect(email.text).toContain("Your name\nAsha");
    expect(email.text).toContain(base.responseUrl);
    expect(email.text).toContain(base.settingsUrl);
    expect(email.text).not.toContain("<");
  });

  it("leaves answers out of a confidential form's email", () => {
    const email = buildOwnerResponseEmail({ ...base, answers: null });
    expect(email.html).toContain("confidential");
    expect(email.text).not.toContain("Your name");
  });

  it("escapes answers and keeps the subject on one line", () => {
    const email = buildOwnerResponseEmail({
      ...base,
      formTitle: "Hi\r\nBcc: x@y.com",
      answers: [{ label: "<b>Q</b>", value: "<script>alert(1)</script>" }],
    });
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
  });
});

describe("email provider events (bounces)", () => {
  const secret = `whsec_${Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")}`;
  const sign = (id: string, ts: string, body: string) =>
    `v1,${createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
      .update(`${id}.${ts}.${body}`)
      .digest("base64")}`;
  const now = Date.parse("2026-12-07T10:00:00Z");
  const ts = String(now / 1000);
  const body = JSON.stringify({ type: "email.bounced", data: { email_id: "m1" } });

  it("accepts a correctly signed event and refuses anything else", () => {
    const headers = { id: "msg_1", timestamp: ts, signature: sign("msg_1", ts, body) };
    expect(verifyEmailEvent(body, headers, secret, now)).toBe(true);
    expect(verifyEmailEvent(`${body} `, headers, secret, now)).toBe(false);
    expect(verifyEmailEvent(body, { ...headers, id: "msg_2" }, secret, now)).toBe(false);
    expect(verifyEmailEvent(body, headers, secret, now + 10 * 60_000)).toBe(false);
    expect(verifyEmailEvent(body, { ...headers, signature: null }, secret, now)).toBe(
      false,
    );
  });

  it("tells hard bounces from soft ones, and reads complaints", () => {
    expect(
      readEmailEvent({
        type: "email.bounced",
        data: {
          email_id: "m1",
          to: ["A@x.com"],
          bounce: { type: "Permanent", message: "No such user" },
        },
      }),
    ).toEqual({
      kind: "hard_bounce",
      messageId: "m1",
      to: ["a@x.com"],
      message: "No such user",
    });
    expect(
      readEmailEvent({
        type: "email.bounced",
        data: { email_id: "m1", bounce: { type: "Transient" } },
      }).kind,
    ).toBe("soft_bounce");
    expect(
      readEmailEvent({
        type: "email.complained",
        data: { email_id: "m2", to: "b@x.com" },
      }),
    ).toEqual({ kind: "complaint", messageId: "m2", to: ["b@x.com"] });
    // Opens count for survey sends (P3 spec 40); clicks still don't.
    expect(
      readEmailEvent({ type: "email.opened", data: { email_id: "m3" } }),
    ).toMatchObject({
      kind: "opened",
      messageId: "m3",
    });
    expect(readEmailEvent({ type: "email.clicked", data: { email_id: "m3" } }).kind).toBe(
      "ignored",
    );
  });
});
