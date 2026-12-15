import { z } from "zod";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { Condition } from "@/domains/forms/schema/logic-model";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { formatAnswerValue } from "@/domains/responses/format";
import { isValidTimeZone, zoneOffsetMinutes } from "@/domains/logic/datetime";

/**
 * New-response alerts to Microsoft Teams and Discord (P2 spec 3), next to
 * Slack. The owner pastes a link (a Teams Workflows URL or a Discord
 * channel webhook); anyone holding it can post, so it's stored encrypted
 * and shown by its last 6 characters. Deliveries go through the webhook
 * queue (retries, backoff, the log); only the message differs.
 *
 * Each alert can be filtered (one of the form's conditions), shows up to
 * 8 chosen answers cut at 200 characters, links to the response (sign-in
 * needed), and can keep quiet overnight: alerts in the window are sent as
 * one summary when it ends. Files, signatures, recordings and payments are
 * never offered or sent.
 */

export type ChatKind = "teams" | "discord";
export const CHAT_KINDS: ChatKind[] = ["teams", "discord"];
export const CHAT_LABEL: Record<ChatKind, string> = {
  teams: "Microsoft Teams",
  discord: "Discord",
};
export const MAX_ALERTS_PER_FORM = 10;
export const MAX_ALERT_QUESTIONS = 8;
const MAX_VALUE = 200;

/** Teams Workflows (Power Automate) hosts. The old Office 365 connectors
 * are being retired, so their `webhook.office.com` links are refused. */
const TEAMS_HOSTS = [/\.logic\.azure\.com$/, /\.environment\.api\.powerplatform\.com$/];

export function chatUrlProblem(kind: ChatKind, raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return kind === "teams"
      ? "This isn't a Teams workflow link."
      : "This isn't a Discord webhook link.";
  }
  if (kind === "discord") {
    const ok =
      url.protocol === "https:" &&
      (url.hostname === "discord.com" || url.hostname === "discordapp.com") &&
      !url.port &&
      /^\/api\/webhooks\/\d{5,25}\/[A-Za-z0-9_-]{20,100}\/?$/.test(url.pathname) &&
      !url.search;
    return ok ? null : "This isn't a Discord webhook link.";
  }
  if (
    url.hostname.endsWith(".webhook.office.com") ||
    url.hostname === "outlook.office.com"
  )
    return "That's an old Office 365 connector link, which Microsoft is retiring. Make a Teams workflow instead (steps below).";
  const ok =
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    TEAMS_HOSTS.some((h) => h.test(url.hostname));
  return ok ? null : "This isn't a Teams workflow link.";
}

/** What the screen shows of a link: its host and last 6 characters. */
export function maskChatUrl(raw: string): string {
  const url = new URL(raw);
  const tail = raw.replace(/\/$/, "").slice(-6);
  return `https://${url.hostname}/…${tail}`;
}

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const QuietHours = z
  .object({
    start: HHMM,
    end: HHMM,
    timeZone: z.string().max(64).refine(isValidTimeZone),
  })
  .refine((q) => q.start !== q.end, "Quiet hours start and end at different times.");
export type QuietHours = z.infer<typeof QuietHours>;

export const AlertConfig = z.object({
  events: z.array(z.literal("response.completed")).default(["response.completed"]),
  /** Empty: the contact answers first, then others, up to 6. */
  questionIds: z.array(z.string().max(64)).max(MAX_ALERT_QUESTIONS).default([]),
  includeLink: z.boolean().default(true),
  condition: Condition.nullable().default(null),
  quietHours: QuietHours.nullable().default(null),
  /** The owner's name for it ("Sales leads channel"). */
  name: z.string().trim().max(80).default(""),
});
export type AlertConfig = z.infer<typeof AlertConfig>;

export function readAlertConfig(raw: unknown): AlertConfig {
  const parsed = AlertConfig.safeParse(raw ?? {});
  return parsed.success ? parsed.data : AlertConfig.parse({});
}

/** Never offered or sent: files, signatures, recordings, payments. */
const SENSITIVE = new Set([
  "file_upload",
  "signature",
  "media",
  "products",
  "booking",
  "consent",
  "repeat_group",
]);

export function alertable(q: Pick<QuestionV1, "type">): boolean {
  return !NON_ANSWERABLE_TYPES.has(q.type) && !SENSITIVE.has(q.type);
}

const CONTACT_FIRST = new Set(["contact_info", "email", "phone"]);

/** The answers an alert shows, as label and text. */
export function alertFacts(
  schema: FormSchemaV1,
  answers: Record<string, unknown>,
  questionIds: string[],
): { title: string; value: string }[] {
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  const answered = (q: QuestionV1) =>
    answers[q.id] !== undefined && answers[q.id] !== null && answers[q.id] !== "";
  const chosen = questionIds.length
    ? questionIds
        .map((id) => ordered.find((q) => q.id === id))
        .filter((q): q is QuestionV1 => Boolean(q && alertable(q)))
    : [
        ...ordered.filter(
          (q) => alertable(q) && answered(q) && CONTACT_FIRST.has(q.type),
        ),
        ...ordered.filter(
          (q) =>
            alertable(q) &&
            answered(q) &&
            !CONTACT_FIRST.has(q.type) &&
            /name/i.test(q.label),
        ),
        ...ordered.filter(
          (q) =>
            alertable(q) &&
            answered(q) &&
            !CONTACT_FIRST.has(q.type) &&
            !/name/i.test(q.label),
        ),
      ].slice(0, 6);
  return chosen.slice(0, MAX_ALERT_QUESTIONS).map((q) => {
    const raw = answers[q.id];
    const text = answered(q) ? formatAnswerValue(q, raw) : "—";
    return {
      title: (q.label.trim() || "Untitled").slice(0, 100),
      value: text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE - 1)}…` : text || "—",
    };
  });
}

/** Teams Workflows take an Adaptive Card (1.4) wrapped as a message. */
export function teamsMessage(input: {
  title: string;
  facts: { title: string; value: string }[];
  url: string | null;
  linkLabel?: string;
}) {
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            {
              type: "TextBlock",
              text: input.title,
              weight: "Bolder",
              size: "Medium",
              wrap: true,
            },
            ...(input.facts.length ? [{ type: "FactSet", facts: input.facts }] : []),
          ],
          ...(input.url
            ? {
                actions: [
                  {
                    type: "Action.OpenUrl",
                    title: input.linkLabel ?? "Open response",
                    url: input.url,
                  },
                ],
              }
            : {}),
        },
      },
    ],
  };
}

/** Discord: one embed. `allowed_mentions` stops an answer like
 * "@everyone" from pinging anyone; fields fit Discord's limits. */
export function discordMessage(input: {
  title: string;
  facts: { title: string; value: string }[];
  url: string | null;
}) {
  return {
    username: "Haikuform",
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: input.title.slice(0, 256),
        color: 0xe5484d,
        ...(input.url ? { url: input.url } : {}),
        fields: input.facts.slice(0, 25).map((f) => ({
          name: f.title.slice(0, 256),
          value: f.value.slice(0, 1024) || "—",
          inline: f.value.length <= 40,
        })),
      },
    ],
  };
}

export function chatMessage(
  kind: ChatKind,
  input: {
    title: string;
    facts: { title: string; value: string }[];
    url: string | null;
    linkLabel?: string;
  },
) {
  return kind === "teams" ? teamsMessage(input) : discordMessage(input);
}

/** Minutes since local midnight in a zone. */
function localMinutes(instant: number, timeZone: string): number {
  const local = instant + zoneOffsetMinutes(timeZone, instant) * 60_000;
  const d = new Date(local);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * When quiet hours are on and `instant` falls in them, the moment they
 * end (the summary goes then); otherwise null. Windows may cross
 * midnight (22:00 to 07:00).
 */
export function quietUntil(quiet: QuietHours | null, instant: number): Date | null {
  if (!quiet) return null;
  const now = localMinutes(instant, quiet.timeZone);
  const start = toMinutes(quiet.start);
  const end = toMinutes(quiet.end);
  const inside = start < end ? now >= start && now < end : now >= start || now < end;
  if (!inside) return null;
  // Minutes until the end, then the exact instant (daylight saving shifts
  // are corrected by reading the local time again).
  const wait = (end - now + 24 * 60) % (24 * 60);
  let at = instant - (instant % 60_000) + wait * 60_000;
  const drift = localMinutes(at, quiet.timeZone) - end;
  if (drift !== 0 && Math.abs(drift) <= 120) at -= drift * 60_000;
  return new Date(at);
}
