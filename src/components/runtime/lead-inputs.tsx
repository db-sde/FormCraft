"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { cn } from "cn";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { emailChecksOf, phoneChecksOf } from "@/domains/leads/checks";
import { suggestEmail } from "@/domains/leads/email-typos";
import { useLeadChecks, useLeadProblem } from "./lead-checks";

/**
 * The email and phone inputs with lead checks (P2 spec 5, screen
 * lead-m1). Checks never clear what the person typed: a refused answer
 * stays, with the reason under it, until they change it.
 */

type EmailQuestion = Extract<QuestionV1, { type: "email" }>;
type PhoneQuestion = Extract<QuestionV1, { type: "phone" }>;

/** Waits this long after typing stops before offering a typo fix. */
const SETTLE_MS = 600;

export function EmailLeadInput({
  question,
  text,
  onChange,
  autoFocus,
  invalid,
  placeholder,
  className,
}: {
  question: EmailQuestion;
  text: string;
  onChange: (value: unknown) => void;
  autoFocus?: boolean;
  invalid?: boolean;
  placeholder: string;
  className: string;
}) {
  const checker = useLeadChecks();
  const report = useLeadProblem();
  const typos = emailChecksOf(question).typos;
  const [settled, setSettled] = useState(text);
  /** Domains the server found real (they receive email): no suggestion. */
  const [realDomains, setRealDomains] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const suggestion = useMemo(() => {
    if (!typos || settled !== text) return null;
    const fixed = suggestEmail(text);
    if (!fixed) return null;
    const domain = text.slice(text.lastIndexOf("@") + 1).toLowerCase();
    return realDomains.has(domain) ? null : fixed;
  }, [typos, settled, text, realDomains]);

  function onBlur() {
    const value = text.trim();
    if (!checker || !value) return;
    const wantsCheck = checker.applies(question, value);
    const probe = typos && suggestEmail(value) !== null;
    if (!wantsCheck && !probe) return;
    void checker.check(question, value, { probe }).then((result) => {
      if (result.ok && result.hasMail) {
        const domain = value.slice(value.lastIndexOf("@") + 1).toLowerCase();
        setRealDomains((known) => new Set(known).add(domain));
      }
      if (wantsCheck) report?.(question.id, result.ok ? null : result.message);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        autoFocus={autoFocus}
        type="email"
        autoComplete="email"
        value={text}
        aria-invalid={invalid || undefined}
        aria-label={question.label}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        className={className}
      />
      <div aria-live="polite">
        {suggestion && (
          <div
            data-testid="email-suggestion"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-(--st-tile-br) bg-(--st-sel) px-3 py-2 text-sm text-(--st-text)"
          >
            <Sparkles aria-hidden className="size-3.5 shrink-0 text-(--st-primary)" />
            <span className="min-w-0 flex-1 break-all">
              Did you mean <strong>{suggestion}</strong>?
            </span>
            <button
              type="button"
              onClick={() => {
                onChange(suggestion);
                report?.(question.id, null);
              }}
              className="rounded-full border border-(--st-line) bg-(--st-field) px-3 py-1 text-sm font-semibold text-(--st-text) hover:bg-(--st-hover) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--st-text)"
            >
              Use {suggestion}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** 🇮🇳 from "IN". */
function flagOf(country: string): string {
  return [...country.toUpperCase()]
    .map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65))
    .join("");
}

type CountryChoice = { code: string; dial: string; name: string };

/** Countries and their dialling codes, loaded with the phone metadata. */
function useCountries(only: string[], fallback?: string): CountryChoice[] | null {
  const [all, setAll] = useState<CountryChoice[] | null>(null);
  useEffect(() => {
    let live = true;
    void import("libphonenumber-js/max").then(
      ({ getCountries, getCountryCallingCode }) => {
        if (!live) return;
        const names = new Intl.DisplayNames(["en"], { type: "region" });
        setAll(
          getCountries()
            .map((code) => ({
              code,
              dial: getCountryCallingCode(code),
              name: names.of(code) ?? code,
            }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      },
    );
    return () => {
      live = false;
    };
  }, []);
  const rule = useContext(PhoneCountryRuleContext);
  return useMemo(() => {
    if (!all) return null;
    // The form's country rule, when it checks phone numbers too, leaves
    // only the countries it takes (HF-115).
    const usable = rule ? all.filter((c) => phoneCountryAllowed(rule, c.code)) : all;
    const list = only.length > 0 ? usable.filter((c) => only.includes(c.code)) : usable;
    if (fallback && rule && !phoneCountryAllowed(rule, fallback)) return list;
    if (fallback && !list.some((c) => c.code === fallback)) {
      const extra = all.find((c) => c.code === fallback);
      if (extra) return [extra, ...list];
    }
    return list;
  }, [all, only, fallback, rule]);
}

/** The form's country rule when it also checks phone numbers. */
export type PhoneCountryRule = { mode: "allow" | "block"; countries: string[] };
export const PhoneCountryRuleContext = createContext<PhoneCountryRule | null>(null);

export function phoneCountryAllowed(rule: PhoneCountryRule, code: string): boolean {
  const listed = rule.countries.includes(code);
  return rule.mode === "allow" ? listed : !listed;
}

/** "+91 98220 12345" → the number after the country's code, if it's that
 * country's; else null. */
function nationalPart(value: string, dial: string | undefined): string | null {
  if (!dial) return null;
  const prefix = `+${dial}`;
  if (!value.startsWith(prefix)) return null;
  return value.slice(prefix.length).trimStart();
}

export function PhoneLeadInput({
  question,
  text,
  onChange,
  autoFocus,
  invalid,
  placeholder,
  placeholderFor,
  className,
  selectClassName,
  id,
}: {
  /** For a visible <label htmlFor>. */
  id?: string;
  question: PhoneQuestion;
  text: string;
  onChange: (value: unknown) => void;
  autoFocus?: boolean;
  invalid?: boolean;
  /** The creator's own; else `placeholderFor` the country shown. */
  placeholder?: string;
  placeholderFor?: (country: string | undefined) => string;
  className: string;
  selectClassName: string;
}) {
  const checker = useLeadChecks();
  const report = useLeadProblem();
  const checks = phoneChecksOf(question);
  // The question's country, else where the respondent's browser says
  // they are (bug list HF-68), never the US by default.
  const allowed = checks?.allowedCountries ?? [];
  const region = useRespondentRegion();
  const formRule = useContext(PhoneCountryRuleContext);
  const fallback = phoneFallback(
    question.settings.defaultCountry,
    allowed,
    region,
    formRule,
  );
  const countries = useCountries(allowed, fallback);
  // What they picked; until then, the fallback (known only in the browser).
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  // A number already there (an edit link, a saved partial) starts on its
  // own country, not the default (round-two retest).
  const [initialText] = useState(text);
  // The countries this box offers. A number from any other (one the form
  // just refused) never becomes the box's country: it has no code to put
  // in front, so the next number was saved without one, under the refused
  // number's flag (round-three retest).
  const offered = countries?.map((c) => c.code).join(" ") ?? "";
  useEffect(() => {
    if (!offered || !initialText.trim().startsWith("+")) return;
    let live = true;
    void import("libphonenumber-js/max").then(({ parsePhoneNumberFromString }) => {
      const found = parsePhoneNumberFromString(initialText.trim())?.country;
      if (live && found && offered.split(" ").includes(found))
        setPicked((current) => (current === undefined ? found : current));
    });
    return () => {
      live = false;
    };
  }, [initialText, offered]);
  const country = picked === undefined ? fallback : (picked ?? undefined);
  const setCountry = (next: string | undefined) => setPicked(next ?? null);
  const shownPlaceholder = placeholder ?? placeholderFor?.(country) ?? "Phone number";
  const dial = countries?.find((c) => c.code === country)?.dial;

  // A whole number typed with another country's +code: the box follows it.
  const otherCode =
    !!dial && text.trim().startsWith("+") && nationalPart(text.trim(), dial) === null
      ? text.trim()
      : null;
  useEffect(() => {
    if (!otherCode) return;
    let live = true;
    void import("libphonenumber-js/max").then(({ parsePhoneNumberFromString }) => {
      const parsed = parsePhoneNumberFromString(otherCode);
      if (live && parsed?.isValid() && parsed.country)
        if (offered.split(" ").includes(parsed.country)) setPicked(parsed.country);
    });
    return () => {
      live = false;
    };
  }, [otherCode, offered]);

  // Typed before the countries loaded: the code goes in front once it's
  // known, so the number isn't saved without it.
  const typedEarly = useRef(false);
  useEffect(() => {
    if (!typedEarly.current || !dial) return;
    typedEarly.current = false;
    if (text.trim() && !text.trim().startsWith("+")) onChange(`+${dial} ${text}`);
  }, [dial, text, onChange]);

  // What's in the box: the number without the chosen country's code.
  const shown = nationalPart(text, dial) ?? text;

  function store(typed: string, code = country) {
    const d = countries?.find((c) => c.code === code)?.dial;
    const trimmed = typed.trim();
    typedEarly.current = !countries;
    // Typed with its own +code: kept as typed. Otherwise the picked
    // country's code goes in front.
    if (!trimmed || trimmed.startsWith("+") || !d) onChange(typed);
    else onChange(`+${d} ${typed}`);
  }

  function onBlur() {
    if (!checker || !text.trim() || !checker.applies(question, text)) return;
    void checker.check(question, text).then((result) => {
      report?.(question.id, result.ok ? null : result.message);
    });
  }

  return (
    <div className="flex items-end gap-3">
      {/* Shown compact (flag and code); the real select sits on top,
          invisible, so it opens the device's own list. */}
      <div className={cn("relative shrink-0", selectClassName)}>
        <span aria-hidden className="pointer-events-none flex items-center gap-1.5">
          {country ? flagOf(country) : "🌐"} {dial ? `+${dial}` : "+"}
          <ChevronDown className="size-3.5 opacity-60" />
        </span>
        <select
          aria-label="Country code"
          value={country ?? ""}
          onChange={(e) => {
            const next = e.target.value || undefined;
            setCountry(next);
            store(shown, next);
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {!fallback && <option value="">Type the country code yourself</option>}
          {(
            countries ?? (fallback ? [{ code: fallback, dial: "", name: fallback }] : [])
          ).map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
              {c.dial ? ` (+${c.dial})` : ""}
            </option>
          ))}
        </select>
      </div>
      <input
        id={id}
        autoFocus={autoFocus}
        type="tel"
        autoComplete="tel"
        value={shown}
        aria-invalid={invalid || undefined}
        aria-label={question.label}
        onChange={(e) => store(e.target.value)}
        onBlur={onBlur}
        placeholder={shownPlaceholder}
        className={className}
      />
    </div>
  );
}

const noSubscribe = () => () => {};

/**
 * The country the phone box starts on: the question's own, else the
 * respondent's, inside the countries it accepts. With a country rule it
 * is always one of those (round-two retest: India only showed "+" and
 * "Type the country code yourself" to a browser outside India).
 */
export function phoneFallback(
  defaultCountry: string | undefined,
  allowed: readonly string[],
  region: string | undefined,
  /** The form's country rule, when it checks phone numbers too. */
  formRule: PhoneCountryRule | null = null,
): string | undefined {
  const own = defaultCountry?.toUpperCase();
  const inside = (code: string | undefined): code is string =>
    !!code &&
    (allowed.length === 0 || allowed.includes(code)) &&
    (!formRule || phoneCountryAllowed(formRule, code));
  if (inside(own)) return own;
  if (inside(region)) return region;
  const first = allowed.find((c) => inside(c));
  if (first) return first;
  // Only the form's rule: the one country it lets in.
  if (
    allowed.length === 0 &&
    formRule?.mode === "allow" &&
    formRule.countries.length === 1
  )
    return formRule.countries[0];
  return undefined;
}

/** The country a browser's language names ("en-IN" is IN), or none. */
export function regionOfLanguage(language: string | undefined): string | undefined {
  if (!language) return undefined;
  try {
    const region = new Intl.Locale(language).maximize().region;
    return region && /^[A-Z]{2}$/.test(region) ? region : undefined;
  } catch {
    return undefined;
  }
}

/** The respondent's region from their browser; none on the server. */
function useRespondentRegion(): string | undefined {
  return useSyncExternalStore(
    noSubscribe,
    () => regionOfLanguage(navigator.language),
    () => undefined,
  );
}
