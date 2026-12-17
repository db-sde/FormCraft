import { describe, expect, it } from "vitest";
import {
  SmtpInput,
  cleanReply,
  emailLabel,
  explainSmtpError,
  hostProblem,
  inputProblem,
  maskAddress,
  securityFor,
  spfLookupTerms,
} from "@/domains/smtp/settings";

/** Custom SMTP (P3 spec 39): the pure rules. */
const ctx = { host: "smtp.zoho.in", port: 587, fromAddress: "support@lotusfibre.in" };

const input = (extra: Record<string, unknown> = {}) => ({
  host: "smtp.zoho.in",
  port: 587,
  username: "support@lotusfibre.in",
  password: "secret",
  fromName: "Lotus Fibre",
  fromAddress: "support@lotusfibre.in",
  replyTo: "",
  dkimSelector: "zmail",
  hourlyLimit: 200,
  fallback: "haikuform",
  ...extra,
});

describe("SMTP settings", () => {
  it("sets security from the port", () => {
    expect(securityFor(587)).toBe("STARTTLS");
    expect(securityFor(2525)).toBe("STARTTLS");
    expect(securityFor(465)).toBe("TLS");
  });

  it("takes host names only, never IP addresses or local names", () => {
    expect(hostProblem("smtp.zoho.in")).toBeNull();
    expect(hostProblem("10.0.0.5")).toBe(
      "Use the server's host name, not an IP address.",
    );
    expect(hostProblem("::1")).toBe("Use the server's host name, not an IP address.");
    expect(hostProblem("localhost")).toBe("That isn't a host name, like smtp.zoho.in.");
    expect(hostProblem("mail.corp.internal")).toBe(
      "This host points to a private address, which we can't connect to.",
    );
  });

  it("refuses port 25 with the reason, and other ports", () => {
    const p25 = SmtpInput.safeParse(input({ port: 25 }));
    expect(p25.success).toBe(false);
    expect(inputProblem(p25.error!)).toBe(
      "Port 25 is blocked by most cloud hosts. Use 587.",
    );
    expect(inputProblem(SmtpInput.safeParse(input({ port: 2526 })).error!)).toBe(
      "Use port 587, 465 or 2525.",
    );
    expect(SmtpInput.safeParse(input()).success).toBe(true);
    expect(SmtpInput.safeParse(input({ password: null })).success).toBe(true);
  });

  it("checks the limit and addresses", () => {
    expect(inputProblem(SmtpInput.safeParse(input({ hourlyLimit: 9 })).error!)).toBe(
      "The sending limit is 10 to 5,000 an hour.",
    );
    expect(SmtpInput.safeParse(input({ hourlyLimit: 5000 })).success).toBe(true);
    expect(inputProblem(SmtpInput.safeParse(input({ fromAddress: "nope" })).error!)).toBe(
      "Enter the From address, like support@lotusfibre.in.",
    );
    expect(SmtpInput.safeParse(input({ username: "x".repeat(201) })).success).toBe(false);
    expect(SmtpInput.safeParse(input({ password: "x".repeat(501) })).success).toBe(false);
  });
});

describe("SMTP replies in words", () => {
  it("explains sign-in, sender, certificate, Microsoft 365 and reachability", () => {
    expect(
      explainSmtpError(
        { code: "EAUTH", responseCode: 535, response: "535 5.7.8 Authentication failed" },
        ctx,
      ),
    ).toEqual({
      kind: "server",
      message:
        "smtp.zoho.in refused the username or password (535). For Google Workspace and Zoho with two-step sign-in, use an app password.",
      reply: "535 5.7.8 Authentication failed",
    });
    expect(
      explainSmtpError(
        { code: "EENVELOPE", command: "MAIL FROM", responseCode: 553 },
        ctx,
      ).message,
    ).toBe(
      "smtp.zoho.in won't let this username send as support@lotusfibre.in (553). Use the address the account owns.",
    );
    expect(
      explainSmtpError(
        { code: "ESOCKET", cause: { code: "CERT_HAS_EXPIRED" } },
        {
          ...ctx,
          host: "mail.lotusfibre.in",
          expiredOn: "2 Dec 2026",
        },
      ).message,
    ).toBe("The certificate for mail.lotusfibre.in isn't valid (expired 2 Dec 2026).");
    expect(
      explainSmtpError(
        {
          code: "EAUTH",
          responseCode: 535,
          response:
            "535 5.7.139 Authentication unsuccessful, SmtpClientAuthentication is disabled for the Mailbox.",
        },
        ctx,
      ).message,
    ).toBe(
      "Microsoft 365 has SMTP sign-in turned off for this mailbox. An admin can turn on 'Authenticated SMTP' for it.",
    );
    expect(explainSmtpError({ code: "ETIMEDOUT" }, ctx)).toMatchObject({
      kind: "temp",
      message:
        "Couldn't reach smtp.zoho.in on port 587 within 10 seconds. Check the host and port.",
    });
  });

  it("sorts recipient failures from temporary ones", () => {
    expect(
      explainSmtpError({ code: "EENVELOPE", command: "RCPT TO", responseCode: 550 }, ctx)
        .kind,
    ).toBe("perm");
    expect(
      explainSmtpError({ code: "EENVELOPE", command: "RCPT TO", responseCode: 451 }, ctx)
        .kind,
    ).toBe("temp");
  });

  it("keeps replies to one line, 300 characters, and never the password", () => {
    expect(cleanReply("250 OK\r\n queued as 1234", null)).toBe("250 OK queued as 1234");
    expect(cleanReply("535 bad hunter2 here", "hunter2")).toBe("535 bad ••• here");
    expect(cleanReply("x".repeat(400))!.length).toBe(300);
    expect(cleanReply("")).toBeNull();
  });
});

describe("the log and DNS", () => {
  it("names emails without whole addresses", () => {
    expect(maskAddress("meera.iyer@outlook.com")).toBe("meera.i…@outlook.com");
    expect(maskAddress("raj@x.in")).toBe("raj@x.in");
    expect(emailLabel("confirmation", ["meera.iyer@outlook.com"])).toBe(
      "Confirmation to meera.i…@outlook.com",
    );
    expect(emailLabel("notification", ["a@b.c"])).toBe("New response alert");
  });

  it("counts the SPF terms that cost a lookup", () => {
    expect(spfLookupTerms("v=spf1 include:zoho.in ~all")).toEqual({
      includes: ["zoho.in"],
      count: 1,
    });
    expect(
      spfLookupTerms("v=spf1 a mx ip4:1.2.3.4 include:_spf.google.com -all"),
    ).toEqual({
      includes: ["_spf.google.com"],
      count: 3,
    });
    expect(spfLookupTerms("v=spf1 redirect=_spf.example.com").count).toBe(1);
  });
});
