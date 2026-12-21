import type { Feature } from "@/domains/billing/entitlements";

/**
 * The integrations catalogue (P2 spec 1, screen int-01): every app a
 * form can send to, as one list with categories. Most tiles are apps on
 * the connector framework (they open their own page here); the rest open
 * the Integrations section that already handles them (Google Sheets,
 * Slack, HubSpot, webhooks, payments, pixels) or the workspace page that
 * does (Google Calendar, Zapier). Safe to import in the browser.
 */

export const CATEGORIES = [
  { key: "email_marketing", label: "Email marketing" },
  { key: "crm", label: "CRM" },
  { key: "sheets_and_db", label: "Sheets and databases" },
  { key: "alerts", label: "Alerts and chat" },
  { key: "calendars", label: "Calendars" },
  { key: "analytics", label: "Analytics" },
  { key: "payments", label: "Payments" },
  { key: "automation", label: "Webhooks and API" },
] as const;
export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export type TileTarget =
  /** An app on the connector framework: `?section=apps&app=<provider>`. */
  | { kind: "app"; provider: string }
  /** An Integrations section of this page. */
  | { kind: "section"; section: string }
  /** A workspace page (Bookings, Settings → API keys). */
  | { kind: "page"; href: string };

export type Tile = {
  key: string;
  name: string;
  /** One line on what it does with a response. */
  blurb: string;
  category: CategoryKey;
  target: TileTarget;
  /** The plan feature it needs (none: every plan). */
  feature?: Feature;
  /** New in P2 spec 1. */
  isNew?: boolean;
  /** Lower comes first under "Popular". */
  popular: number;
  /** The tile's mark: two letters on a colour. */
  initials: string;
  color: string;
};

export const TILES: Tile[] = [
  // Email marketing
  {
    key: "mailchimp",
    name: "Mailchimp",
    blurb: "Add respondents to an audience, with tags and double opt-in.",
    category: "email_marketing",
    target: { kind: "app", provider: "mailchimp" },
    feature: "business_apps",
    popular: 4,
    initials: "MC",
    color: "#c9a400",
  },
  {
    key: "brevo",
    name: "Brevo",
    blurb: "Add respondents to a list, with consent and double opt-in.",
    category: "email_marketing",
    target: { kind: "app", provider: "brevo" },
    feature: "business_apps",
    isNew: true,
    popular: 4.3,
    initials: "BR",
    color: "#0b996e",
  },
  {
    key: "activecampaign",
    name: "ActiveCampaign",
    blurb: "Add respondents to a list, tagged from their answers.",
    category: "email_marketing",
    target: { kind: "app", provider: "activecampaign" },
    feature: "business_apps",
    isNew: true,
    popular: 4.6,
    initials: "AC",
    color: "#004cff",
  },
  {
    key: "mailerlite",
    name: "MailerLite",
    blurb: "Add respondents to a group; tags become groups too.",
    category: "email_marketing",
    target: { kind: "app", provider: "mailerlite" },
    feature: "business_apps",
    isNew: true,
    popular: 4.8,
    initials: "ML",
    color: "#09c269",
  },
  // CRM
  {
    key: "hubspot",
    name: "HubSpot",
    blurb: "Create or update a contact for each response.",
    category: "crm",
    target: { kind: "section", section: "hubspot" },
    feature: "business_apps",
    popular: 1,
    initials: "HS",
    color: "#e8603c",
  },
  {
    key: "salesforce",
    name: "Salesforce",
    blurb: "Create or update a lead or contact.",
    category: "crm",
    target: { kind: "app", provider: "salesforce" },
    feature: "crm",
    popular: 9,
    initials: "SF",
    color: "#1b96d4",
  },
  {
    key: "zoho_crm",
    name: "Zoho CRM",
    blurb: "Create or update a lead or contact.",
    category: "crm",
    target: { kind: "app", provider: "zoho_crm" },
    feature: "crm",
    popular: 13,
    initials: "ZO",
    color: "#d63b2f",
  },
  {
    key: "pipedrive",
    name: "Pipedrive",
    blurb: "Create or update a person, and a lead if you like.",
    category: "crm",
    target: { kind: "app", provider: "pipedrive" },
    feature: "crm",
    popular: 12,
    initials: "PD",
    color: "#1a1a1a",
  },
  {
    key: "freshsales",
    name: "Freshsales",
    blurb: "Create or update a contact, matched by email.",
    category: "crm",
    target: { kind: "app", provider: "freshsales" },
    feature: "crm",
    isNew: true,
    popular: 14,
    initials: "FS",
    color: "#f2643d",
  },
  {
    key: "leadsquared",
    name: "LeadSquared",
    blurb: "Create or update a lead, with its source and stage.",
    category: "crm",
    target: { kind: "app", provider: "leadsquared" },
    feature: "crm",
    isNew: true,
    popular: 15,
    initials: "LS",
    color: "#2b6de8",
  },
  {
    key: "close",
    name: "Close",
    blurb: "Create or update a lead and its contact.",
    category: "crm",
    target: { kind: "app", provider: "close" },
    feature: "crm",
    isNew: true,
    popular: 18,
    initials: "CL",
    color: "#2a2f45",
  },
  // Sheets and databases
  {
    key: "google_sheets",
    name: "Google Sheets",
    blurb: "A new row for each response, updated when it changes.",
    category: "sheets_and_db",
    target: { kind: "section", section: "sheets" },
    popular: 2,
    initials: "GS",
    color: "#1e8e4e",
  },
  {
    key: "airtable",
    name: "Airtable",
    blurb: "A record in a table for each response.",
    category: "sheets_and_db",
    target: { kind: "app", provider: "airtable" },
    feature: "business_apps",
    popular: 7,
    initials: "AT",
    color: "#f8b400",
  },
  {
    key: "notion",
    name: "Notion",
    blurb: "A page in a database for each response.",
    category: "sheets_and_db",
    target: { kind: "app", provider: "notion" },
    feature: "business_apps",
    popular: 8,
    initials: "NO",
    color: "#2f2f2f",
  },
  {
    key: "google_drive",
    name: "Google Drive",
    blurb: "Copy each response's uploaded files into a folder.",
    category: "sheets_and_db",
    target: { kind: "app", provider: "google_drive" },
    feature: "business_apps",
    popular: 16,
    initials: "GD",
    color: "#1a73e8",
  },
  {
    key: "supabase",
    name: "Supabase",
    blurb: "A row in a table of your own project.",
    category: "sheets_and_db",
    target: { kind: "app", provider: "supabase" },
    feature: "business_apps",
    isNew: true,
    popular: 17,
    initials: "SB",
    color: "#2f9e6e",
  },
  {
    key: "coda",
    name: "Coda",
    blurb: "A row in a Coda table for each response.",
    category: "sheets_and_db",
    target: { kind: "app", provider: "coda" },
    feature: "business_apps",
    isNew: true,
    popular: 19,
    initials: "CD",
    color: "#ee5a29",
  },
  // Alerts and chat
  {
    key: "slack",
    name: "Slack",
    blurb: "Post each new response to a channel.",
    category: "alerts",
    target: { kind: "section", section: "slack" },
    feature: "slack",
    popular: 3,
    initials: "SL",
    color: "#4a154b",
  },
  {
    key: "teams",
    name: "Microsoft Teams",
    blurb: "An alert in a channel for each new response.",
    category: "alerts",
    target: { kind: "section", section: "alerts" },
    feature: "slack",
    isNew: true,
    popular: 7.5,
    initials: "MT",
    color: "#4b53bc",
  },
  {
    key: "discord",
    name: "Discord",
    blurb: "An alert in a channel for each new response.",
    category: "alerts",
    target: { kind: "section", section: "alerts" },
    feature: "slack",
    isNew: true,
    popular: 12.5,
    initials: "DC",
    color: "#5865f2",
  },
  {
    key: "email",
    name: "Email notifications",
    blurb: "An email to you or your team for each response.",
    category: "alerts",
    target: { kind: "section", section: "email" },
    popular: 5,
    initials: "EM",
    color: "#c93a23",
  },
  // Calendars
  {
    key: "google_calendar",
    name: "Google Calendar",
    blurb: "Bookings appear in your calendar, and busy times are kept free.",
    category: "calendars",
    target: { kind: "page", href: "/bookings" },
    feature: "calendar_sync",
    popular: 20,
    initials: "GC",
    color: "#1a73e8",
  },
  // Analytics
  {
    key: "segment",
    name: "Segment",
    blurb: 'A "Form submitted" event with the answers you pick.',
    category: "analytics",
    target: { kind: "app", provider: "segment" },
    feature: "business_apps",
    isNew: true,
    popular: 21,
    initials: "SG",
    color: "#52bd94",
  },
  {
    key: "mixpanel",
    name: "Mixpanel",
    blurb: 'A "Form submitted" event with the answers you pick.',
    category: "analytics",
    target: { kind: "app", provider: "mixpanel" },
    feature: "business_apps",
    isNew: true,
    popular: 22,
    initials: "MX",
    color: "#7856ff",
  },
  {
    key: "pixels",
    name: "Google Analytics and pixels",
    blurb: "GA4, Tag Manager, Meta, LinkedIn and TikTok on the form.",
    category: "analytics",
    target: { kind: "section", section: "analytics" },
    feature: "tracking_pixels",
    popular: 10,
    initials: "GA",
    color: "#e37400",
  },
  {
    key: "meta_capi",
    name: "Meta Conversions API",
    blurb: "Leads and purchases to Meta from the server.",
    category: "analytics",
    target: { kind: "section", section: "meta" },
    feature: "meta_capi",
    popular: 23,
    initials: "MT",
    color: "#0866ff",
  },
  // Payments
  {
    key: "stripe",
    name: "Stripe",
    blurb: "Take a card payment with the response.",
    category: "payments",
    target: { kind: "section", section: "payments" },
    feature: "payments",
    popular: 11,
    initials: "ST",
    color: "#635bff",
  },
  {
    key: "razorpay",
    name: "Razorpay",
    blurb: "Take UPI, card or netbanking payments with the response.",
    category: "payments",
    target: { kind: "section", section: "payments" },
    feature: "payments",
    popular: 6,
    initials: "RP",
    color: "#0c2451",
  },
  // Webhooks and API
  {
    key: "webhooks",
    name: "Webhooks and n8n",
    blurb: "Send each response to your own server or an n8n workflow.",
    category: "automation",
    target: { kind: "section", section: "webhooks" },
    popular: 5.5,
    initials: "WH",
    color: "#3d3d3d",
  },
  {
    key: "zapier",
    name: "Zapier",
    // Neutral, so a white-label shows no Haikuform (HF-21).
    blurb: "Use our Zapier app with an API key.",
    category: "automation",
    target: { kind: "page", href: "/settings?tab=api" },
    feature: "api_access",
    popular: 6.5,
    initials: "ZP",
    color: "#ff4f00",
  },
];

/** Tiles in an order: popular first, new first, or by name. */
type Sortable = Pick<Tile, "name" | "isNew" | "popular">;

export function sortTiles<T extends Sortable>(
  tiles: T[],
  by: "popular" | "new" | "name",
): T[] {
  const out = tiles.slice();
  if (by === "name") out.sort((a, b) => a.name.localeCompare(b.name));
  else if (by === "new")
    out.sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew) || a.popular - b.popular);
  else out.sort((a, b) => a.popular - b.popular);
  return out;
}

/** Search on the name, the line and the category. */
export function matchesSearch(
  tile: Pick<Tile, "name" | "blurb" | "category">,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const category = CATEGORIES.find((c) => c.key === tile.category)?.label ?? "";
  return `${tile.name} ${tile.blurb} ${category}`.toLowerCase().includes(q);
}
