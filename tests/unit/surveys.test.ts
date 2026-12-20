import { describe, expect, it } from "vitest";
import {
  audienceLine,
  cleanEmail,
  contactsFromTable,
  csvTable,
  decodeCsv,
  defaultEmail,
  fillTemplate,
  guessMapping,
  importReport,
  inWindow,
  messageHtml,
  nextWindowOpen,
  SendEmail,
  spreadMessage,
  spreadOverDays,
  zonedInstant,
} from "@/domains/surveys/model";
import {
  hashToken,
  inviteToken,
  readSignedRecipient,
  signedRecipient,
  TOKEN_PATTERN,
} from "@/domains/surveys/tokens";
import { surveyEmail, surveyFrom } from "@/domains/surveys/emails";
import { scrubEvent, scrubTokens } from "@/lib/observability/scrub";

const SECRET = "unit-test-secret-unit-test-secret-1234";
const ID = "5b0f0c3e-1f5a-4d1e-9c55-0b5f6a7c8d9e";

describe("contacts from a CSV (P3 spec 40)", () => {
  it("imports 1,240 of 1,243 rows and names the 3 bad ones by row", () => {
    const lines = ["Email,First name,Last name,Plan"];
    for (let i = 0; i < 1243; i += 1) {
      const row = i + 2;
      const bad = row === 18 || row === 140 || row === 977;
      lines.push(`${bad ? "not-an-email" : `person${i}@example.com`},P${i},R${i},Pro`);
    }
    const table = csvTable(lines.join("\r\n"));
    const guess = guessMapping(table[0]!);
    expect(guess).toEqual({ email: 0, firstName: 1, lastName: 2 });
    const { rows, skipped } = contactsFromTable(table, {
      email: 0,
      firstName: 1,
      lastName: 2,
      fields: [{ column: 3, name: "Plan" }],
    });
    expect(rows).toHaveLength(1240);
    expect(rows[0]).toMatchObject({ first_name: "P0", fields: { plan: "Pro" } });
    expect(importReport(rows.length, skipped)).toBe(
      "1,240 added, 3 skipped: not an email address (rows 17, 139, 976).",
    );
  });

  it("numbers rows under the header, says missing, and names merged rows (HF-109)", () => {
    const table = csvTable(
      "Email,Name\nasha@example.com,Asha\n,No email\nnot-an-email,Bad\nASHA@example.com,Again\n",
    );
    const { rows, skipped } = contactsFromTable(table, {
      email: 0,
      firstName: 1,
      fields: [],
    });
    expect(rows).toHaveLength(1);
    expect(importReport(rows.length, skipped)).toBe(
      "1 added, 2 skipped: missing email (row 2), not an email address (row 3). Row 4 has the same email as row 1, so they're merged.",
    );
  });

  it("merges duplicates, lower-cases addresses and reads quoted cells", () => {
    const table = csvTable(
      'email,name\n"Ananya@Example.com","Rao, Ananya"\nananya@example.com,Again\n',
    );
    const { rows } = contactsFromTable(table, { email: 0, firstName: 1, fields: [] });
    expect(rows).toEqual([
      {
        email: "ananya@example.com",
        first_name: "Rao, Ananya",
        last_name: undefined,
        fields: {},
      },
    ]);
  });

  it("reads UTF-16 tab-separated exports", () => {
    const text = "﻿Email\tName\nmeera@example.com\tMeera\n";
    // The byte-order mark comes first: FF FE.
    const bytes = new Uint8Array(Buffer.from(text, "utf16le"));
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xfe]);
    expect(csvTable(decodeCsv(bytes))).toEqual([
      ["Email", "Name"],
      ["meera@example.com", "Meera"],
    ]);
  });

  it("rejects what isn't an address", () => {
    expect(cleanEmail(" Meera@Example.COM ")).toBe("meera@example.com");
    for (const bad of ["", "meera", "a@b", "a b@c.com", "<x>@y.com", 5])
      expect(cleanEmail(bad)).toBeNull();
  });
});

describe("the email", () => {
  it("fills in fields with fallbacks and escapes the message", () => {
    expect(fillTemplate("Hi {{first_name|there}},", { email: "a@b.co" })).toBe(
      "Hi there,",
    );
    expect(
      fillTemplate("Hi {{ First_Name }}", { email: "a@b.co", first_name: "Ananya" }),
    ).toBe("Hi Ananya");
    expect(fillTemplate("{{city}}", { email: "a@b.co", fields: { city: "Pune" } })).toBe(
      "Pune",
    );
    expect(messageHtml("**Hi** <b>x</b> [site](https://example.com)")).toBe(
      '<p style="margin:0 0 12px"><strong>Hi</strong> &lt;b&gt;x&lt;/b&gt; <a href="https://example.com">site</a></p>',
    );
  });

  it("has one-click unsubscribe headers and a personal link", () => {
    const email = SendEmail.parse(defaultEmail("Lotus Fibre", "owner@lotusfibre.test"));
    const out = surveyEmail({
      email,
      contact: { email: "ananya@example.com", first_name: "Ananya" },
      subject: email.subject,
      links: {
        survey: "https://app.test/i/abc",
        unsubscribe: "https://app.test/u/x",
        oneClick: "https://app.test/api/surveys/unsubscribe?t=x",
        pixel: null,
      },
      from: surveyFrom("Lotus Fibre", null),
    });
    expect(out.headers).toEqual({
      "List-Unsubscribe": "<https://app.test/api/surveys/unsubscribe?t=x>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(out.html).toContain("This link is just for you. Please don't forward it.");
    expect(out.text).toContain("https://app.test/i/abc");
    expect(out.replyTo).toBe("owner@lotusfibre.test");
    expect(out.from).toMatch(/^Lotus Fibre </);
  });

  it("orders reminders", () => {
    const email = defaultEmail("W", "o@w.test");
    expect(
      SendEmail.safeParse({
        ...email,
        reminders: [
          { days: 3, subject: "a" },
          { days: 2, subject: "b" },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("links", () => {
  it("derives a 43-character token whose hash is stored", () => {
    const token = inviteToken(ID, SECRET);
    expect(token).toMatch(TOKEN_PATTERN);
    expect(inviteToken(ID, SECRET)).toBe(token);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("signs unsubscribe links for one purpose", () => {
    const link = signedRecipient("unsubscribe", ID, SECRET);
    expect(readSignedRecipient("unsubscribe", link, SECRET)).toBe(ID);
    expect(readSignedRecipient("open", link, SECRET)).toBeNull();
    const other = "6c1a1d4f-2a6b-4e2f-8d66-1c6a7b8d9e0f";
    expect(
      readSignedRecipient("unsubscribe", `${other}.${link.split(".")[1]}`, SECRET),
    ).toBeNull();
    expect(
      readSignedRecipient("unsubscribe", link, "another-secret-another-secret-1234"),
    ).toBeNull();
    expect(readSignedRecipient("unsubscribe", `${ID}.x`, SECRET)).toBeNull();
  });
});

describe("when it goes", () => {
  const tz = "Asia/Kolkata";
  const window = { start: 9 * 60, end: 19 * 60 };

  it("spreads 1,226 over two days under a 1,000 cap", () => {
    // 16 Dec, 11:00 in Kolkata.
    const start = zonedInstant("2026-12-16", 11 * 60, tz);
    const days = spreadOverDays({
      total: 1226,
      start,
      timeZone: tz,
      window,
      cap: 1000,
      usedOnStartDay: 0,
    });
    expect(days).toEqual([
      { date: "2026-12-16", count: 1000 },
      { date: "2026-12-17", count: 226 },
    ]);
    expect(spreadMessage(days, 1000, window)).toBe(
      "Your plan sends up to 1,000 a day. 1,000 go on 16 Dec and 226 on 17 Dec from 9:00 AM.",
    );
  });

  it("counts what went out today, and starts tomorrow after the window", () => {
    const evening = zonedInstant("2026-12-16", 20 * 60, tz);
    expect(inWindow(evening, tz, window)).toBe(false);
    expect(nextWindowOpen(evening, tz, window)).toBe(
      zonedInstant("2026-12-17", 9 * 60, tz),
    );
    const noon = zonedInstant("2026-12-16", 12 * 60, tz);
    expect(
      spreadOverDays({
        total: 500,
        start: noon,
        timeZone: tz,
        window,
        cap: 1000,
        usedOnStartDay: 800,
      }),
    ).toEqual([
      { date: "2026-12-16", count: 200 },
      { date: "2026-12-17", count: 300 },
    ]);
    expect(spreadMessage([{ date: "2026-12-16", count: 5 }], 1000, window)).toBeNull();
  });

  it("says who it reaches", () => {
    expect(
      audienceLine({
        reach: 1226,
        unsubscribed: 11,
        bounced: 3,
        complained: 0,
        suppressed: 0,
      }),
    ).toBe("1,226 will get it. 14 skipped: 11 unsubscribed, 3 bounced before.");
  });
});

describe("error reports", () => {
  it("never carry a link's key", () => {
    const token = inviteToken(ID, SECRET);
    const event = scrubEvent({
      request: {
        url: `https://app.test/i/${token}?embed=1`,
        query_string: `t=${ID}.abcdefghijklmnopqrstuv`,
        headers: { referer: `https://app.test/u/${ID}.abcdefghijklmnopqrstuv` },
      },
      transaction: `GET /e/${token}`,
    });
    expect(JSON.stringify(event)).not.toContain(token);
    expect(JSON.stringify(event)).not.toContain(ID);
    expect(event.request.url).toBe("https://app.test/i/[token]?embed=1");
    expect(scrubTokens("/forms/abc/share")).toBe("/forms/abc/share");
  });
});
