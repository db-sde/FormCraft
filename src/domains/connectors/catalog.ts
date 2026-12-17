import { z } from "zod";

/**
 * The business apps a form can send responses to (master spec Phase 6),
 * as the Integrations page shows them: what each needs to know (its
 * settings) and how they're picked. Safe to import in the browser; the
 * server-side halves are in ./providers.
 */

export type Choice = { id: string; name: string };

/** A destination field, as the app describes it. Unsupported ones (a
 * formula, an attachment, a link to another record…) are listed so the
 * creator sees why they can't be filled. */
export type FieldInfo = {
  key: string;
  label: string;
  type: string;
  required: boolean;
  supported: boolean;
  /** Extra traits a setting can filter on ("externalId"). */
  tags?: string[];
};

export function fieldMatches(field: FieldInfo, types: string[] | undefined): boolean {
  return (
    !types ||
    types.includes(field.type) ||
    (field.tags ?? []).some((t) => types.includes(t))
  );
}

export type SettingSpec = {
  key: string;
  label: string;
  help?: string;
  /** Shown only while this switch setting is on (a confirmation email
   * only with double opt-in). */
  when?: string;
  /** Shown only on an outcome quiz (P3 spec 56). */
  outcomeQuiz?: boolean;
} & (
  | {
      kind: "choice";
      /** What to load from the app (bases, tables, databases…). */
      source: string;
      /** A setting this one depends on (a base's tables). */
      parent?: string;
      optional?: boolean;
    }
  | { kind: "static"; options: Choice[] }
  /** A field of the destination, limited to these types. */
  | { kind: "field"; types?: string[]; optional?: boolean }
  /** A question of the form, of these types. `prefer: "consent"` picks
   * the form's consent question (spec 5) for a new link. */
  | { kind: "question"; types: string[]; optional?: boolean; prefer?: "consent" }
  /** Any mapping source (an email answer). */
  | { kind: "source" }
  | { kind: "switch"; default?: boolean }
  | { kind: "tags" }
  /** Short text typed in (an event name). */
  | { kind: "text"; placeholder?: string; max: number; default?: string }
);

const id = z.string().trim().min(1).max(200);
const optionalId = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((v) => v || undefined);

export const AirtableSettings = z.object({
  baseId: id,
  tableId: id,
  /** The field that holds the response ID: records are upserted on it,
   * so a retry updates the same record. */
  matchField: id,
});

export const SalesforceSettings = z.object({
  object: z.enum(["Lead", "Contact"]),
  dedupe: z.enum(["email", "external_id"]),
  /** With external_id: a field marked External ID holding the response ID. */
  externalIdField: optionalId,
  /** Leads: run the org's lead assignment rules (routing). */
  assignmentRules: z.boolean().default(false),
});

export const NotionSettings = z.object({
  databaseId: id,
  /** A text property holding the response ID: the page is found by it
   * before one is created. */
  idProperty: id,
});

/**
 * What every email-marketing app shares (P2 spec 2): the email, consent,
 * whether existing contacts are updated, and tags.
 */
const Marketing = {
  /** Where the email address comes from (a mapping source). */
  emailSource: id,
  /** A yes/no or checkbox question that must be ticked to subscribe. */
  consentQuestionId: optionalId,
  /** No consent question: the owner said they have another lawful
   * reason to email these people. Required to save without one. */
  lawfulBasis: z.boolean().default(false),
  /** Off: people already in the app are skipped ("Already on the list"). */
  updateExisting: z.boolean().default(true),
  tags: z.array(z.string().trim().min(1).max(100)).max(10).default([]),
  /** A choice question: each chosen option becomes a tag too. */
  tagQuestionId: optionalId,
  /** An outcome quiz (P3 spec 56): the outcome's key becomes a tag too. */
  tagWithOutcome: z.boolean().default(false),
};

export const MailchimpSettings = z.object({
  audienceId: id,
  ...Marketing,
  /** New contacts confirm by email before they're subscribed. */
  doubleOptIn: z.boolean().default(true),
});

export const ZohoSettings = z.object({
  module: z.enum(["Leads", "Contacts"]),
});

export const PipedriveSettings = z.object({
  /** person: create or update a person; lead: that, plus a lead for them. */
  target: z.enum(["person", "lead"]),
});

/** Google Drive (F-50): where a response's files go. */
export const GoogleDriveSettings = z.object({
  /** A folder Haikuform made, or "new": one made for this form. */
  folderId: id,
  /** A folder per response inside it, so files stay together. */
  perResponseFolder: z.boolean().default(true),
});

// --- P2 spec 1: apps connected with the owner's own key ----------------------

/** CRMs matched on the respondent's email. */
const ByEmail = z.object({ emailSource: id });
export const FreshsalesSettings = ByEmail;
export const LeadSquaredSettings = ByEmail;
export const CloseSettings = ByEmail;

export const SupabaseSettings = z.object({
  table: id,
  /** A unique column holding the response ID: rows are upserted on it. */
  matchField: id,
});

export const CodaSettings = z.object({
  docId: id,
  tableId: id,
  /** The column holding the response ID: rows are upserted on it. */
  matchField: id,
});

const EVENT_NAME = z.string().trim().min(1).max(100).default("Form submitted");

/** Analytics: one event per response, its properties the mapped answers. */
export const AnalyticsSettings = z.object({
  eventName: EVENT_NAME,
  /** Who the event is about: an answer (an email), else the response ID. */
  userSource: optionalId,
});
export const SegmentSettings = AnalyticsSettings.extend({
  /** Also send an Identify call with the mapped values as traits. */
  identify: z.boolean().default(false),
});
export const MixpanelSettings = AnalyticsSettings;

// --- P2 spec 2: email marketing ---------------------------------------------

/** Brevo has no tags: lists and attributes do that job. */
export const BrevoSettings = z.object({
  listId: id,
  ...Marketing,
  doubleOptIn: z.boolean().default(false),
  /** Brevo's double opt-in template (tagged "optin" there). */
  templateId: optionalId,
});
/** ActiveCampaign's double opt-in is the list's own setting. */
export const ActiveCampaignSettings = z.object({ listId: id, ...Marketing });
/** MailerLite's groups do the job of tags. */
export const MailerLiteSettings = z.object({
  groupId: id,
  ...Marketing,
  doubleOptIn: z.boolean().default(false),
});

export const SETTINGS_SCHEMAS = {
  airtable: AirtableSettings,
  salesforce: SalesforceSettings,
  notion: NotionSettings,
  mailchimp: MailchimpSettings,
  zoho_crm: ZohoSettings,
  pipedrive: PipedriveSettings,
  google_drive: GoogleDriveSettings,
  freshsales: FreshsalesSettings,
  leadsquared: LeadSquaredSettings,
  close: CloseSettings,
  supabase: SupabaseSettings,
  coda: CodaSettings,
  segment: SegmentSettings,
  mixpanel: MixpanelSettings,
  brevo: BrevoSettings,
  activecampaign: ActiveCampaignSettings,
  mailerlite: MailerLiteSettings,
} as const;

/** A field of a key-based connection (spec 1): what the owner pastes. */
export type KeyField = {
  key: string;
  label: string;
  /** Kept encrypted and never shown again. */
  secret: boolean;
  placeholder?: string;
  /** A choice instead of typing (a data region). */
  options?: Choice[];
};

/** How an app is connected without "Connect with…" (owner, 14 Dec 2026). */
export type KeyAuth = {
  fields: KeyField[];
  /** Where to find the key, in the app's own words. */
  where: string;
  /** Whether connecting checks the key with a call ("verified") or the
   * app has no way to check it ("format": Segment). */
  check: "verified" | "format";
};

export type AppInfo = {
  provider: keyof typeof SETTINGS_SCHEMAS;
  label: string;
  description: string;
  /** What a synced response becomes there. */
  noun: string;
  settings: SettingSpec[];
  /** The settings the field list depends on. */
  fieldsNeed: string[];
  /** Where duplicates are matched, for the panel's explanation. */
  dedupe: string;
  /** Connected with a pasted key instead of OAuth (spec 1). */
  keyAuth?: KeyAuth;
  /** Edits can be sent too: the app updates the same record (spec 6). */
  updates?: boolean;
  /** Destination names are typed, not picked (analytics properties). */
  freeFields?: boolean;
  /** The worker spaces a connection's sends to stay under this. */
  maxPerMinute?: number;
  /** An email-marketing app (spec 2): it needs an email question and
   * asks about consent. */
  marketing?: boolean;
  /** What the link sends to there, for messages ("list", "audience"). */
  destination?: string;
};

/** Questions whose answers are choices (tags from an answer). */
const CHOICE_TYPES = ["single_select", "multi_select", "dropdown"];

/** The email, consent and "already there" settings of an email app. */
function marketingSettings(list: string): SettingSpec[] {
  return [
    {
      key: "emailSource",
      label: "Email address",
      kind: "source",
      help: "Contacts are matched on it (lower-cased), so nobody is added twice.",
    },
    {
      key: "consentQuestionId",
      label: "Only subscribe people who tick",
      kind: "question",
      types: ["checkbox", "yes_no"],
      optional: true,
      prefer: "consent",
      help: "Responses without the tick still reach Responses; they just aren't subscribed.",
    },
    {
      key: "updateExisting",
      label: `Update people already on the ${list}`,
      kind: "switch",
      default: true,
      help: `Off: people already there are left as they are ("Already on the list").`,
    },
  ];
}

const TAG_QUESTION: SettingSpec = {
  key: "tagQuestionId",
  label: "Tags from an answer",
  kind: "question",
  types: CHOICE_TYPES,
  optional: true,
  help: 'Each option chosen becomes a tag ("Buy", "Pune").',
};

/** Outcome quizzes (P3 spec 56). */
const TAG_OUTCOME: SettingSpec = {
  key: "tagWithOutcome",
  label: "Tag with the outcome",
  kind: "switch",
  default: false,
  outcomeQuiz: true,
  help: 'The outcome\'s key becomes a tag ("explorer").',
};

export const APPS: AppInfo[] = [
  {
    provider: "airtable",
    label: "Airtable",
    description: "Add a record to an Airtable table for each response.",
    noun: "record",
    settings: [
      { key: "baseId", label: "Base", kind: "choice", source: "bases" },
      {
        key: "tableId",
        label: "Table",
        kind: "choice",
        source: "tables",
        parent: "baseId",
      },
      {
        key: "matchField",
        label: "Response ID field",
        kind: "field",
        types: ["singleLineText"],
        help: "A text field that holds each response's ID, so a retry updates the same record.",
      },
    ],
    fieldsNeed: ["baseId", "tableId"],
    dedupe: "Records are matched on the response ID field.",
  },
  {
    provider: "salesforce",
    label: "Salesforce",
    description: "Create or update a lead or contact for each response.",
    noun: "lead or contact",
    settings: [
      {
        key: "object",
        label: "Create",
        kind: "static",
        options: [
          { id: "Lead", name: "Leads" },
          { id: "Contact", name: "Contacts" },
        ],
      },
      {
        key: "dedupe",
        label: "Match existing by",
        kind: "static",
        options: [
          { id: "email", name: "Email" },
          { id: "external_id", name: "An External ID field (the response ID)" },
        ],
      },
      {
        key: "externalIdField",
        label: "External ID field",
        kind: "field",
        types: ["externalId"],
        optional: true,
        help: "Only when matching by External ID.",
      },
      {
        key: "assignmentRules",
        label: "Run lead assignment rules",
        kind: "switch",
        help: "Leads go to the owner your Salesforce rules pick.",
      },
    ],
    fieldsNeed: ["object"],
    dedupe:
      "Existing records are matched by email (or your External ID field) and updated.",
  },
  {
    provider: "notion",
    label: "Notion",
    description: "Add a page to a Notion database for each response.",
    noun: "page",
    settings: [
      { key: "databaseId", label: "Database", kind: "choice", source: "databases" },
      {
        key: "idProperty",
        label: "Response ID property",
        kind: "field",
        types: ["rich_text"],
        help: "A text property that holds each response's ID, so a retry updates the same page.",
      },
    ],
    fieldsNeed: ["databaseId"],
    dedupe: "Pages are matched on the response ID property.",
  },
  {
    provider: "mailchimp",
    label: "Mailchimp",
    description: "Add respondents to a Mailchimp audience, with tags.",
    noun: "contact",
    settings: [
      { key: "audienceId", label: "Audience", kind: "choice", source: "audiences" },
      ...marketingSettings("audience"),
      {
        key: "doubleOptIn",
        label: "Ask new contacts to confirm by email",
        kind: "switch",
        default: true,
        help: "Double opt-in: they're subscribed once they confirm.",
      },
      { key: "tags", label: "Tags", kind: "tags" },
      TAG_QUESTION,
      TAG_OUTCOME,
    ],
    fieldsNeed: ["audienceId"],
    dedupe:
      "Contacts are matched by email and updated; people who unsubscribed stay unsubscribed.",
    marketing: true,
    destination: "audience",
  },
  {
    provider: "zoho_crm",
    label: "Zoho CRM",
    description: "Create or update a lead or contact for each response.",
    noun: "lead or contact",
    settings: [
      {
        key: "module",
        label: "Create",
        kind: "static",
        options: [
          { id: "Leads", name: "Leads" },
          { id: "Contacts", name: "Contacts" },
        ],
      },
    ],
    fieldsNeed: ["module"],
    dedupe: "Existing records are matched by email and updated.",
  },
  {
    provider: "pipedrive",
    label: "Pipedrive",
    description: "Create or update a person, and optionally a lead, for each response.",
    noun: "person",
    settings: [
      {
        key: "target",
        label: "Create",
        kind: "static",
        options: [
          { id: "person", name: "A person" },
          { id: "lead", name: "A person and a lead" },
        ],
      },
    ],
    fieldsNeed: ["target"],
    dedupe: "People are matched by email and updated; a response makes at most one lead.",
  },
];

APPS.push({
  provider: "google_drive",
  label: "Google Drive",
  description:
    "Copy each response's uploaded files into a Drive folder. Haikuform only sees the folders it makes there.",
  noun: "file",
  settings: [
    {
      key: "folderId",
      label: "Folder",
      kind: "choice",
      source: "folders",
      help: "A new folder for this form, or one Haikuform made for another.",
    },
    {
      key: "perResponseFolder",
      label: "A folder for each response",
      kind: "switch",
      help: "Keeps each response's files together.",
    },
  ],
  fieldsNeed: [],
  dedupe:
    "Each file is copied once, even when a sync is retried. Files stay private unless you share the folder, and stay in Drive if the response is deleted here.",
});

const EMAIL_SOURCE: SettingSpec = {
  key: "emailSource",
  label: "Email address",
  kind: "source",
  help: "Records are matched on it, so a second response updates the same one.",
};

APPS.push(
  {
    provider: "freshsales",
    label: "Freshsales",
    description: "Create or update a contact for each response.",
    noun: "contact",
    settings: [EMAIL_SOURCE],
    fieldsNeed: [],
    dedupe: "Contacts are matched by email and updated.",
    updates: true,
    // Freshsales allows 1,000 calls an hour per account.
    maxPerMinute: 15,
    keyAuth: {
      fields: [
        {
          key: "domain",
          label: "Your Freshsales address",
          secret: false,
          placeholder: "yourcompany.myfreshworks.com",
        },
        { key: "apiKey", label: "API key", secret: true },
      ],
      where:
        "In Freshsales, open your profile picture → Settings → API Settings. Copy the API key and the address shown there (your bundle alias).",
      check: "verified",
    },
  },
  {
    provider: "leadsquared",
    label: "LeadSquared",
    description: "Create or update a lead for each response.",
    noun: "lead",
    settings: [EMAIL_SOURCE],
    fieldsNeed: [],
    dedupe:
      "Leads are matched by email and updated. LeadSquared keeps a lead's first source.",
    updates: true,
    keyAuth: {
      fields: [
        {
          key: "host",
          label: "API host",
          secret: false,
          placeholder: "api-in21.leadsquared.com",
        },
        { key: "accessKey", label: "Access key", secret: true },
        { key: "secretKey", label: "Secret key", secret: true },
      ],
      where:
        "In LeadSquared, open My Profile → Settings → API and Webhooks. Copy the API host, the access key and the secret key (an admin's keys see every field).",
      check: "verified",
    },
  },
  {
    provider: "close",
    label: "Close",
    description: "Create or update a lead and its contact for each response.",
    noun: "lead",
    settings: [EMAIL_SOURCE],
    fieldsNeed: [],
    dedupe: "Leads are matched by their contact's email and updated.",
    updates: true,
    keyAuth: {
      fields: [{ key: "apiKey", label: "API key", secret: true }],
      where: "In Close, open Settings → Developer → API Keys, then create a key.",
      check: "verified",
    },
  },
  {
    provider: "supabase",
    label: "Supabase",
    description: "Add a row to a table in your own Supabase project for each response.",
    noun: "row",
    settings: [
      { key: "table", label: "Table", kind: "choice", source: "tables" },
      {
        key: "matchField",
        label: "Column for the response ID",
        kind: "field",
        types: ["text", "uuid", "character varying"],
        help: "A unique column: rows are upserted on it, so a retry or an edit updates the same row.",
      },
    ],
    fieldsNeed: ["table"],
    dedupe: "Rows are matched on the response ID column and updated.",
    updates: true,
    keyAuth: {
      fields: [
        {
          key: "url",
          label: "Project URL",
          secret: false,
          placeholder: "https://abcdefghijklmnopqrst.supabase.co",
        },
        { key: "apiKey", label: "Secret key", secret: true },
      ],
      where:
        "In Supabase, open Project Settings → API Keys. Use a secret key (or the service_role key): it can read the table list and write rows. The project URL is on the same page.",
      check: "verified",
    },
  },
  {
    provider: "coda",
    label: "Coda",
    description: "Add a row to a Coda table for each response.",
    noun: "row",
    settings: [
      { key: "docId", label: "Doc", kind: "choice", source: "docs" },
      {
        key: "tableId",
        label: "Table",
        kind: "choice",
        source: "tables",
        parent: "docId",
      },
      {
        key: "matchField",
        label: "Column for the response ID",
        kind: "field",
        types: ["text"],
        help: "Rows are upserted on it, so a retry or an edit updates the same row.",
      },
    ],
    fieldsNeed: ["docId", "tableId"],
    dedupe: "Rows are matched on the response ID column and updated.",
    updates: true,
    // Coda allows 10 writes every 6 seconds.
    maxPerMinute: 60,
    keyAuth: {
      fields: [{ key: "apiKey", label: "API token", secret: true }],
      where: "In Coda, open Account settings → API settings → Generate API token.",
      check: "verified",
    },
  },
  {
    provider: "segment",
    label: "Segment",
    description: 'Send a "Form submitted" event with the answers you pick.',
    noun: "event",
    settings: [
      {
        key: "eventName",
        label: "Event name",
        kind: "text",
        max: 100,
        default: "Form submitted",
      },
      {
        key: "userSource",
        label: "User ID",
        kind: "source",
        help: "An answer such as the email. Without one, the response ID is the anonymous ID.",
      },
      {
        key: "identify",
        label: "Also identify the user, with these values as traits",
        kind: "switch",
      },
    ],
    fieldsNeed: [],
    dedupe: "Each event carries the delivery's ID, so Segment drops repeats.",
    updates: true,
    freeFields: true,
    keyAuth: {
      fields: [
        { key: "writeKey", label: "Write key", secret: true },
        {
          key: "region",
          label: "Data region",
          secret: false,
          options: [
            { id: "us", name: "United States" },
            { id: "eu", name: "European Union" },
          ],
        },
      ],
      where:
        "In Segment, add an HTTP API source (Connections → Sources), then copy its write key from the source's settings.",
      check: "format",
    },
  },
  {
    provider: "mixpanel",
    label: "Mixpanel",
    description: 'Send a "Form submitted" event with the answers you pick.',
    noun: "event",
    settings: [
      {
        key: "eventName",
        label: "Event name",
        kind: "text",
        max: 100,
        default: "Form submitted",
      },
      {
        key: "userSource",
        label: "Distinct ID",
        kind: "source",
        help: "An answer such as the email. Without one, the response ID is used.",
      },
    ],
    fieldsNeed: [],
    dedupe: "Each event has an insert ID, so Mixpanel drops repeats.",
    updates: true,
    freeFields: true,
    keyAuth: {
      fields: [
        { key: "token", label: "Project token", secret: true },
        {
          key: "region",
          label: "Data residency",
          secret: false,
          options: [
            { id: "us", name: "United States" },
            { id: "eu", name: "European Union" },
            { id: "in", name: "India" },
          ],
        },
      ],
      where: "In Mixpanel, open Project Settings → Overview and copy the project token.",
      check: "verified",
    },
  },
);

APPS.push(
  {
    provider: "brevo",
    label: "Brevo",
    description: "Add respondents to a Brevo list, with their details as attributes.",
    noun: "contact",
    settings: [
      { key: "listId", label: "List", kind: "choice", source: "lists" },
      ...marketingSettings("list"),
      {
        key: "doubleOptIn",
        label: "Double opt-in",
        kind: "switch",
        help: "Brevo emails people a confirm link and adds them once they click it.",
      },
      {
        key: "templateId",
        label: "Confirmation email",
        kind: "choice",
        source: "templates",
        when: "doubleOptIn",
        help: 'A Brevo template with the "optin" tag and a {{ doubleoptin }} link.',
      },
    ],
    fieldsNeed: [],
    dedupe:
      "Contacts are matched by email and updated. Brevo has no tags: use a list or an attribute.",
    updates: true,
    marketing: true,
    destination: "list",
    keyAuth: {
      fields: [{ key: "apiKey", label: "API key", secret: true }],
      where:
        "In Brevo, open your name (top right) → SMTP & API → API keys, then generate a new API key (v3).",
      check: "verified",
    },
  },
  {
    provider: "activecampaign",
    label: "ActiveCampaign",
    description: "Add respondents to an ActiveCampaign list, with tags.",
    noun: "contact",
    settings: [
      {
        key: "listId",
        label: "List",
        kind: "choice",
        source: "lists",
        help: "Double opt-in is the list's own setting in ActiveCampaign.",
      },
      ...marketingSettings("list"),
      { key: "tags", label: "Tags", kind: "tags" },
      TAG_QUESTION,
      TAG_OUTCOME,
    ],
    fieldsNeed: [],
    dedupe: "Contacts are matched by email and updated; tags are added, never removed.",
    updates: true,
    marketing: true,
    destination: "list",
    // ActiveCampaign allows 5 calls a second per account; a send makes up to 6.
    maxPerMinute: 40,
    keyAuth: {
      fields: [
        {
          key: "url",
          label: "API URL",
          secret: false,
          placeholder: "https://yourname.api-us1.com",
        },
        { key: "apiKey", label: "API key", secret: true },
      ],
      where: "In ActiveCampaign, open Settings → Developer. Copy the URL and the key.",
      check: "verified",
    },
  },
  {
    provider: "mailerlite",
    label: "MailerLite",
    description: "Add respondents to a MailerLite group; tags become groups too.",
    noun: "subscriber",
    settings: [
      { key: "groupId", label: "Group", kind: "choice", source: "groups" },
      ...marketingSettings("group"),
      {
        key: "doubleOptIn",
        label: "Double opt-in",
        kind: "switch",
        help: "New subscribers get MailerLite's confirmation email and join once they confirm.",
      },
      { key: "tags", label: "Also add to groups (tags)", kind: "tags" },
      TAG_QUESTION,
      TAG_OUTCOME,
    ],
    fieldsNeed: [],
    dedupe: "Subscribers are matched by email and updated; unsubscribed people stay so.",
    updates: true,
    marketing: true,
    destination: "group",
    // MailerLite allows about 120 calls a minute; a send makes up to 3.
    maxPerMinute: 40,
    keyAuth: {
      fields: [{ key: "apiKey", label: "API token", secret: true }],
      where: "In MailerLite, open Integrations → API, then generate a new token.",
      check: "verified",
    },
  },
);

// Edits update the same record in these (spec 6); Drive copies files once.
for (const app of APPS) {
  if (
    ["airtable", "salesforce", "notion", "mailchimp", "zoho_crm", "pipedrive"].includes(
      app.provider,
    )
  )
    app.updates = true;
}

export function appInfo(provider: string): AppInfo | null {
  return APPS.find((a) => a.provider === provider) ?? null;
}

/** Whether a connector job can be sent again by hand: failed or given
 * up, or an app sync skipped because the app wasn't connected. */
export function isReplayable(job: {
  status: string;
  action: string;
  last_error: string | null;
}): boolean {
  if (job.status === "failed" || job.status === "exhausted") return true;
  return (
    job.status === "skipped" &&
    job.action === "sync_response" &&
    // A test response's (P3 spec 55): "Send this one".
    (/disconnected|reconnect/i.test(job.last_error ?? "") ||
      job.last_error === "Skipped: test")
  );
}
