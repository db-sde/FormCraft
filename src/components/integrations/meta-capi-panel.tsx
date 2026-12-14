"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Copy,
  Lock,
} from "lucide-react";
import { PlanBadge } from "@/components/shared/plan-badge";
import {
  copyMetaSettingsAction,
  removeMetaTokenAction,
  retryMetaDeliveryAction,
  saveMetaSettingsAction,
  saveMetaTokenAction,
  sendMetaTestEventAction,
} from "@/app/(form)/forms/[id]/(sections)/integrations/meta-actions";
import type { MetaLogRow, MetaPanelData, MetaPanelSettings } from "@/domains/meta/panel";
import type { MetaEvent } from "@/domains/meta/config";
import type { ConsentMode } from "@/domains/meta/consent";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MapRole } from "@/domains/meta/matching";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import { cn } from "cn";

/**
 * Meta Pixel and Conversions API (Formflow features, stage 3): Setup,
 * Event log and Privacy. The token is pasted once and never shown again,
 * only its first 4 and last 3 characters.
 */

// Purchase starts on only when the form takes a payment (NF26-03).
const DEFAULTS = (consentText: string, hasPayment: boolean): MetaPanelSettings => ({
  enabled: true,
  events: {
    Lead: true,
    Purchase: hasPayment,
    ViewContent: false,
    CompleteRegistration: false,
  },
  matchFields: { em: true, ph: true, fn: false, ln: false, ct: false, zp: false },
  questionMap: {},
  testEventCode: "",
  consentMode: "ask_everyone",
  consentText,
  privacyUrl: "",
  defaultCountryCode: "91",
  status: "needs_token",
  lastError: null,
  tokenHint: null,
  lastEventAt: null,
});

const EVENT_ROWS: { key: MetaEvent; title: string; hint: string; note: string }[] = [
  {
    key: "Lead",
    title: "Lead",
    hint: "When someone submits the form",
    note: "Value: none",
  },
  {
    key: "Purchase",
    title: "Purchase",
    hint: "When a payment on this form succeeds",
    note: "Value: the amount paid",
  },
  {
    key: "ViewContent",
    title: "ViewContent",
    hint: "When someone opens the form",
    note: "Browser pixel only",
  },
  {
    key: "CompleteRegistration",
    title: "CompleteRegistration",
    hint: "Use instead of Lead for sign-up forms",
    note: "",
  },
];

const MATCH_ROWS: { keys: ("em" | "ph" | "fn" | "ln" | "ct" | "zp")[]; label: string }[] =
  [
    { keys: ["em"], label: "Email" },
    { keys: ["ph"], label: "Phone" },
    { keys: ["fn", "ln"], label: "First and last name" },
    { keys: ["ct", "zp"], label: "City and postcode" },
  ];

const CONSENT_OPTIONS: { value: ConsentMode; title: string; hint: string }[] = [
  {
    value: "ask_everyone",
    title: "Ask everyone",
    hint: "Adds a consent line above Submit. Nothing goes to Meta unless it's ticked.",
  },
  {
    value: "ask_regulated",
    title: "Ask only visitors from the EU, UK and California",
    hint: "Others see no line. Location comes from the visitor's IP.",
  },
  {
    value: "dont_ask",
    title: "Don't ask on this form",
    hint: "Only if your own site already collects consent for Meta tracking.",
  },
];

/** Meta's Events Manager, where the pixel ID, token and test code are
 * (QA NF26-24). */
function EventsManager() {
  return (
    <a
      href="https://business.facebook.com/events_manager2"
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold underline underline-offset-2"
    >
      Events Manager
    </a>
  );
}

function masked(hint: string) {
  const [start, end] = hint.split("…");
  return `${start}${"•".repeat(24)}${end ?? ""}`;
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-t pt-5 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-2.5 text-[15px] font-bold">
        <span className="border-ink grid size-6 place-items-center rounded-full border text-xs">
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function SwitchLine({
  id,
  title,
  hint,
  note,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  title: string;
  hint: string;
  note?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex min-h-11 items-center gap-3 py-1">
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-describedby={`${id}-hint`}
      />
      <Label htmlFor={id} className="flex min-w-0 flex-1 flex-col items-start gap-0">
        <span className="font-semibold">{title}</span>
        <span id={`${id}-hint`} className="text-muted-foreground text-[13px] font-normal">
          {hint}
        </span>
      </Label>
      {note && (
        <span className="text-muted-foreground hidden text-xs sm:inline">{note}</span>
      )}
    </div>
  );
}

const SEND_LABEL: Record<string, { text: string; tone: ChipTone }> = {
  sent: { text: "Received", tone: "live" },
  test: { text: "Test event", tone: "progress" },
  queued: { text: "Queued", tone: "pending" },
  retrying: { text: "Retrying", tone: "draft" },
  held: { text: "Waiting for token", tone: "draft" },
  failed: { text: "Failed", tone: "failed" },
};

function sendStatus(row: MetaLogRow) {
  const label = SEND_LABEL[row.status] ?? SEND_LABEL.queued;
  if (row.status === "failed" && row.errorMessage && row.responseId === null) {
    return { ...label, text: "Test failed" };
  }
  return label;
}

function responseLabel(row: MetaLogRow) {
  return row.responseId ? `#${row.responseId.slice(0, 6)}` : "TEST";
}

function pixelLabel(fired: boolean | null) {
  return fired === null ? "—" : fired ? "Fired" : "Blocked";
}

export function MetaCapiPanel({
  formId,
  allowed,
  data,
  canManage,
  onAppHost = false,
}: {
  /** On an agency's own sign-in address: no upgrade or pricing links. */
  onAppHost?: boolean;
  formId: string;
  /** On the plan (Pro and up). */
  allowed: boolean;
  data: MetaPanelData;
  canManage: boolean;
}) {
  const [values, setValues] = useState<MetaPanelSettings>(
    data.settings ?? DEFAULTS(data.defaultConsentText, data.hasPayment),
  );
  const [pixelId, setPixelId] = useState(data.pixelId);
  const [token, setToken] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState("setup");
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  const saved = data.settings;
  const expired = saved?.status === "needs_token" && !!saved.tokenHint;
  // A token Meta never took isn't "expired": it was never valid (QA NF26-05).
  const everWorked = !!saved?.lastEventAt;
  const connected = !!saved?.tokenHint && saved.status === "ok" && saved.enabled;
  const readOnly = !allowed || !canManage;

  const run = (key: string, work: () => Promise<{ ok: boolean; message?: string }>) => {
    setBusy(key);
    start(async () => {
      const result = await work();
      setBusy(null);
      if (result.ok) toast.success(result.message ?? "Saved.");
      else toast.error(result.message ?? "Something went wrong.");
    });
  };

  const saveSettings = () =>
    run("settings", () => saveMetaSettingsAction(formId, { ...values, pixelId }));
  const saveToken = () =>
    run("token", async () => {
      const result = await saveMetaTokenAction(formId, token);
      if (result.ok) {
        setToken("");
        setReplacing(false);
      }
      return result;
    });

  const chip: { tone: ChipTone; text: string } = !saved
    ? { tone: "default", text: "Not set up" }
    : expired
      ? { tone: "failed", text: "Needs a new token" }
      : !saved.enabled
        ? { tone: "default", text: "Off" }
        : saved.tokenHint
          ? { tone: "live", text: "Connected" }
          : { tone: "pending", text: "Needs a token" };

  const tokenField = (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Input
        type="password"
        autoComplete="off"
        spellCheck={false}
        aria-label="Conversions API access token"
        placeholder="Paste the access token"
        value={token}
        disabled={readOnly}
        onChange={(e) => setToken(e.target.value)}
        className="min-h-11 font-mono sm:min-h-9"
      />
      <Button
        type="button"
        disabled={readOnly || !token.trim() || pending}
        onClick={saveToken}
        className="min-h-11 sm:min-h-9"
      >
        {busy === "token" && <ButtonSpinner />}
        Save token
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5 text-sm">
        <StatusChip tone={chip.tone}>{chip.text}</StatusChip>
        {connected && saved?.lastEventAt && (
          <span className="text-muted-foreground">
            last event <LocalTime iso={saved.lastEventAt} variant="relative" />
          </span>
        )}
        {!readOnly && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="ml-auto">
                <Copy /> Copy from another form <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-w-[320px]">
              {data.copyFrom.length === 0 ? (
                <DropdownMenuItem disabled className="whitespace-normal">
                  No other form has Meta set up yet. Set it up on one form, then copy it
                  to the rest from here.
                </DropdownMenuItem>
              ) : (
                data.copyFrom.map((f) => (
                  <DropdownMenuItem
                    key={f.id}
                    onSelect={() =>
                      run("copy", async () => {
                        const result = await copyMetaSettingsAction(formId, f.id);
                        // The fields show what was copied, so a Save
                        // doesn't put the old values back.
                        if (result.ok && "copied" in result && result.copied) {
                          setValues(result.copied.settings);
                          setPixelId(result.copied.pixelId);
                        }
                        return result;
                      })
                    }
                  >
                    {f.title || "Untitled form"}
                  </DropdownMenuItem>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {!allowed && (
        <section
          data-testid="meta-upgrade"
          className="border-ink bg-card flex flex-wrap items-center gap-3 rounded-lg border p-4"
        >
          <Lock aria-hidden className="size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <b className="text-[15px]">Send leads to Meta from the server</b>
            <p className="text-muted-foreground text-[13px]">
              The Conversions API is on Pro and up. The browser pixel keeps working under
              Analytics and ad pixels.
            </p>
          </div>
          <PlanBadge plan="Pro" />
          {!onAppHost && (
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href="/settings?tab=plan">Upgrade to Pro</Link>
              </Button>
              <Button asChild size="sm" variant="ghost">
                <Link href="/pricing">Compare plans</Link>
              </Button>
            </div>
          )}
        </section>
      )}

      {expired && (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/5 flex flex-col gap-3 rounded-lg border p-4"
        >
          <div className="flex items-start gap-2.5">
            <CircleAlert className="text-destructive mt-0.5 size-5 shrink-0" />
            <div className="flex flex-col gap-1">
              <b>
                {everWorked
                  ? "Your Meta token expired."
                  : "Meta didn\u2019t accept this token."}
              </b>
              <span className="text-sm">
                {data.waiting === 0
                  ? "New events will wait"
                  : data.waiting === 1
                    ? "1 event is waiting and will be sent"
                    : `${data.waiting} events are waiting and will be sent`}{" "}
                once you paste {everWorked ? "a new one" : "a valid one"}. Events older
                than 7 days can&apos;t be sent.
              </span>
            </div>
          </div>
          {tokenField}
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        {/* Phones: the setup, with links to the log and privacy (capi-m1). */}
        {tab !== "setup" && (
          <button
            type="button"
            onClick={() => setTab("setup")}
            className="fc-focus -ml-1 flex h-11 items-center gap-1 self-start text-[14px] font-semibold sm:hidden"
          >
            <ChevronLeft className="size-4" /> Meta setup
          </button>
        )}
        <TabsList variant="line" className="max-sm:hidden">
          <TabsTrigger value="setup">Setup</TabsTrigger>
          <TabsTrigger value="log">Event log</TabsTrigger>
          <TabsTrigger value="privacy">Privacy</TabsTrigger>
        </TabsList>

        <TabsContent value="setup" className="flex flex-col gap-5 pt-4">
          <Step n={1} title="Pixel">
            <div className="grid max-w-sm gap-1.5">
              <Label htmlFor="meta-pixel">Pixel ID</Label>
              <Input
                id="meta-pixel"
                inputMode="numeric"
                value={pixelId}
                disabled={readOnly}
                placeholder="710422881931554"
                onChange={(e) => setPixelId(e.target.value)}
                className="font-mono"
              />
              <p className="text-muted-foreground text-xs">
                Found in Meta <EventsManager /> → Data sources.
              </p>
            </div>
          </Step>

          <Step n={2} title="Conversions API access token">
            {saved?.tokenHint && !replacing && !expired ? (
              <div className="flex flex-wrap items-center gap-2">
                <code
                  className="bg-muted rounded-md px-3 py-2 font-mono text-[13px]"
                  data-testid="meta-token-hint"
                >
                  {masked(saved.tokenHint)}
                </code>
                <span className="text-muted-foreground text-xs">Stored encrypted</span>
                {!readOnly && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setReplacing(true)}
                    >
                      Replace
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => run("remove", () => removeMetaTokenAction(formId))}
                    >
                      Remove
                    </Button>
                  </>
                )}
              </div>
            ) : expired ? (
              <p className="text-muted-foreground text-sm">Paste a new token above.</p>
            ) : (
              tokenField
            )}
            <p className="text-muted-foreground text-xs">
              Generate it in <EventsManager /> → Settings → Conversions API. Haikuform
              never shows it again after you save it.
            </p>
          </Step>

          <Step n={3} title="Events to send">
            <div className="flex flex-col">
              {EVENT_ROWS.map((row) => (
                <SwitchLine
                  key={row.key}
                  id={`meta-event-${row.key}`}
                  title={row.title}
                  hint={
                    row.key === "Lead" && values.events.CompleteRegistration
                      ? "Replaced by CompleteRegistration"
                      : row.hint
                  }
                  note={row.note}
                  checked={values.events[row.key]}
                  disabled={
                    readOnly || (row.key === "Lead" && values.events.CompleteRegistration)
                  }
                  onChange={(on) =>
                    setValues((v) => ({ ...v, events: { ...v.events, [row.key]: on } }))
                  }
                />
              ))}
            </div>
            {values.events.Purchase && !data.hasPayment && (
              <p className="text-muted-foreground text-xs">
                This form doesn&apos;t take a payment yet, so Purchase won&apos;t send
                anything until you add one under Payments.
              </p>
            )}
            <p className="text-muted-foreground text-xs">
              Each event goes from the browser and from the server with the same event ID,
              so Meta counts it once.
            </p>
          </Step>

          <Step n={4} title="Customer details to send for matching">
            <div className="flex flex-col">
              {MATCH_ROWS.map((row) => (
                <SwitchLine
                  key={row.label}
                  id={`meta-match-${row.keys[0]}`}
                  title={row.label}
                  hint="Hashed"
                  checked={row.keys.every((k) => values.matchFields[k])}
                  disabled={readOnly}
                  onChange={(on) =>
                    setValues((v) => ({
                      ...v,
                      matchFields: {
                        ...v.matchFields,
                        ...Object.fromEntries(row.keys.map((k) => [k, on])),
                      },
                    }))
                  }
                />
              ))}
            </div>
            <div className="grid max-w-[220px] gap-1.5">
              <Label htmlFor="meta-country">Country code for phones</Label>
              <Input
                id="meta-country"
                inputMode="numeric"
                value={values.defaultCountryCode}
                disabled={readOnly}
                onChange={(e) =>
                  setValues((v) => ({ ...v, defaultCountryCode: e.target.value }))
                }
              />
            </div>
            <QuestionMapping
              candidates={data.candidates}
              map={values.questionMap}
              disabled={readOnly}
              onChange={(questionMap) => setValues((v) => ({ ...v, questionMap }))}
            />
            <p className="text-muted-foreground text-xs leading-normal">
              Hashed with SHA-256 before they leave Haikuform. Details come only from the
              questions above, and city and postcode from an address question. The
              visitor&apos;s IP, browser and Meta click ID are always sent so Meta can
              match the ad click.
            </p>
          </Step>

          <Step n={5} title="Test it">
            <p className="text-muted-foreground text-sm">
              Paste the test code from <EventsManager /> → Test events, save, then send
              one fake lead.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="Test event code"
                placeholder="TEST42817"
                value={values.testEventCode}
                disabled={readOnly}
                onChange={(e) =>
                  setValues((v) => ({ ...v, testEventCode: e.target.value }))
                }
                className="max-w-[220px] font-mono"
              />
              <Button
                type="button"
                variant="outline"
                disabled={
                  readOnly ||
                  pending ||
                  !saved?.tokenHint ||
                  !saved.testEventCode ||
                  saved.testEventCode !== values.testEventCode
                }
                onClick={() => run("test", () => sendMetaTestEventAction(formId))}
              >
                {busy === "test" && <ButtonSpinner />}
                Send test event
              </Button>
            </div>
          </Step>
          <div className="flex flex-col divide-y rounded-lg border sm:hidden">
            {(
              [
                ["log", "See event log"],
                ["privacy", "Privacy and consent"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className="fc-focus flex min-h-12 items-center justify-between px-4 text-left text-[15px] font-semibold"
              >
                {label}
                <ChevronRight className="size-4 opacity-60" aria-hidden />
              </button>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="log" className="flex flex-col gap-4 pt-4">
          <h3 className="font-heading text-lg font-bold sm:hidden">Meta event log</h3>
          <EventLog
            formId={formId}
            data={data}
            open={open}
            setOpen={setOpen}
            onRetry={(id) =>
              run(`retry:${id}`, () => retryMetaDeliveryAction(formId, id))
            }
            busy={busy}
            readOnly={readOnly}
          />
        </TabsContent>

        <TabsContent value="privacy" className="flex flex-col gap-5 pt-4">
          <section className="flex flex-col gap-3">
            <h3 className="text-[15px] font-bold">
              Ask for consent before sending data to Meta
            </h3>
            <RadioGroup
              value={values.consentMode}
              disabled={readOnly}
              onValueChange={(consentMode) =>
                setValues((v) => ({ ...v, consentMode: consentMode as ConsentMode }))
              }
              className="gap-1"
            >
              {CONSENT_OPTIONS.map((o) => (
                <Label
                  key={o.value}
                  htmlFor={`meta-consent-${o.value}`}
                  className={cn(
                    "flex min-h-11 items-start gap-3 rounded-md border p-3 font-normal",
                    values.consentMode === o.value && "border-ink",
                  )}
                >
                  <RadioGroupItem
                    id={`meta-consent-${o.value}`}
                    value={o.value}
                    className="mt-0.5"
                  />
                  <span className="flex flex-col">
                    <span className="font-semibold">{o.title}</span>
                    <span className="text-muted-foreground text-[13px]">{o.hint}</span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
            {values.consentMode === "dont_ask" && (
              <p className="bg-muted rounded-md px-3.5 py-2.5 text-sm">
                You are responsible for telling people how their data is used and getting
                their consent.
              </p>
            )}
          </section>
          <div className="grid gap-1.5">
            <Label htmlFor="meta-consent-text">Consent line</Label>
            <Textarea
              id="meta-consent-text"
              rows={2}
              maxLength={500}
              value={values.consentText}
              disabled={readOnly}
              onChange={(e) => setValues((v) => ({ ...v, consentText: e.target.value }))}
            />
          </div>
          <div className="grid max-w-md gap-1.5">
            <Label htmlFor="meta-privacy">Privacy policy link</Label>
            <Input
              id="meta-privacy"
              type="url"
              placeholder="https://example.com/privacy"
              value={values.privacyUrl}
              disabled={readOnly}
              onChange={(e) => setValues((v) => ({ ...v, privacyUrl: e.target.value }))}
            />
            <p className="text-muted-foreground text-xs">
              Shown after the consent line as “Privacy policy”.
            </p>
          </div>
          <p className="text-muted-foreground text-xs leading-normal">
            Haikuform records who ticked the line, when, and which wording, with each
            response. A respondent&apos;s data deletion request deletes their Meta event
            log here too; events already sent to Meta are covered by Meta&apos;s own
            deletion tools.
          </p>
        </TabsContent>
      </Tabs>

      {!readOnly && tab !== "log" && (
        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <Button type="button" disabled={pending} onClick={saveSettings}>
            {busy === "settings" && <ButtonSpinner />}
            Save
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={values.enabled}
              onCheckedChange={(enabled) => setValues((v) => ({ ...v, enabled }))}
              aria-label="Send events from the server"
            />
            Send events from the server
          </label>
        </div>
      )}
    </div>
  );
}

function EventLog({
  formId,
  data,
  open,
  setOpen,
  onRetry,
  busy,
  readOnly,
}: {
  formId: string;
  data: MetaPanelData;
  open: string | null;
  setOpen: (id: string | null) => void;
  onRetry: (id: string) => void;
  busy: string | null;
  readOnly: boolean;
}) {
  const { stats, log } = data;
  const share =
    stats.leads > 0 ? Math.round((stats.pixelBlocked / stats.leads) * 1000) / 10 : 0;
  // A phone shows two totals (capi-m2): received of sent, and what only
  // the server got there.
  const tiles = [
    { label: "Sent from server", value: String(stats.sent), phone: false },
    {
      label: "Received by Meta",
      value: String(stats.received),
      phoneLabel: "Received",
      phoneValue: `${stats.received} of ${stats.sent}`,
      phone: true,
    },
    {
      label: "Pixel blocked, server saved it",
      phoneLabel: "Saved by server",
      value: String(stats.pixelBlocked),
      hint: stats.leads > 0 ? `${share}% of leads` : undefined,
      phone: true,
    },
    { label: "Failed", value: String(stats.failed), phone: false },
  ];
  const head = "text-muted-foreground px-3 py-2 text-left text-xs font-semibold";
  return (
    <>
      <p className="text-muted-foreground text-xs font-semibold">Last 7 days</p>
      <dl className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" data-testid="meta-stats">
        {tiles.map((t) => (
          <div
            key={t.label}
            className={cn("rounded-lg border p-3", !t.phone && "max-sm:hidden")}
          >
            <dt className="text-muted-foreground text-xs">
              {t.phoneLabel ? (
                <>
                  <span className="max-sm:hidden">{t.label}</span>
                  <span className="sm:hidden">{t.phoneLabel}</span>
                </>
              ) : (
                t.label
              )}
            </dt>
            <dd className="font-heading text-2xl font-bold tabular-nums">
              {t.phoneValue ? (
                <>
                  <span className="max-sm:hidden">{t.value}</span>
                  <span className="sm:hidden">{t.phoneValue}</span>
                </>
              ) : (
                t.value
              )}
            </dd>
            {t.hint && (
              <dd className="text-muted-foreground text-xs max-sm:hidden">{t.hint}</dd>
            )}
          </div>
        ))}
      </dl>
      {stats.pixelBlocked > 0 && (
        <p className="text-sm max-sm:hidden">
          <b>
            {stats.pixelBlocked} {stats.pixelBlocked === 1 ? "lead" : "leads"}
          </b>{" "}
          this week reached Meta only through the server because the visitor&apos;s
          browser blocked the pixel.
        </p>
      )}
      {/* A table with its headings, with or without rows (QA NF26-24). On a
          phone: event, response, time and status (capi-m2). */}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm" aria-label="Meta events">
          <thead className="border-b">
            <tr>
              <th scope="col" className={cn(head, "max-sm:hidden")}>
                Time
              </th>
              <th scope="col" className={head}>
                Event
              </th>
              <th scope="col" className={head}>
                Response
              </th>
              <th scope="col" className={cn(head, "sm:hidden")}>
                Time
              </th>
              <th scope="col" className={head}>
                Server send
              </th>
              <th scope="col" className={cn(head, "max-sm:hidden")}>
                Sent with
              </th>
              <th scope="col" className={cn(head, "max-sm:hidden")}>
                Browser pixel
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {log.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-muted-foreground px-3 py-6 text-center">
                  No events yet. They appear here after the next response.
                </td>
              </tr>
            ) : (
              log.map((row) => (
                <EventRow
                  key={row.id}
                  formId={formId}
                  row={row}
                  open={open === row.id}
                  onToggle={() => setOpen(open === row.id ? null : row.id)}
                  onRetry={onRetry}
                  busy={busy}
                  readOnly={readOnly}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground text-xs leading-normal">
        Meta doesn&apos;t say per event how well it matched or whether it counted the
        browser and server copies as one. See <EventsManager /> for match quality and
        deduplication.
      </p>
    </>
  );
}

function EventRow({
  formId,
  row,
  open,
  onToggle,
  onRetry,
  busy,
  readOnly,
}: {
  formId: string;
  row: MetaLogRow;
  open: boolean;
  onToggle: () => void;
  onRetry: (id: string) => void;
  busy: string | null;
  readOnly: boolean;
}) {
  const status = sendStatus(row);
  const cell = "px-3 py-2 align-middle";
  const time = <LocalTime iso={row.createdAt} variant="inbox" />;
  return (
    <>
      <tr>
        <td className={cn(cell, "text-muted-foreground whitespace-nowrap max-sm:hidden")}>
          {time}
        </td>
        <td className={cell}>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="fc-focus min-h-11 text-left font-semibold underline-offset-2 hover:underline"
          >
            {row.eventName}
          </button>
        </td>
        <td className={cn(cell, "font-mono text-xs")}>
          {row.responseId ? (
            <Link
              href={`/forms/${formId}/responses/${row.responseId}`}
              className="underline underline-offset-2"
            >
              {responseLabel(row)}
            </Link>
          ) : (
            responseLabel(row)
          )}
        </td>
        <td
          className={cn(
            cell,
            "text-muted-foreground text-xs whitespace-nowrap sm:hidden",
          )}
        >
          {time}
        </td>
        <td className={cell}>
          <span className="flex flex-wrap items-center gap-2">
            <StatusChip tone={status.tone} size="sm">
              {status.text}
            </StatusChip>
            {row.status === "failed" && row.responseId && !readOnly && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => onRetry(row.id)}
              >
                {busy === `retry:${row.id}` && <ButtonSpinner />}
                Retry now
              </Button>
            )}
          </span>
        </td>
        <td className={cn(cell, "text-muted-foreground max-sm:hidden")}>
          {row.sentWith.join(", ") || "—"}
        </td>
        <td className={cn(cell, "text-muted-foreground max-sm:hidden")}>
          {pixelLabel(row.pixelFired)}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="bg-muted/40 px-3 py-3 text-xs">
            <div className="flex flex-col gap-3">
              {row.errorMessage && row.status !== "test" && (
                <p className="text-destructive text-sm">{row.errorMessage}</p>
              )}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="min-w-0">
                  <p className="mb-1 font-semibold">Sent (customer details hashed)</p>
                  <pre className="bg-card max-h-72 overflow-auto rounded-md border p-2.5 font-mono text-[11.5px] leading-normal">
                    {JSON.stringify(row.payload, null, 2)}
                  </pre>
                </div>
                <div className="min-w-0">
                  <p className="mb-1 font-semibold">
                    Meta&apos;s answer{row.httpStatus ? ` (${row.httpStatus})` : ""}
                  </p>
                  <pre className="bg-card max-h-72 overflow-auto rounded-md border p-2.5 font-mono text-[11.5px] leading-normal">
                    {row.metaResponse === null
                      ? "No answer yet."
                      : JSON.stringify(row.metaResponse, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

const FIRST = "__first";
const NONE = "__none";
const ROLES: { role: MapRole; label: string; fallback: string }[] = [
  { role: "em", label: "Email from", fallback: "The first email question" },
  { role: "ph", label: "Phone from", fallback: "The first phone question" },
  { role: "name", label: "Name from", fallback: "A contact block, if there is one" },
];

/**
 * Which question each detail comes from (QA NF26-04), for forms with
 * more than one email or phone question. Left on the default, the first
 * question that fits is used.
 */
function QuestionMapping({
  candidates,
  map,
  disabled,
  onChange,
}: {
  candidates: MetaPanelData["candidates"];
  map: MetaPanelSettings["questionMap"];
  disabled: boolean;
  onChange: (next: MetaPanelSettings["questionMap"]) => void;
}) {
  return (
    <div className="grid gap-2.5">
      {ROLES.map(({ role, label, fallback }) => {
        const options = candidates[role];
        const current = map[role];
        const known = !!current && options.some((o) => o.id === current);
        return (
          <div
            key={role}
            className="grid items-center gap-1.5 sm:grid-cols-[120px_minmax(0,320px)]"
          >
            <Label htmlFor={`meta-map-${role}`}>{label}</Label>
            <Select
              value={known ? current : options.length === 0 ? NONE : FIRST}
              disabled={disabled || options.length === 0}
              onValueChange={(v) => {
                const next = { ...map };
                if (v === FIRST || v === NONE) delete next[role];
                else next[role] = v;
                onChange(next);
              }}
            >
              <SelectTrigger id={`meta-map-${role}`} className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.length === 0 ? (
                  <SelectItem value={NONE}>
                    {role === "name"
                      ? "No name question"
                      : `No ${role === "em" ? "email" : "phone"} question`}
                  </SelectItem>
                ) : (
                  <>
                    <SelectItem value={FIRST}>{fallback}</SelectItem>
                    {options.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </>
                )}
              </SelectContent>
            </Select>
          </div>
        );
      })}
    </div>
  );
}
