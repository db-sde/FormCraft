import { describe, expect, it } from "vitest";
import {
  alertable,
  alertFacts,
  chatUrlProblem,
  discordMessage,
  maskChatUrl,
  quietUntil,
  readAlertConfig,
  teamsMessage,
} from "@/domains/webhooks/chat-alerts";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/** Teams and Discord alerts (P2 spec 3): which links are taken, what the
 * messages look like, and when quiet hours end. */

const DISCORD =
  "https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz_-0123456789";
const TEAMS =
  "https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?api-version=2016-06-01&sig=xyz";
const TEAMS_NEW =
  "https://default1234.56.environment.api.powerplatform.com/powerautomate/automations/direct/workflows/abc/triggers/manual/paths/invoke?api-version=1&sig=xyz";

describe("chatUrlProblem", () => {
  it("takes Discord channel webhooks and nothing else", () => {
    expect(chatUrlProblem("discord", DISCORD)).toBeNull();
    expect(
      chatUrlProblem("discord", DISCORD.replace("discord.com", "discordapp.com")),
    ).toBeNull();
    for (const bad of [
      DISCORD.replace("https:", "http:"),
      DISCORD.replace("discord.com", "evil.com"),
      DISCORD.replace("discord.com", "discord.com.evil.com"),
      "https://discord.com/channels/1/2",
      `${DISCORD}?wait=true`,
      "not a link",
    ])
      expect(chatUrlProblem("discord", bad)).toBe("This isn't a Discord webhook link.");
  });

  it("takes Teams workflow links and turns away the retired connectors", () => {
    // :443 is the default port, so the URL has none.
    expect(chatUrlProblem("teams", TEAMS)).toBeNull();
    expect(chatUrlProblem("teams", TEAMS_NEW)).toBeNull();
    expect(
      chatUrlProblem(
        "teams",
        "https://contoso.webhook.office.com/webhookb2/abc/IncomingWebhook/def",
      ),
    ).toMatch(/old Office 365 connector link/);
    expect(chatUrlProblem("teams", "https://logic.azure.com.evil.com/x")).toBe(
      "This isn't a Teams workflow link.",
    );
    expect(chatUrlProblem("teams", DISCORD)).toBe("This isn't a Teams workflow link.");
  });

  it("shows only the host and the last 6 characters", () => {
    expect(maskChatUrl(DISCORD)).toBe("https://discord.com/…456789");
    expect(maskChatUrl(DISCORD)).not.toContain("AbCdEf");
  });
});

const schema = {
  questions: [
    { id: "q_note", type: "long_text", order: 0, label: "Anything else?", settings: {} },
    { id: "q_name", type: "short_text", order: 1, label: "Full name", settings: {} },
    { id: "q_email", type: "email", order: 2, label: "Email", settings: {} },
    { id: "q_file", type: "file_upload", order: 3, label: "ID proof", settings: {} },
    { id: "q_sig", type: "signature", order: 4, label: "Sign", settings: {} },
  ],
} as unknown as FormSchemaV1;

describe("alertFacts", () => {
  it("puts contact answers first and never sends files or signatures", () => {
    const facts = alertFacts(
      schema,
      {
        q_note: "x".repeat(500),
        q_name: "Priya Shah",
        q_email: "priya@example.com",
        q_file: ["file-1"],
        q_sig: "sig-1",
      },
      [],
    );
    expect(facts.map((f) => f.title)).toEqual(["Email", "Full name", "Anything else?"]);
    expect(facts[2].value.length).toBeLessThanOrEqual(200);
    expect(alertable({ type: "file_upload" })).toBe(false);
    expect(alertable({ type: "short_text" })).toBe(true);
  });

  it("keeps the owner's order when they picked answers", () => {
    const facts = alertFacts(
      schema,
      { q_note: "Call after 6", q_name: "Priya Shah", q_file: ["f"] } as never,
      ["q_note", "q_name", "q_file"],
    );
    expect(facts.map((f) => f.title)).toEqual(["Anything else?", "Full name"]);
  });
});

describe("messages", () => {
  const facts = [{ title: "Note", value: "@everyone <@123> hello" }];

  it("Discord pings nobody, whatever the answers say", () => {
    const body = discordMessage({ title: "New response: Enquiry", facts, url: null }) as {
      allowed_mentions: unknown;
      embeds: { url?: string }[];
    };
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds[0]).not.toHaveProperty("url");
  });

  it("Teams gets an Adaptive Card 1.4 with a link button", () => {
    const body = teamsMessage({
      title: "New response: Enquiry",
      facts,
      url: "https://app.example/forms/f/responses/r",
    }) as { attachments: { content: { version: string; actions: { url: string }[] } }[] };
    expect(body.attachments[0].content.version).toBe("1.4");
    expect(body.attachments[0].content.actions[0].url).toBe(
      "https://app.example/forms/f/responses/r",
    );
  });
});

describe("quiet hours", () => {
  const night = { start: "22:00", end: "07:00", timeZone: "Asia/Kolkata" };

  it("holds an alert at 23:30 IST until 07:00 IST", () => {
    const at = Date.parse("2026-12-15T18:00:00Z"); // 23:30 IST
    expect(quietUntil(night, at)?.toISOString()).toBe("2026-12-16T01:30:00.000Z");
  });

  it("sends at once outside the window", () => {
    expect(quietUntil(night, Date.parse("2026-12-15T06:30:00Z"))).toBeNull(); // 12:00 IST
    expect(quietUntil(null, Date.now())).toBeNull();
  });

  it("follows daylight saving in the owner's zone", () => {
    // London, the night the clocks go back (26 Oct 2025, 02:00 BST → 01:00 GMT).
    const london = { start: "23:00", end: "08:00", timeZone: "Europe/London" };
    const at = Date.parse("2025-10-25T22:30:00Z"); // 23:30 BST
    expect(quietUntil(london, at)?.toISOString()).toBe("2025-10-26T08:00:00.000Z");
  });

  it("reads old or broken settings safely", () => {
    const config = readAlertConfig({
      questionIds: "nope",
      quietHours: { start: "25:00" },
    });
    expect(config.questionIds).toEqual([]);
    expect(config.quietHours).toBeNull();
    expect(config.includeLink).toBe(true);
  });
});
