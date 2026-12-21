"use client";

import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { saveExitIntentAction } from "@/app/(form)/forms/[id]/(sections)/share/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  EXIT_CAP_LABEL,
  EXIT_CAPS,
  EXIT_MOBILE,
  EXIT_MOBILE_LABEL,
  exitSummary,
  MAX_PAGE_RULES,
  pageVerdict,
  RULE_KIND_LABEL,
  newRuleError,
  pageRulesError,
  ruleFrom,
  ruleKind,
  verdictText,
  type ExitCap,
  type ExitConfig,
  type ExitMobile,
  type RuleKind,
} from "@/domains/forms/exit-intent";
import { toast } from "@/lib/toast";

export type ExitStats = {
  shown: number;
  responses: number;
  computer: { shown: number; responses: number };
  phone: { shown: number; responses: number };
};

const SELECT = "border-input bg-field h-9 rounded-sm border px-2 text-sm font-normal";

type NumberKey = "mobile_time_s" | "min_time_s" | "min_scroll_pct";
const RANGES: Record<NumberKey, [number, number]> = {
  mobile_time_s: [10, 300],
  min_time_s: [0, 60],
  min_scroll_pct: [0, 90],
};
const within = (key: NumberKey, value: number) =>
  Math.min(RANGES[key][1], Math.max(RANGES[key][0], Math.round(value) || 0));

function rate(responses: number, shown: number): string {
  return shown > 0 ? `${((responses / shown) * 100).toFixed(1)}%` : "0%";
}

type Row = { kind: RuleKind; value: string };
const toRows = (rules: string[]): Row[] => rules.map((r) => ruleKind(r));
const toRules = (rows: Row[]): string[] =>
  rows.filter((r) => r.value.trim()).map((r) => ruleFrom(r.kind, r.value));

/**
 * Share → Embed → Popup / Slide-in / Full-screen overlay → "When they're
 * about to leave" (P3 spec 52, screen exit-01). Saved on the form; the
 * embed script reads it, so a change needs no new code on the site.
 */
export function ExitIntentSettings({
  formId,
  slug,
  embedType,
  initial,
  locked,
  canEdit,
  stats,
}: {
  formId: string;
  slug: string;
  /** The WordPress shortcode's type: popup, slider or full_page. */
  embedType: string;
  initial: ExitConfig;
  /** Why it can't be used on this plan, or null. */
  locked: string | null;
  canEdit: boolean;
  stats: ExitStats | null;
}) {
  const [config, setConfig] = useState<ExitConfig>(initial);
  const [include, setInclude] = useState<Row[]>(toRows(initial.include));
  const [exclude, setExclude] = useState<Row[]>(toRows(initial.exclude));
  const [onlySome, setOnlySome] = useState(initial.include.length > 0);
  const [testUrl, setTestUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  // A rule's error goes once the rules change (HF-122): Save checks again.
  const [rulesSeen, setRulesSeen] = useState({ include, exclude });
  if (rulesSeen.include !== include || rulesSeen.exclude !== exclude) {
    setRulesSeen({ include, exclude });
    if (error) setError(null);
  }
  const [saving, start] = useTransition();
  const disabled = !!locked || !canEdit;

  const set = <K extends keyof ExitConfig>(key: K, value: ExitConfig[K]) =>
    setConfig((c) => ({ ...c, [key]: value }));
  const current: ExitConfig = {
    ...config,
    mobile_time_s: within("mobile_time_s", config.mobile_time_s),
    min_time_s: within("min_time_s", config.min_time_s),
    min_scroll_pct: within("min_scroll_pct", config.min_scroll_pct),
    include: onlySome ? toRules(include) : [],
    exclude: toRules(exclude),
  };

  const rulesProblem = pageRulesError({
    onlySome,
    include: current.include,
    exclude: current.exclude,
  });

  function save() {
    if (rulesProblem) {
      setError(rulesProblem);
      return;
    }
    setError(null);
    start(async () => {
      const result = await saveExitIntentAction(formId, current);
      if (!result.ok) {
        setError(result.message);
        toast.error(result.message);
        return;
      }
      toast.success("Saved. Sites pick it up within a minute.");
    });
  }

  // Kept as typed, and brought within range when the box is left.
  const number = (key: NumberKey, label: string) => (
    <Input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={RANGES[key][0]}
      max={RANGES[key][1]}
      disabled={disabled}
      value={config[key]}
      onChange={(e) => set(key, Math.round(Number(e.target.value) || 0))}
      onBlur={() => set(key, within(key, config[key]))}
      className="h-9 w-20"
    />
  );

  return (
    <div
      className="border-border flex flex-col gap-4 rounded-md border p-4"
      data-testid="exit-intent"
    >
      <p className="text-muted-foreground text-xs">
        Settings are saved on the form. No code change is needed when you edit them.
      </p>
      {locked && <p className="text-sm font-semibold">{locked}</p>}

      <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-center">
        <span className="text-[13px] font-semibold">On computers</span>
        <span className="text-sm">Mouse leaves through the top</span>

        <Label htmlFor="exit-mobile" className="text-[13px]">
          On phones and tablets
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="exit-mobile"
            className={SELECT}
            disabled={disabled}
            value={config.mobile}
            onChange={(e) => set("mobile", e.target.value as ExitMobile)}
          >
            {EXIT_MOBILE.map((m) => (
              <option key={m} value={m}>
                {EXIT_MOBILE_LABEL[m]}
              </option>
            ))}
          </select>
          {(config.mobile === "time" || config.mobile === "both") && (
            <span className="flex items-center gap-1.5 text-sm">
              after {number("mobile_time_s", "Seconds on the page, on phones")} seconds
            </span>
          )}
        </div>

        <span className="text-[13px] font-semibold">Wait before it can show</span>
        <span className="flex items-center gap-1.5 text-sm">
          {number("min_time_s", "Wait before it can show, in seconds")} seconds on the
          page
        </span>

        <span className="text-[13px] font-semibold">Only after they scroll</span>
        <span className="flex items-center gap-1.5 text-sm">
          {number("min_scroll_pct", "Only after they scroll, percent of the page")}% of
          the page
        </span>

        <Label htmlFor="exit-cap" className="text-[13px]">
          How often
        </Label>
        <div className="flex flex-col gap-1">
          <select
            id="exit-cap"
            className={`${SELECT} self-start`}
            disabled={disabled}
            value={config.cap}
            onChange={(e) => set("cap", e.target.value as ExitCap)}
          >
            {EXIT_CAPS.map((c) => (
              <option key={c} value={c}>
                {EXIT_CAP_LABEL[c]}
              </option>
            ))}
          </select>
          {config.cap === "always" && (
            <span className="text-xs text-[var(--alert-warning-fg)]">
              For testing: visitors would see it every time they go to leave.
            </span>
          )}
        </div>

        <Label htmlFor="exit-stop" className="text-[13px]">
          Stop after they submit
        </Label>
        <Switch
          id="exit-stop"
          disabled={disabled}
          checked={config.stop_after_submit}
          onCheckedChange={(v) => set("stop_after_submit", v)}
        />

        <Label htmlFor="exit-consent" className="text-[13px]">
          Ask for consent first
        </Label>
        <div className="flex flex-col gap-1">
          <Switch
            id="exit-consent"
            disabled={disabled}
            checked={config.consent_required}
            onCheckedChange={(v) => set("consent_required", v)}
          />
          <span className="text-muted-foreground text-xs">
            To remember how often it showed, the popup keeps a few timestamps on the
            visitor&apos;s device (no cookie, nothing about them). In the EU and UK that
            can need consent: with this on, it waits until your site calls{" "}
            <code>Haikuform.consent(true)</code>, for example from your cookie
            banner&apos;s Accept button.
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold">Show on</span>
        <div role="radiogroup" className="flex gap-4 text-sm">
          {(
            [
              [false, "All pages"],
              [true, "Only these pages"],
            ] as const
          ).map(([value, label]) => (
            <label key={label} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="exit-show-on"
                disabled={disabled}
                checked={onlySome === value}
                onChange={() => {
                  setOnlySome(value);
                  if (value && include.length === 0)
                    setInclude([{ kind: "starts", value: "" }]);
                }}
              />
              {label}
            </label>
          ))}
        </div>
        {onlySome && (
          <RuleRows
            name="Show on"
            rows={include}
            onChange={setInclude}
            disabled={disabled}
          />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold">Don&apos;t show on</span>
        <RuleRows
          name="Don't show on"
          rows={exclude}
          onChange={setExclude}
          disabled={disabled}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="exit-test-url" className="text-[13px]">
          Test a URL
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id="exit-test-url"
            placeholder="/checkout/pay"
            value={testUrl}
            onChange={(e) => setTestUrl(e.target.value)}
            className="h-9 max-w-xs"
          />
          {testUrl.trim() && (
            <span className="text-sm font-semibold" data-testid="exit-test-result">
              {rulesProblem
                ? `Fix the rules first. ${rulesProblem}`
                : verdictText(pageVerdict(current, testUrl))}
            </span>
          )}
        </div>
      </div>

      <p className="text-muted-foreground text-xs">{exitSummary(current)}</p>

      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-semibold">WordPress shortcode</span>
        <code className="bg-silk rounded-sm px-2 py-1.5 text-xs break-all dark:bg-white/10">
          {`[haikuform form="${slug}" type="${embedType}" trigger="exit"]`}
        </code>
      </div>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {canEdit && !locked && (
        <Button size="sm" className="self-start" onClick={save} disabled={saving}>
          {saving && <ButtonSpinner />} Save exit settings
        </Button>
      )}

      {stats && (
        <div className="text-muted-foreground flex flex-col gap-0.5 text-[13px]">
          <span data-testid="exit-stats">
            Exit popup: shown {stats.shown.toLocaleString()} time
            {stats.shown === 1 ? "" : "s"} · {stats.responses.toLocaleString()} response
            {stats.responses === 1 ? "" : "s"} · {rate(stats.responses, stats.shown)} in
            the last 30 days
          </span>
          {stats.shown > 0 && (
            <span>
              Computers {stats.computer.responses} of {stats.computer.shown} ·{" "}
              {rate(stats.computer.responses, stats.computer.shown)} · Phones{" "}
              {stats.phone.responses} of {stats.phone.shown} ·{" "}
              {rate(stats.phone.responses, stats.phone.shown)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function RuleRows({
  name,
  rows,
  onChange,
  disabled,
}: {
  name: string;
  rows: Row[];
  onChange: (rows: Row[]) => void;
  disabled: boolean;
}) {
  const idBase = `exit-rule-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  // Said under the row as it's typed, not only on Save (round-two retest).
  const rowProblem = (row: Row) =>
    row.value.trim() ? newRuleError(ruleFrom(row.kind, row.value)) : null;
  const update = (i: number, row: Partial<Row>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...row } : r)));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <select
            aria-label={`${name}: rule ${i + 1}`}
            className={SELECT}
            disabled={disabled}
            value={row.kind}
            onChange={(e) => update(i, { kind: e.target.value as RuleKind })}
          >
            {(Object.keys(RULE_KIND_LABEL) as RuleKind[]).map((k) => (
              <option key={k} value={k}>
                {RULE_KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <Input
            aria-label={`${name}: path ${i + 1}`}
            placeholder={row.kind === "contains" ? "blog" : "/pricing"}
            disabled={disabled}
            value={row.value}
            maxLength={200}
            onChange={(e) => update(i, { value: e.target.value })}
            aria-invalid={rowProblem(row) ? true : undefined}
            aria-describedby={rowProblem(row) ? `${idBase}-${i}-error` : undefined}
            className="h-9 max-w-[240px] font-mono text-[13px]"
          />
          <button
            type="button"
            aria-label={`Remove ${name.toLowerCase()} rule ${i + 1}`}
            disabled={disabled}
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
            className="fc-focus hover:bg-hover-wash grid size-8 place-items-center rounded-sm"
          >
            <X className="size-4" />
          </button>
          {rowProblem(row) && (
            <p
              id={`${idBase}-${i}-error`}
              className="text-destructive basis-full text-xs"
              role="status"
            >
              {rowProblem(row)}
            </p>
          )}
        </div>
      ))}
      {rows.length < MAX_PAGE_RULES && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled}
          onClick={() => onChange([...rows, { kind: "starts", value: "" }])}
        >
          <Plus /> Add rule
        </Button>
      )}
    </div>
  );
}
