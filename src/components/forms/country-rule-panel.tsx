"use client";

import { PlanLockNote } from "@/components/shared/plan-gate";
import { PlanBadge } from "@/components/shared/plan-badge";
import { minimumPlan } from "@/domains/billing/entitlements";
import { useMemo, useState, useTransition } from "react";
import { ExternalLink, Info, Search, X } from "lucide-react";
import { cn } from "cn";
import { saveCountryRuleAction } from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { countryName, countryOptions, flag } from "@/domains/geo/countries";
import {
  countryList,
  DEFAULT_BLOCKED_MESSAGE,
  DEFAULT_PHONE_MESSAGE,
  MAX_COUNTRIES,
  MAX_MESSAGE,
  NO_COUNTRIES,
  type GeoMode,
  type GeoRule,
} from "@/domains/geo/rule";
import { toast } from "@/lib/toast";

type Mode = "off" | GeoMode;

type Log = {
  total: number;
  byCountry: { country: string; blocked: number }[];
  recent: {
    createdAt: string;
    country: string;
    kind: "view" | "submit" | "phone";
    device: "phone" | "computer" | "other";
  }[];
};

const KIND_LABELS = {
  view: "Opened the form",
  submit: "Tried to submit",
  phone: "Phone number",
} as const;
const DEVICE_LABELS = { phone: "Phone", computer: "Computer", other: "Other" } as const;

const MODES: { value: Mode; title: string }[] = [
  { value: "off", title: "Off" },
  { value: "allow", title: "Only allow these countries" },
  { value: "block", title: "Block these countries" },
];

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/** A message for each of the form's languages: the form's own is
 * required, the others fall back to it when left empty. */
function MessageFields({
  id,
  label,
  languages,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  languages: { default: string; others: string[] };
  value: Record<string, string>;
  placeholder: string;
  onChange: (next: Record<string, string>) => void;
}) {
  const all = [languages.default, ...languages.others];
  return (
    <div className="flex flex-col gap-3">
      {all.map((lang, i) => {
        const text = value[lang] ?? "";
        const fieldId = `${id}-${lang}`;
        return (
          <div key={lang} className="flex flex-col gap-1.5">
            <Label htmlFor={fieldId}>
              {label}
              {all.length > 1 && (
                <span className="text-muted-foreground font-normal">
                  {" "}
                  · {languageName(lang)}
                  {i > 0 && " (optional)"}
                </span>
              )}
            </Label>
            <Textarea
              id={fieldId}
              rows={2}
              maxLength={MAX_MESSAGE}
              placeholder={
                i === 0 ? placeholder : value[languages.default] || placeholder
              }
              value={text}
              onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
            />
            <p className="text-muted-foreground text-xs tabular-nums">
              {text.length} of {MAX_MESSAGE} characters
            </p>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Settings → Restrict by country (P3 spec 54, screen geo-01): let only
 * visitors from chosen countries open and send the form, or keep chosen
 * countries out, with the log of blocked visits beside it.
 */
export function CountryRulePanel({
  formId,
  initial,
  languages,
  upgrade,
  canManage,
  log,
  previewUrl,
  workspaceName,
}: {
  formId: string;
  initial: GeoRule | null;
  languages: { default: string; others: string[] };
  /** Why the plan can't (null: it can). */
  upgrade: string | null;
  canManage: boolean;
  log: Log;
  /** The form's link with ?country_preview=1, or null before it's live. */
  previewUrl: string | null;
  workspaceName: string;
}) {
  const lang = languages.default;
  const [mode, setMode] = useState<Mode>(initial?.mode ?? "off");
  const [countries, setCountries] = useState<string[]>(initial?.countries ?? []);
  const [unknown, setUnknown] = useState<GeoMode>(initial?.unknown ?? "allow");
  const [message, setMessage] = useState<Record<string, string>>(
    initial?.message ?? { [lang]: DEFAULT_BLOCKED_MESSAGE },
  );
  const [showCountry, setShowCountry] = useState(initial?.show_country ?? true);
  const [checkPhone, setCheckPhone] = useState(initial?.check_phone ?? false);
  const [phoneText, setPhoneText] = useState<Record<string, string>>(
    initial?.phone_message ?? {},
  );
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const options = useMemo(() => countryOptions(), []);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    // The code itself first, then names that start with it, then a word
    // that starts with it, then anywhere ("India" before "British Indian
    // Ocean Territory").
    const rank = (o: { code: string; name: string }) => {
      const name = o.name.toLowerCase();
      if (o.code.toLowerCase() === q) return 0;
      if (name.startsWith(q)) return 1;
      if (name.split(/[\s-]+/).some((word) => word.startsWith(q))) return 2;
      return name.includes(q) ? 3 : 4;
    };
    return options
      .filter((o) => !countries.includes(o.code) && rank(o) < 4)
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 8);
  }, [search, options, countries]);

  const phoneMode: GeoMode = mode === "block" ? "block" : "allow";
  const phoneDefault = DEFAULT_PHONE_MESSAGE[phoneMode];
  const phonePreview = (phoneText[lang]?.trim() || phoneDefault).replaceAll(
    "{countries}",
    countryList(countries),
  );
  const locked = !canManage || upgrade !== null;

  function add(code: string) {
    if (countries.length >= MAX_COUNTRIES) return;
    setCountries((list) => (list.includes(code) ? list : [...list, code]));
    setSearch("");
    setError(null);
  }

  function clean(map: Record<string, string>): Record<string, string> {
    return Object.fromEntries(
      Object.entries(map)
        .map(([k, v]) => [k, v.trim()] as const)
        .filter(([, v]) => v.length > 0),
    );
  }

  function save() {
    let input: GeoRule | null = null;
    if (mode !== "off") {
      if (countries.length === 0) {
        setError(NO_COUNTRIES);
        return;
      }
      const ownMessage = clean(message);
      if (!ownMessage[lang]) ownMessage[lang] = DEFAULT_BLOCKED_MESSAGE;
      const phone = clean(phoneText);
      if (!phone[lang]) phone[lang] = phoneDefault;
      input = {
        mode,
        countries,
        unknown,
        message: ownMessage,
        show_country: showCountry,
        check_phone: checkPhone,
        phone_message: phone,
      };
    }
    setError(null);
    start(async () => {
      const result = await saveCountryRuleAction(formId, input);
      if (!result.ok) {
        setError(result.message);
        toast.error(result.message);
        return;
      }
      toast.success(
        input
          ? "Saved. It applies to new visits straight away."
          : "Off. Anyone can open the form again.",
      );
    });
  }

  const max = Math.max(1, ...log.byCountry.map((c) => c.blocked));

  return (
    <SettingsSection
      title="Restrict by country"
      description="Let only visitors from chosen countries open and send this form, or keep chosen countries out. Changes apply straight away, without republishing."
      wide
    >
      <div
        className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_300px]"
        data-testid="country-rule"
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PlanBadge
              plan={minimumPlan("country_rules") ?? "Pro"}
              locked={upgrade !== null}
            />
            {/* Locked: there's no rule to preview (HF-110). */}
            {previewUrl && !upgrade && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground inline-flex items-center gap-1 text-sm font-semibold underline underline-offset-2"
              >
                Preview as a blocked visitor
                <ExternalLink aria-hidden className="size-3.5" />
              </a>
            )}
          </div>

          {upgrade && <PlanLockNote feature="country_rules" reason={upgrade} />}

          <fieldset disabled={locked} className="flex flex-col gap-5">
            <RadioGroup
              value={mode}
              onValueChange={(value) => {
                setMode(value as Mode);
                setError(null);
                // A phone message left at the old mode's default follows
                // the new mode; one the owner wrote stays (HF-115).
                const defaults = Object.values(DEFAULT_PHONE_MESSAGE);
                setPhoneText((t) =>
                  Object.fromEntries(
                    Object.entries(t).filter(([, v]) => !defaults.includes(v.trim())),
                  ),
                );
              }}
              className="grid gap-2 @lg:grid-cols-3"
              aria-label="Restrict by country"
            >
              {MODES.map((m) => (
                <Label
                  key={m.value}
                  htmlFor={`geo-${m.value}`}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-md border p-3 font-normal",
                    mode === m.value && "border-ink bg-hover-wash",
                  )}
                >
                  <RadioGroupItem id={`geo-${m.value}`} value={m.value} />
                  <span className="font-semibold">{m.title}</span>
                </Label>
              ))}
            </RadioGroup>

            {mode !== "off" && (
              <>
                <section className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">Countries</h3>
                  {countries.length > 0 && (
                    <ul className="flex flex-wrap gap-2" data-testid="geo-countries">
                      {countries.map((code) => (
                        <li
                          key={code}
                          className="border-border flex items-center gap-1.5 rounded-full border py-1 pr-1 pl-2.5 text-[13px]"
                        >
                          <span aria-hidden>{flag(code)}</span>
                          <span className="font-semibold">{code}</span>
                          <span>{countryName(code)}</span>
                          <button
                            type="button"
                            className="hover:bg-hover-wash rounded-full p-1"
                            aria-label={`Remove ${countryName(code)}`}
                            onClick={() =>
                              setCountries((list) => list.filter((c) => c !== code))
                            }
                          >
                            <X aria-hidden className="size-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="relative max-w-sm">
                    <Search
                      aria-hidden
                      className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                    />
                    <Input
                      aria-label="Add a country"
                      placeholder="Add a country"
                      className="pl-8"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && matches[0]) {
                          e.preventDefault();
                          add(matches[0].code);
                        }
                      }}
                    />
                    {matches.length > 0 && (
                      <ul
                        role="listbox"
                        aria-label="Countries"
                        className="bg-popover border-border absolute z-10 mt-1 w-full overflow-hidden rounded-md border shadow-md"
                      >
                        {matches.map((o) => (
                          <li key={o.code} role="option" aria-selected={false}>
                            <button
                              type="button"
                              className="hover:bg-hover-wash flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
                              onClick={() => add(o.code)}
                            >
                              <span aria-hidden>{flag(o.code)}</span>
                              <span>{o.name}</span>
                              <span className="text-muted-foreground ml-auto text-xs">
                                {o.code}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {error && (
                    <p className="text-destructive text-sm" role="alert">
                      {error}
                    </p>
                  )}
                </section>

                <div className="grid gap-4 @lg:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="geo-unknown">If we can&apos;t tell the country</Label>
                    <select
                      id="geo-unknown"
                      className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
                      value={unknown}
                      onChange={(e) => setUnknown(e.target.value as GeoMode)}
                    >
                      <option value="allow">Allow</option>
                      <option value="block">Block</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-3 md:pt-6">
                    <Label
                      htmlFor="geo-show"
                      className="flex flex-col items-start gap-0.5"
                    >
                      <span>Show the detected country</span>
                      <span className="text-muted-foreground text-xs font-normal">
                        Adds &ldquo;We think you&apos;re in Brazil.&rdquo;
                      </span>
                    </Label>
                    <Switch
                      id="geo-show"
                      checked={showCountry}
                      onCheckedChange={setShowCountry}
                    />
                  </div>
                </div>

                <MessageFields
                  id="geo-message"
                  label="Message for blocked visitors"
                  languages={languages}
                  value={message}
                  placeholder={DEFAULT_BLOCKED_MESSAGE}
                  onChange={setMessage}
                />

                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="geo-phone"
                    className="flex flex-col items-start gap-0.5"
                  >
                    <span>Also check phone numbers</span>
                    <span className="text-muted-foreground text-xs font-normal">
                      Phone answers must have a country code{" "}
                      {mode === "allow"
                        ? "from these countries"
                        : "that isn't one of these countries"}
                      .
                    </span>
                  </Label>
                  <Switch
                    id="geo-phone"
                    checked={checkPhone}
                    onCheckedChange={setCheckPhone}
                  />
                </div>
                {checkPhone && (
                  <div className="flex flex-col gap-1.5">
                    <MessageFields
                      id="geo-phone-message"
                      label="Phone message"
                      languages={languages}
                      value={phoneText}
                      placeholder={phoneDefault}
                      onChange={setPhoneText}
                    />
                    <p className="text-muted-foreground text-xs">
                      {"{countries}"} fills itself in. Shown as: &ldquo;{phonePreview}
                      &rdquo;
                    </p>
                  </div>
                )}

                <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
                  <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    Country comes from the visitor&apos;s internet address. People using a
                    VPN or proxy can appear to be somewhere else, so use this to cut
                    noise, not as a legal guarantee. Signed-in members of {workspaceName}{" "}
                    are never blocked, so you can test from anywhere.
                  </span>
                </p>
              </>
            )}

            <div>
              <Button size="sm" disabled={pending} onClick={save}>
                {pending && <ButtonSpinner />}
                Save
              </Button>
            </div>
          </fieldset>
        </div>

        <section
          className="border-border flex flex-col gap-3 max-xl:border-t max-xl:pt-4 xl:border-l xl:pl-6"
          data-testid="country-blocks"
        >
          <h3 className="text-muted-foreground text-[11px] font-bold tracking-[0.09em] uppercase">
            Blocked visits · last 30 days
          </h3>
          <p>
            <span className="font-heading text-2xl font-bold tabular-nums">
              {log.total.toLocaleString("en")}
            </span>{" "}
            <span className="text-muted-foreground text-sm">
              {log.total === 1 ? "visit blocked" : "visits blocked"}
            </span>
          </p>
          {log.byCountry.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {log.byCountry.map((c) => (
                <li key={c.country} className="flex items-center gap-2 text-[13px]">
                  <span className="w-28 shrink-0 truncate">
                    {c.country === "··" ? (
                      "Other"
                    ) : (
                      <>
                        <span aria-hidden>{flag(c.country)} </span>
                        {c.country === "XX" ? "Unknown" : countryName(c.country)}
                      </>
                    )}
                  </span>
                  <span className="bg-hover-wash h-2 flex-1 overflow-hidden rounded-full">
                    <span
                      className="bg-ink block h-full rounded-full"
                      style={{ width: `${(c.blocked / max) * 100}%` }}
                    />
                  </span>
                  <span className="w-8 text-right tabular-nums">{c.blocked}</span>
                </li>
              ))}
            </ul>
          )}
          {log.recent.length > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2 pt-1">
                <h4 className="text-sm font-semibold">Most recent</h4>
                <a
                  href={`/api/forms/${formId}/country-blocks.csv`}
                  className="text-sm font-semibold underline underline-offset-2"
                >
                  Export CSV
                </a>
              </div>
              <table className="w-full text-left text-[12.5px]">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-1 font-medium">When</th>
                    <th className="py-1 font-medium">Country</th>
                    <th className="py-1 font-medium">Blocked</th>
                    <th className="py-1 font-medium">Device</th>
                  </tr>
                </thead>
                <tbody>
                  {log.recent.map((r, i) => (
                    <tr key={i} className="border-border border-t">
                      <td className="py-1.5 pr-2 whitespace-nowrap">
                        {when(r.createdAt)}
                      </td>
                      <td className="py-1.5 pr-2" title={countryName(r.country)}>
                        {r.country === "XX" ? "?" : r.country}
                      </td>
                      <td className="py-1.5 pr-2">{KIND_LABELS[r.kind]}</td>
                      <td className="py-1.5">{DEVICE_LABELS[r.device]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              No blocked visits in the last 30 days.
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            No IP addresses or answers are kept. One row per visitor an hour. Rows are
            deleted after 30 days.
          </p>
        </section>
      </div>
    </SettingsSection>
  );
}
