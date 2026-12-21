"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Info, KeyRound, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import {
  connectEnrichmentKeyAction,
  removeEnrichmentKeyAction,
  saveEnrichmentSettingsAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/enrichment-actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  DETAIL_LABEL,
  DETAILS,
  KEY_BOX_TEXT,
  MAX_MONTHLY_LIMIT,
  pausedText,
  resetDay,
  SOURCE_HELP,
  SOURCE_LABEL,
  SOURCES,
  type EnrichmentSettings,
  type Provider,
  type Source,
} from "@/domains/enrichment/settings";
import { toast } from "@/lib/toast";
import { LocalTime } from "@/components/local-time";

export type KeyView = {
  provider: Provider;
  status: "ok" | "invalid";
  ending: string | null;
};
export type UsageView = {
  /** The workspace's monthly limit, shared by all its forms. */
  limit: number;
  used: number;
  cacheHits: number;
  balance: { provider: Provider; credits: number; checkedAt: string | null } | null;
  outOfCredits: Provider | null;
  results: { enriched: number; notFound: number; skippedFree: number };
};

/**
 * Settings → Lead enrichment (P3 spec 59, screen enrich-01): the switch,
 * the email question, where details come from (the free website reader
 * or the owner's own key), the details to add, and the month's credit
 * counter beside it.
 */
export function EnrichmentPanel({
  formId,
  initial,
  questions,
  keys,
  usage,
  upgrade,
  canManage,
  canManageKeys,
}: {
  formId: string;
  initial: EnrichmentSettings;
  questions: { id: string; label: string }[];
  keys: KeyView[];
  usage: UsageView;
  /** Why it can't be turned on (not on the plan), or null. */
  upgrade: string | null;
  canManage: boolean;
  canManageKeys: boolean;
}) {
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const [s, setS] = useState<EnrichmentSettings>({
    ...initial,
    questionId: initial.questionId ?? questions[0]?.id ?? null,
  });
  const [limitText, setLimitText] = useState(String(usage.limit));
  const [waitText, setWaitText] = useState(String(initial.waitSeconds));
  const [keyBox, setKeyBox] = useState<Provider | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [connecting, startConnect] = useTransition();
  const locked = !canManage || (!!upgrade && !initial.on);
  const set = <K extends keyof EnrichmentSettings>(k: K, v: EnrichmentSettings[K]) =>
    setS((prev) => ({ ...prev, [k]: v }));
  const keyFor = (p: Provider) => keys.find((k) => k.provider === p) ?? null;
  const provider = s.source === "website" ? null : (s.source as Provider);
  const providerLabel = provider ? SOURCE_LABEL[provider] : null;
  const limit = usage.limit;
  const paused = provider !== null && usage.used >= limit;
  const share = limit > 0 ? Math.min(100, (usage.used / limit) * 100) : 0;

  function save() {
    const monthlyLimit = Number(limitText);
    const waitSeconds = Number(waitText);
    if (
      !Number.isInteger(monthlyLimit) ||
      monthlyLimit < 0 ||
      monthlyLimit > MAX_MONTHLY_LIMIT
    ) {
      setError(
        `The monthly limit is a whole number from 0 to ${MAX_MONTHLY_LIMIT.toLocaleString("en-US")}.`,
      );
      return;
    }
    if (!Number.isInteger(waitSeconds) || waitSeconds < 5 || waitSeconds > 60) {
      setError("Wait between 5 and 60 seconds.");
      return;
    }
    setError(null);
    startSave(async () => {
      const result = await saveEnrichmentSettingsAction(formId, {
        ...s,
        monthlyLimit,
        waitSeconds,
      });
      if (!result.ok) {
        setError(result.message);
        toast.error(result.message);
        return;
      }
      toast.success(s.on ? "Saved. New responses get company details." : "Saved.");
      router.refresh();
    });
  }

  function connect(p: Provider) {
    startConnect(async () => {
      const result = await connectEnrichmentKeyAction(formId, p, key);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`${SOURCE_LABEL[p]} connected · key ending ${result.ending}`);
      setKey("");
      setKeyBox(null);
      set("source", p);
      router.refresh();
    });
  }

  function remove(p: Provider) {
    startConnect(async () => {
      const result = await removeEnrichmentKeyAction(formId, p);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`${SOURCE_LABEL[p]} key removed.`);
      if (s.source === p) set("source", "website");
      router.refresh();
    });
  }

  return (
    <SettingsSection
      title="Lead enrichment"
      description="From a work email in a response, add the company's name, size, industry, location, LinkedIn page and logo, so you can sort leads without asking ten questions."
      wide
    >
      <div
        className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_340px]"
        data-testid="enrichment-panel"
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="bg-hover-wash rounded-full px-2 py-0.5 text-[11px] font-bold tracking-[0.06em]">
              PRO
            </span>
            <span className="grow" />
            <Label
              htmlFor="enrich-on"
              className="flex items-center gap-2.5 font-semibold"
            >
              <Switch
                id="enrich-on"
                checked={s.on}
                disabled={locked || (questions.length === 0 && !s.on)}
                onCheckedChange={(v) => set("on", v)}
              />
              Enrich leads from a work email
            </Label>
          </div>

          {upgrade && (
            <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {upgrade}
            </p>
          )}
          {questions.length === 0 && (
            <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              Add an email question to the form first: enrichment reads the email&apos;s
              domain.
            </p>
          )}

          <fieldset disabled={locked} className="flex flex-col gap-5">
            <div className="flex max-w-md flex-col gap-1.5">
              <Label htmlFor="enrich-question">Email question</Label>
              <select
                id="enrich-question"
                className="border-input bg-field h-10 rounded-sm border px-2 text-sm"
                value={s.questionId ?? ""}
                onChange={(e) => set("questionId", e.target.value || null)}
              >
                {questions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold" id="enrich-source-label">
                Where details come from
              </span>
              <div
                role="radiogroup"
                aria-labelledby="enrich-source-label"
                className="grid gap-2.5 @lg:grid-cols-2"
              >
                {SOURCES.map((src) => (
                  <SourceOption
                    key={src}
                    source={src}
                    selected={s.source === src}
                    keyView={src === "website" ? null : keyFor(src)}
                    onSelect={() => {
                      if (src !== "website" && !keyFor(src)) setKeyBox(src);
                      else set("source", src);
                    }}
                    onConnect={() => setKeyBox(src === "website" ? null : src)}
                    onRemove={() => src !== "website" && remove(src)}
                    canManageKeys={canManageKeys}
                    busy={connecting}
                  />
                ))}
              </div>
              {keyBox && (
                <div
                  className="border-ink bg-card mt-1 flex flex-col gap-2 rounded-md border p-3"
                  data-testid="enrichment-key-box"
                >
                  <Label htmlFor="enrich-key" className="flex items-center gap-1.5">
                    <KeyRound aria-hidden className="size-3.5" />
                    {SOURCE_LABEL[keyBox]} API key
                  </Label>
                  <p className="text-muted-foreground text-xs">{KEY_BOX_TEXT}</p>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="enrich-key"
                      type="password"
                      autoComplete="off"
                      className="min-w-0 flex-1"
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                    />
                    <Button
                      type="button"
                      onClick={() => connect(keyBox)}
                      disabled={connecting || !key.trim() || !canManageKeys}
                    >
                      {connecting && <ButtonSpinner />}
                      Check and connect
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setKeyBox(null)}>
                      Cancel
                    </Button>
                  </div>
                  {!canManageKeys && (
                    <p className="text-muted-foreground text-xs">
                      An admin, or someone who may manage integrations, connects keys.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Details to add</span>
              <div className="flex flex-wrap gap-1.5">
                {DETAILS.map((d) => (
                  <Label
                    key={d}
                    htmlFor={`enrich-detail-${d}`}
                    className="border-border bg-card flex h-9 items-center gap-2 rounded-md border pr-2.5 pl-2 text-[13px] font-normal"
                  >
                    <Checkbox
                      id={`enrich-detail-${d}`}
                      checked={s.details.includes(d)}
                      onCheckedChange={(v) =>
                        set(
                          "details",
                          v ? [...s.details, d] : s.details.filter((x) => x !== d),
                        )
                      }
                    />
                    {DETAIL_LABEL[d]}
                  </Label>
                ))}
              </div>
            </div>

            <div className="border-border flex flex-col gap-3 border-t pt-4">
              <ToggleRow
                id="enrich-skip-free"
                label="Skip free email domains"
                help="gmail.com, yahoo.com, outlook.com, rediffmail.com and more"
                checked={s.skipFree}
                onChange={(v) => set("skipFree", v)}
              />
              <ToggleRow
                id="enrich-fill"
                label="Fill gaps with the free website reader"
                help="when the provider finds nothing or fails"
                checked={s.fillGaps}
                onChange={(v) => set("fillGaps", v)}
              />
              <ToggleRow
                id="enrich-wait"
                label="Wait for enrichment before sending to integrations"
                help={`up to ${waitText || s.waitSeconds} seconds`}
                checked={s.wait}
                onChange={(v) => set("wait", v)}
              />
              {s.wait && (
                <div className="flex items-center gap-2 pl-1">
                  <Label
                    htmlFor="enrich-wait-seconds"
                    className="text-[13px] font-normal"
                  >
                    Wait up to
                  </Label>
                  <Input
                    id="enrich-wait-seconds"
                    inputMode="numeric"
                    className="h-9 w-20"
                    value={waitText}
                    onChange={(e) => setWaitText(e.target.value.replace(/\D/g, ""))}
                  />
                  <span className="text-muted-foreground text-[13px]">
                    seconds (5 to 60)
                  </span>
                </div>
              )}
            </div>

            <div className="flex max-w-xs flex-col gap-1.5">
              <Label htmlFor="enrich-limit">Monthly lookup limit</Label>
              <Input
                id="enrich-limit"
                inputMode="numeric"
                value={limitText}
                disabled={!canManageKeys}
                onChange={(e) => setLimitText(e.target.value.replace(/\D/g, ""))}
              />
              <p className="text-muted-foreground text-xs">
                Provider lookups for this workspace, shared by all its forms. Cached
                answers don&apos;t count.
                {!canManageKeys &&
                  " Admins and members who manage integrations can change it."}
              </p>
            </div>

            <p className="bg-hover-wash flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {providerLabel
                ? `Only the email's domain is sent to ${providerLabel}, never the full address or any other answer.`
                : "Only the email's domain is used: we read that company's own website. No answers leave Haikuform."}
            </p>

            {error && (
              <p className="text-destructive text-sm" role="alert">
                {error}
              </p>
            )}
            <div>
              <Button type="button" onClick={save} disabled={saving || locked}>
                {saving && <ButtonSpinner />}
                Save
              </Button>
            </div>
          </fieldset>
        </div>

        <aside className="flex flex-col gap-3" aria-label="Credits this month">
          <div className="border-border bg-card flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex items-baseline">
              <b className="text-base">Credits this month</b>
              <span className="grow" />
              <span className="text-muted-foreground text-xs">
                resets {resetDay(now)}
              </span>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Used this month</p>
              <p className="flex items-baseline gap-1.5">
                <b className="text-[28px] tabular-nums" data-testid="enrichment-used">
                  {usage.used.toLocaleString("en-US")}
                </b>
                <span className="text-muted-foreground text-sm">
                  of {limit.toLocaleString("en-US")} lookups
                </span>
              </p>
              <div className="bg-border mt-2 h-2.5 rounded-full" aria-hidden>
                <i
                  className="bg-ink block h-2.5 rounded-full"
                  style={{ width: `${share}%` }}
                />
              </div>
            </div>
            {paused && (
              <p
                className="flex items-start gap-1.5 text-[13px] font-semibold text-[var(--chip-draft-fg)]"
                data-testid="enrichment-paused"
              >
                <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                {pausedText(limit, now)}
              </p>
            )}
            {usage.outOfCredits && (
              <p
                className="text-destructive flex items-start gap-1.5 text-[13px] font-semibold"
                data-testid="enrichment-out-of-credits"
              >
                <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                Out of credits at {SOURCE_LABEL[usage.outOfCredits]}
              </p>
            )}
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-[13px]">
              <dt className="text-muted-foreground">Saved by cache</dt>
              <dd className="font-bold tabular-nums" data-testid="enrichment-cache-hits">
                {usage.cacheHits.toLocaleString("en-US")}
              </dd>
              {provider &&
                provider !== "apollo" &&
                usage.balance?.provider === provider && (
                  <>
                    <dt className="text-muted-foreground">
                      Credits left at {providerLabel}
                    </dt>
                    <dd className="font-bold tabular-nums">
                      {usage.balance.credits.toLocaleString("en-US")}
                    </dd>
                  </>
                )}
            </dl>
            {provider === "apollo" && (
              <p className="text-muted-foreground text-xs">
                Apollo doesn&apos;t report a balance here. Check it in Apollo.
              </p>
            )}
            {provider &&
              provider !== "apollo" &&
              usage.balance?.provider === provider &&
              usage.balance.checkedAt && (
                <p className="text-muted-foreground text-xs">
                  Balance read from {providerLabel}&apos;s last reply,{" "}
                  <LocalTime iso={usage.balance.checkedAt} />.
                </p>
              )}
          </div>

          <div className="border-border bg-card flex flex-col gap-2.5 rounded-lg border p-4">
            <p className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
              Results this month
            </p>
            <div className="grid grid-cols-3 gap-2">
              <Stat value={usage.results.enriched} label="enriched" />
              <Stat value={usage.results.notFound} label="not found" />
              <Stat value={usage.results.skippedFree} label="skipped, free email" />
            </div>
          </div>

          <div className="border-border bg-card flex flex-col gap-2 rounded-lg border p-4">
            <p className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
              Where the details go
            </p>
            <p className="text-muted-foreground text-[12.5px] leading-normal">
              Each response gets a Company card. Integrations can map &ldquo;Company
              details&rdquo; fields, webhooks get an <code>enrichment</code> object, and
              the CSV export adds company columns. Respondents never see them.
            </p>
          </div>
        </aside>
      </div>
    </SettingsSection>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <b className="text-2xl leading-tight tabular-nums">
        {value.toLocaleString("en-US")}
      </b>
      <span className="text-muted-foreground text-xs">{label}</span>
    </div>
  );
}

function ToggleRow({
  id,
  label,
  help,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <Label htmlFor={id} className="grow font-normal">
        {label}
      </Label>
      <span className="text-muted-foreground text-xs max-md:basis-full max-md:pl-12">
        {help}
      </span>
    </div>
  );
}

function SourceOption({
  source,
  selected,
  keyView,
  onSelect,
  onConnect,
  onRemove,
  canManageKeys,
  busy,
}: {
  source: Source;
  selected: boolean;
  keyView: KeyView | null;
  onSelect: () => void;
  onConnect: () => void;
  onRemove: () => void;
  canManageKeys: boolean;
  busy: boolean;
}) {
  const isProvider = source !== "website";
  return (
    <div
      className={cn(
        "bg-card flex min-h-[74px] items-start gap-2.5 rounded-xl border p-3 text-[12.5px]",
        selected ? "border-ink bg-hover-wash border-2" : "border-input",
      )}
      data-testid={`enrichment-source-${source}`}
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        aria-label={
          source === "website" ? "Free: read the company's website" : SOURCE_LABEL[source]
        }
        onClick={onSelect}
        className={cn(
          "mt-0.5 size-[18px] flex-none rounded-full border bg-white",
          selected ? "border-ink border-[5px]" : "border-input border-[1.5px]",
        )}
      />
      <div className="min-w-0 grow">
        <b className="text-[13.5px]">
          {source === "website"
            ? "Free: read the company's website"
            : SOURCE_LABEL[source]}
        </b>
        <p className="text-muted-foreground">
          {keyView
            ? `Connected${keyView.ending ? ` · key ending ${keyView.ending}` : ""}`
            : SOURCE_HELP[source]}
        </p>
        {keyView && canManageKeys && (
          <div className="mt-1 flex gap-3">
            <button
              type="button"
              className="text-xs font-semibold underline underline-offset-2"
              onClick={onConnect}
              disabled={busy}
            >
              Change key
            </button>
            <button
              type="button"
              className="text-xs font-semibold underline underline-offset-2"
              onClick={onRemove}
              disabled={busy}
            >
              Remove
            </button>
          </div>
        )}
      </div>
      {isProvider &&
        (keyView ? (
          keyView.status === "ok" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-live-bg)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--chip-live-fg)]">
              <Check aria-hidden className="size-3" />
              Works
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-draft-bg)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--chip-draft-fg)]"
              data-testid="enrichment-needs-attention"
            >
              <TriangleAlert aria-hidden className="size-3" />
              Needs attention
            </span>
          )
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onConnect}
            disabled={!canManageKeys}
          >
            Connect
          </Button>
        ))}
    </div>
  );
}
