import Link from "next/link";
import { ScrollStrip } from "@/components/shared/scroll-strip";
import { CircleAlert } from "lucide-react";
import type { EmailHealth } from "@/domains/notifications/health";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import { PlanBadge } from "@/components/shared/plan-badge";
import { PhoneSectionList } from "@/components/forms/phone-section-list";
import { cn } from "cn";

export { EmailHealthPanel } from "./email-health-panel";

/** The integrations page's sections (other screens §3), in list order. */
const SECTIONS = [
  { key: "overview", label: "Overview", group: "form" },
  { key: "email", label: "Email notifications", group: "form" },
  { key: "webhooks", label: "Webhooks", group: "form" },
  { key: "sheets", label: "Google Sheets", group: "form" },
  { key: "slack", label: "Slack", group: "form" },
  { key: "alerts", label: "Teams and Discord", group: "form" },
  { key: "confirmation", label: "Confirmation email", group: "form" },
  { key: "payments", label: "Payments", group: "form" },
  // Workflows run after a response (P3 spec 27's screens).
  { key: "automations", label: "Automations", group: "workflows" },
  { key: "approvals", label: "Approvals", group: "workflows" },
  { key: "signatures", label: "E-signatures", group: "workflows" },
  { key: "pdf", label: "PDF documents", group: "workflows" },
  { key: "hubspot", label: "HubSpot", group: "more" },
  { key: "apps", label: "Apps", group: "more" },
  { key: "lookups", label: "Data lookups", group: "more" },
  { key: "analytics", label: "Analytics & pixels", group: "more" },
  { key: "meta", label: "Meta Pixel & CAPI", group: "more" },
] as const;

/** Sections that are a paid plan's, badged even for those on it (QA
 * NF26-23, Formflow capi-01's "PRO"). */
const TIER: Partial<Record<SectionKey, string>> = { meta: "Pro" };

function TierBadge({ section, status }: { section: SectionKey; status?: SectionStatus }) {
  if (status?.lockedPlan) return <PlanBadge plan={status.lockedPlan} />;
  const tier = TIER[section];
  return tier ? <PlanBadge plan={tier} locked={false} /> : null;
}

export type SectionKey = (typeof SECTIONS)[number]["key"];

export function isSectionKey(value: unknown): value is SectionKey {
  return SECTIONS.some((s) => s.key === value);
}

/** One line on what a card does, for the "Send responses somewhere" grid. */
const PITCH: Record<Exclude<SectionKey, "overview">, string> = {
  email: "An email to you for each new response.",
  webhooks: "Send each response to your own server or n8n.",
  sheets: "Add a row to a spreadsheet for each response.",
  slack: "Post each new response to a channel.",
  alerts: "New responses in a Teams or Discord channel.",
  confirmation: "Email the person who answered.",
  payments: "Take a payment with Stripe or Razorpay.",
  hubspot: "Create or update a contact.",
  apps: "CRMs, email lists, databases and analytics.",
  lookups: "Fill answers from a sheet or API.",
  pdf: "Make a PDF of each response.",
  automations: "Chain steps after a response, with a run log.",
  approvals: "Send responses through approval steps.",
  signatures: "Have a document signed after each response.",
  analytics: "Google Analytics, Meta and GTM.",
  meta: "Leads and payments to Meta from the server too.",
};

type Tone = "ok" | "warn" | "err" | "off";

export type SectionStatus = {
  /** Shown next to the name: "On", "1 active", "Not sending"… */
  text: string | null;
  tone: Tone;
  /** Set up and doing something for this form. */
  active: boolean;
  /** The plan it needs, when this workspace isn't on it. */
  lockedPlan: string | null;
};

/** Each section's status for the list and the overview, from what the
 * page already loaded. */
export function sectionStatuses(input: {
  emailHealth: EmailHealth;
  endpoints: { enabled: boolean; last?: { status: string } }[];
  sheets: { on: boolean; failing: boolean } | null;
  slack: boolean;
  /** Teams and Discord alerts turned on (P2 spec 3). */
  alerts: number;
  confirmation: boolean;
  payments: boolean;
  hubspot: boolean;
  apps: number;
  lookups: number;
  pdf: boolean;
  /** Approvals (P3 spec 26): the flow is on. */
  approvals: boolean;
  /** E-signatures (P3 spec 28): signing is on. */
  signatures: boolean;
  /** Automations (P3 spec 27): how many are on, and any failing. */
  automations: { on: number; failing: number };
  analytics: boolean;
  /** Meta Conversions API (Formflow features, stage 3). */
  meta: "on" | "needs_token" | "off";
  locks: Partial<Record<SectionKey, string | null>>;
}): Record<Exclude<SectionKey, "overview">, SectionStatus> {
  const s = (
    text: string | null,
    tone: Tone,
    active: boolean,
    key?: SectionKey,
  ): SectionStatus => ({
    text,
    tone,
    active,
    lockedPlan: (key && input.locks[key]) ?? null,
  });
  const failingHooks = input.endpoints.filter(
    (e) => e.enabled && (e.last?.status === "failed" || e.last?.status === "exhausted"),
  ).length;
  const activeHooks = input.endpoints.filter((e) => e.enabled).length;
  const email = input.emailHealth.state;
  return {
    email:
      email === "off"
        ? s("Off", "off", false)
        : email === "sending"
          ? s("Sending", "ok", true)
          : s("Not sending", "err", true),
    webhooks:
      input.endpoints.length === 0
        ? s(null, "off", false)
        : failingHooks > 0
          ? s(`${failingHooks} failing`, "err", true)
          : activeHooks > 0
            ? s(`${activeHooks} active`, "ok", true)
            : s("Paused", "off", false),
    sheets: !input.sheets
      ? s(null, "off", false)
      : input.sheets.failing
        ? s("Failing", "err", true)
        : input.sheets.on
          ? s("On", "ok", true)
          : s("Off", "off", false),
    slack: input.slack ? s("On", "ok", true, "slack") : s(null, "off", false, "slack"),
    alerts:
      input.alerts > 0 ? s(`${input.alerts} on`, "ok", true) : s(null, "off", false),
    confirmation: input.confirmation
      ? s("On", "ok", true, "confirmation")
      : s("Off", "off", false, "confirmation"),
    payments: input.payments
      ? s("On", "ok", true, "payments")
      : s("Not connected", "off", false, "payments"),
    hubspot: input.hubspot
      ? s("On", "ok", true, "hubspot")
      : s(null, "off", false, "hubspot"),
    apps: input.apps > 0 ? s(`${input.apps} on`, "ok", true) : s(null, "off", false),
    lookups:
      input.lookups > 0
        ? s(`${input.lookups} set up`, "ok", true, "lookups")
        : s(null, "off", false, "lookups"),
    pdf: input.pdf ? s("On", "ok", true, "pdf") : s(null, "off", false, "pdf"),
    automations:
      input.automations.failing > 0
        ? s(`${input.automations.failing} failing`, "err", true, "automations")
        : input.automations.on > 0
          ? s(`${input.automations.on} on`, "ok", true, "automations")
          : s(null, "off", false, "automations"),
    approvals: input.approvals
      ? s("On", "ok", true, "approvals")
      : s(null, "off", false, "approvals"),
    signatures: input.signatures
      ? s("On", "ok", true, "signatures")
      : s(null, "off", false, "signatures"),
    analytics: input.analytics
      ? s("On", "ok", true, "analytics")
      : s("Not connected", "off", false, "analytics"),
    meta:
      input.meta === "on"
        ? s("On", "ok", true, "meta")
        : input.meta === "needs_token"
          ? s("Needs a new token", "err", true, "meta")
          : s(null, "off", false, "meta"),
  };
}

const DOT: Record<Tone, string> = {
  ok: "bg-[var(--chip-live-fg)]",
  warn: "bg-primary",
  err: "bg-destructive",
  off: "bg-border",
};

/** The section list on the left (a scrolling row on phones). */
export function IntegrationsNav({
  current,
  statuses,
  hrefFor,
}: {
  current: SectionKey;
  statuses: Record<Exclude<SectionKey, "overview">, SectionStatus>;
  hrefFor: (key: SectionKey) => string;
}) {
  const link = (key: SectionKey, label: string) => {
    const status = key === "overview" ? null : statuses[key];
    const on = key === current;
    return (
      <Link
        key={key}
        href={hrefFor(key)}
        aria-current={on ? "page" : undefined}
        scroll={false}
        className={cn(
          "fc-focus flex shrink-0 items-center gap-2 rounded-[7px] px-2.5 py-2 text-[13.5px] font-semibold whitespace-nowrap",
          on ? "bg-secondary text-secondary-foreground" : "hover:bg-accent",
        )}
      >
        {status && status.active && (
          <span
            aria-hidden
            className={cn("size-[7px] shrink-0 rounded-full", DOT[status.tone])}
          />
        )}
        {label}
        {/* Every section the plan doesn't include is badged, as in the
            Settings menu (round-two retest). */}
        {(TIER[key] || status?.lockedPlan) && (
          <TierBadge section={key} status={status ?? undefined} />
        )}
        {status?.active && status.text && (
          <span
            className={cn(
              "ml-auto pl-2 text-[11px] font-semibold",
              on ? "text-secondary-foreground/80" : "text-muted-foreground",
            )}
          >
            {status.text}
          </span>
        )}
      </Link>
    );
  };
  return (
    <nav aria-label="Integrations" className="min-w-0 max-md:hidden">
      <ScrollStrip className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col lg:overflow-visible">
        <span className="text-muted-foreground hidden px-2.5 pt-1 pb-1.5 text-[11px] font-bold tracking-[0.09em] uppercase lg:block">
          This form
        </span>
        {SECTIONS.filter((s) => s.group === "form").map((s) => link(s.key, s.label))}
        <span className="text-muted-foreground hidden px-2.5 pt-3 pb-1.5 text-[11px] font-bold tracking-[0.09em] uppercase lg:block">
          Workflows
        </span>
        {SECTIONS.filter((s) => s.group === "workflows").map((s) => link(s.key, s.label))}
        <span className="text-muted-foreground hidden px-2.5 pt-3 pb-1.5 text-[11px] font-bold tracking-[0.09em] uppercase lg:block">
          More
        </span>
        {SECTIONS.filter((s) => s.group === "more").map((s) => link(s.key, s.label))}
      </ScrollStrip>
    </nav>
  );
}

/** What a section is called on its own page. */
export function integrationSectionLabel(key: SectionKey): string {
  return SECTIONS.find((s) => s.key === key)?.label ?? "Integrations";
}

/** The sections as a list on a phone (phone fixes P1-9). */
export function IntegrationsPhoneList({
  statuses,
  hrefFor,
}: {
  statuses: Record<Exclude<SectionKey, "overview">, SectionStatus>;
  hrefFor: (key: SectionKey) => string;
}) {
  const rows = (group: "form" | "workflows" | "more") =>
    SECTIONS.filter((s) => s.group === group && s.key !== "overview").map((s) => {
      const status = statuses[s.key as Exclude<SectionKey, "overview">];
      return {
        href: hrefFor(s.key),
        label: s.label,
        meta: status.lockedPlan
          ? status.lockedPlan
          : status.active
            ? status.text
            : (status.text ?? null),
        dot: status.active ? DOT[status.tone] : undefined,
      };
    });
  return (
    <PhoneSectionList
      label="Integrations"
      groups={[
        { label: "This form", rows: rows("form") },
        { label: "Workflows", rows: rows("workflows") },
        { label: "More", rows: rows("more") },
      ]}
    />
  );
}

const BADGE: Record<Tone, string> = {
  ok: "border-[#A8D5B9] bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)]",
  warn: "border-[#E7C66A] bg-[#FFF1CF] text-[#7A5608]",
  err: "border-[#EFA48C] bg-[#FDE3DA] text-[#8E2F14]",
  off: "border-border bg-accent text-muted-foreground",
};

function StatusBadge({ text, tone }: { text: string; tone: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-bold whitespace-nowrap",
        BADGE[tone],
      )}
    >
      {text}
    </span>
  );
}

type WebhookSummary = {
  id: string;
  name: string;
  enabled: boolean;
  events: string[];
  deliveries: { status: string; statusCode: number | null; createdAt: string }[];
  /** The latest test send, shown while there's no real delivery. */
  lastTest?: { createdAt: string; statusCode: number | null } | null;
};

/**
 * The overview (other screens §3): what's wrong first, then what's set
 * up with its last activity, then everything else this form could send
 * responses to. Each opens its own section.
 */
export function IntegrationsOverview({
  statuses,
  hrefFor,
  emailHealth,
  notificationsOn,
  ownerEmail,
  webhooks,
  sheets,
}: {
  statuses: Record<Exclude<SectionKey, "overview">, SectionStatus>;
  hrefFor: (key: SectionKey) => string;
  emailHealth: EmailHealth;
  notificationsOn: boolean;
  ownerEmail: string;
  webhooks: WebhookSummary[];
  sheets: {
    on: boolean;
    spreadsheetId: string;
    last: { status: string; createdAt: string } | null;
  } | null;
}) {
  const keys = Object.keys(statuses) as Exclude<SectionKey, "overview">[];
  const active = keys.filter((k) => statuses[k].active);
  const rest = keys.filter((k) => !statuses[k].active);
  const emailBroken =
    notificationsOn &&
    (emailHealth.state === "not_set_up" || emailHealth.state === "failing");
  const skipped = emailHealth.skipped.length;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="font-heading text-2xl font-bold">Integrations</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Where this form&apos;s responses go.{" "}
          {active.length === 0
            ? "Nothing is set up yet."
            : active.length === 1
              ? "One is set up."
              : `${active.length} are set up.`}
        </p>
      </div>

      {emailBroken && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-[9px] border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3.5 py-3 text-[13.5px] leading-[1.45]"
        >
          <CircleAlert className="text-destructive size-[18px] shrink-0 self-start" />
          <div className="min-w-0 flex-1">
            <b className="block">New-response emails aren&apos;t being sent</b>
            {emailHealth.state === "not_set_up"
              ? "Email isn't set up on this site yet"
              : (emailHealth.skipped[0]?.reason ??
                "The email service refused the last one")}
            {skipped > 0
              ? `, so ${skipped === 1 ? "the last notification was" : `the last ${skipped} notifications were`} skipped.`
              : "."}{" "}
            Responses are saved as usual.
          </div>
          <Button asChild size="sm" variant="outline" className="font-semibold">
            <Link href={hrefFor("email")}>Fix email</Link>
          </Button>
        </div>
      )}

      {active.length > 0 && (
        <ul className="flex flex-col gap-2.5" aria-label="Set up for this form">
          {active.includes("email") && (
            <StatusCard
              title="Email me new responses"
              status={statuses.email}
              href={hrefFor("email")}
              meta={
                <>
                  To {ownerEmail || "the form owner"}
                  {emailHealth.lastTriedAt && (
                    <>
                      {" · "}Last tried{" "}
                      <LocalTime variant="day" iso={emailHealth.lastTriedAt} />
                      {emailHealth.state !== "sending" && " · skipped"}
                    </>
                  )}
                </>
              }
            />
          )}
          {active.includes("webhooks") &&
            webhooks.map((w) => {
              const last = w.deliveries[0];
              const failedWeek = failedThisWeek(w.deliveries);
              const failing =
                last && (last.status === "failed" || last.status === "exhausted");
              return (
                <StatusCard
                  key={w.id}
                  title={`Webhook · ${w.name}`}
                  status={{
                    text: !w.enabled ? "Paused" : failing ? "Failing" : "Healthy",
                    tone: !w.enabled ? "off" : failing ? "err" : "ok",
                    active: true,
                    lockedPlan: null,
                  }}
                  href={hrefFor("webhooks")}
                  meta={
                    <>
                      {w.events.length === 1
                        ? "Response completed"
                        : `${w.events.length} events`}
                      {last ? (
                        <>
                          {" · "}Last delivery{" "}
                          <LocalTime variant="day" iso={last.createdAt} />
                          {last.statusCode ? ` · ${last.statusCode}` : ""}
                        </>
                      ) : w.lastTest ? (
                        <>
                          {" · "}Last test{" "}
                          <LocalTime variant="day" iso={w.lastTest.createdAt} />
                          {w.lastTest.statusCode ? ` · ${w.lastTest.statusCode}` : ""}
                        </>
                      ) : (
                        " · No deliveries yet"
                      )}
                      {failedWeek > 0 && ` · ${failedWeek} failed this week`}
                    </>
                  }
                />
              );
            })}
          {active.includes("sheets") && sheets && (
            <StatusCard
              title="Google Sheets"
              status={statuses.sheets}
              href={hrefFor("sheets")}
              meta={
                <>
                  Spreadsheet {sheets.spreadsheetId.slice(0, 10)}…
                  {sheets.last && (
                    <>
                      {" · "}Last row{" "}
                      <LocalTime variant="day" iso={sheets.last.createdAt} />
                    </>
                  )}
                </>
              }
              extra={
                <a
                  href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheets.spreadsheetId)}`}
                  target="_blank"
                  rel="noopener"
                  className="text-[13px] font-semibold underline underline-offset-2"
                >
                  Open sheet
                </a>
              }
            />
          )}
          {active
            .filter((k) => k !== "email" && k !== "webhooks" && k !== "sheets")
            .map((k) => (
              <StatusCard
                key={k}
                badge={<TierBadge section={k} />}
                title={SECTIONS.find((s) => s.key === k)!.label}
                status={statuses[k]}
                href={hrefFor(k)}
                meta={PITCH[k]}
              />
            ))}
        </ul>
      )}

      <section aria-labelledby="send-somewhere" className="flex flex-col gap-3">
        <div>
          <h3 id="send-somewhere" className="font-heading text-base font-bold">
            Send responses somewhere
          </h3>
          <p className="text-muted-foreground text-[13px]">Each opens its settings.</p>
        </div>
        <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {rest.map((k) => {
            const status = statuses[k];
            return (
              <li key={k}>
                <Link
                  href={hrefFor(k)}
                  className="border-ink bg-card fc-focus hover:shadow-raised flex h-full flex-col gap-1.5 rounded-lg border p-3.5 transition-[transform,box-shadow]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <b className="text-[14px]">
                      {SECTIONS.find((s) => s.key === k)!.label}
                    </b>
                    {status.lockedPlan || TIER[k] ? (
                      <TierBadge section={k} status={status} />
                    ) : (
                      status.text && <StatusBadge text={status.text} tone="off" />
                    )}
                  </span>
                  <span className="text-muted-foreground text-[13px]">{PITCH[k]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function StatusCard({
  title,
  status,
  href,
  meta,
  extra,
  badge,
}: {
  badge?: React.ReactNode;
  title: string;
  status: SectionStatus;
  href: string;
  meta: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <li className="border-ink bg-card flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-[14px]">{title}</b>
          {badge}
          {status.text && <StatusBadge text={status.text} tone={status.tone} />}
        </div>
        <div className="text-muted-foreground mt-0.5 text-[12.5px]">{meta}</div>
      </div>
      {extra}
      <Button asChild size="sm" variant="outline" className="font-semibold">
        <Link href={href}>
          Open<span className="sr-only"> {title}</span>
        </Link>
      </Button>
    </li>
  );
}

/** Deliveries that failed in the last seven days. */
function failedThisWeek(deliveries: { status: string; createdAt: string }[]): number {
  const since = Date.now() - 7 * 86_400_000;
  return deliveries.filter(
    (d) =>
      (d.status === "failed" || d.status === "exhausted") &&
      Date.parse(d.createdAt) > since,
  ).length;
}

/** "hooks.example.com" from a webhook's address, for its card. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
