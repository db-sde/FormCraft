"use client";

import { useId, useState } from "react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  DEFAULT_BLOCKED_MESSAGE,
  emailChecksOf,
  phoneChecksOf,
} from "@/domains/leads/checks";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PANEL_INPUT, PanelField, PanelNote, SectionHead } from "./panel-ui";
import { PlanBadge } from "@/components/shared/plan-badge";
import { PlanLockNote } from "@/components/shared/plan-gate";

/**
 * "Checks" on email and phone questions (P2 spec 5, screen lead-01).
 * Mail-server, throwaway, team-address and work-email checks, and
 * mobile-only numbers, need Pro (bug list D-10): below it they show off
 * and locked, saving drops them, and the server ignores them.
 */

type Email = Extract<QuestionV1, { type: "email" }>;
type Phone = Extract<QuestionV1, { type: "phone" }>;
type EmailChecksSetting = NonNullable<Email["settings"]["checks"]>;
type PhoneChecksSetting = NonNullable<Phone["settings"]["checks"]>;

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function CheckRow({
  label,
  hint,
  checked,
  onCheckedChange,
  pro,
  allowed = true,
  disabled,
  testId,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
  /** Needs Pro: shows the badge. */
  pro?: boolean;
  /** The plan has it. */
  allowed?: boolean;
  disabled?: boolean;
  testId?: string;
}) {
  const id = useId();
  return (
    <div
      data-testid={testId}
      className="bg-background col-span-full flex items-start justify-between gap-3 rounded-sm px-3 py-2.5"
    >
      <label htmlFor={id} className="flex cursor-pointer flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <b className="text-sm">{label}</b>
          {pro && <PlanBadge plan="Pro" locked={!allowed} />}
        </span>
        <span className="text-muted-foreground text-[12.5px]">{hint}</span>
      </label>
      {/* Locked below Pro: shown off, and it can't be switched on (bug
          list HF-12). Saving drops it from the form too. */}
      <Switch
        id={id}
        checked={checked && allowed}
        onCheckedChange={onCheckedChange}
        disabled={disabled || !allowed}
        aria-disabled={disabled || !allowed}
      />
    </div>
  );
}

/** A comma-separated list kept as typed until it's left, then tidied.
 * Keyed by its saved value, so an outside change (undo) shows. */
function ListField({
  label,
  hint,
  values,
  placeholder,
  normalize,
  onChange,
}: {
  label: string;
  hint: string;
  values: string[];
  placeholder: string;
  normalize: (raw: string) => string | null;
  onChange: (values: string[]) => void;
}) {
  const [text, setText] = useState(values.join(", "));
  return (
    <PanelField label={label} hint={hint}>
      <Input
        className={PANEL_INPUT}
        aria-label={label}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const kept = [
            ...new Set(
              text
                .split(/[\s,;]+/)
                .map((v) => normalize(v))
                .filter((v): v is string => !!v),
            ),
          ];
          setText(kept.join(", "));
          onChange(kept);
        }}
      />
    </PanelField>
  );
}

export function EmailCheckSettings({
  question,
  onChange,
  allowed,
}: {
  question: Email;
  onChange: (next: QuestionV1) => void;
  /** The workspace has the Pro checks. */
  allowed: boolean;
}) {
  const c = emailChecksOf(question);
  const set = (patch: Partial<EmailChecksSetting>) =>
    onChange({
      ...question,
      settings: {
        ...question.settings,
        checks: { ...question.settings.checks, typos: c.typos, ...patch },
      },
    });
  return (
    <>
      <SectionHead>Checks</SectionHead>
      <CheckRow
        label="Suggest fixes for typos"
        hint="gmial.com, yaho.com, outlook.con and the like. It never blocks."
        checked={c.typos}
        onCheckedChange={(typos) => set({ typos })}
      />
      <CheckRow
        label="Check the domain can get email"
        hint="Looks up its mail server when they leave the field. A slow lookup never stops anyone."
        checked={c.mx}
        pro
        allowed={allowed}
        onCheckedChange={(mx) => set({ mx: mx || undefined })}
      />
      <CheckRow
        label="Block throwaway addresses"
        hint="mailinator.com, 10minutemail.com and thousands more, updated weekly."
        checked={c.disposable}
        pro
        allowed={allowed}
        onCheckedChange={(disposable) => set({ disposable: disposable || undefined })}
      />
      <CheckRow
        label="Work email only"
        hint="Blocks Gmail, Yahoo, Outlook.com, Rediffmail and other free providers."
        checked={c.workOnly}
        pro
        allowed={allowed}
        onCheckedChange={(workOnly) => set({ workOnly: workOnly || undefined })}
      />
      <CheckRow
        label="Block team addresses"
        hint="info@, sales@, admin@, noreply@ and similar."
        checked={c.role}
        pro
        allowed={allowed}
        onCheckedChange={(role) => set({ role: role || undefined })}
      />
      <ListField
        key={c.allowedDomains.join(",")}
        label="Only these domains"
        hint="For internal forms: only addresses at these domains (and their subdomains)."
        values={c.allowedDomains}
        placeholder="kiranrealty.in"
        normalize={(raw) => {
          const d = raw.trim().toLowerCase().replace(/^@/, "");
          return DOMAIN.test(d) ? d : null;
        }}
        onChange={(allowedDomains) =>
          set({
            allowedDomains: allowedDomains.length
              ? allowedDomains.slice(0, 20)
              : undefined,
          })
        }
      />
      {((allowed && (c.workOnly || c.disposable || c.role)) ||
        c.allowedDomains.length > 0) && (
        <PanelField label="Message when blocked" hint="Up to 120 characters.">
          <Input
            className={PANEL_INPUT}
            aria-label="Message when blocked"
            value={question.settings.checks?.message ?? ""}
            placeholder={DEFAULT_BLOCKED_MESSAGE}
            maxLength={120}
            onChange={(e) => set({ message: e.target.value || undefined })}
          />
        </PanelField>
      )}
      {!allowed && (
        <PlanLockNote
          feature="lead_checks"
          reason="Mail-server, throwaway, work-email and team-address checks are on Pro and up."
        />
      )}
      <PanelNote>
        Checks run when they leave the field and again when the form is sent.
      </PanelNote>
    </>
  );
}

export function PhoneCheckSettings({
  question,
  onChange,
  allowed,
}: {
  question: Phone;
  onChange: (next: QuestionV1) => void;
  allowed: boolean;
}) {
  const c = phoneChecksOf(question) ?? {
    valid: false,
    allowedCountries: [],
    mobileOnly: false,
    blockFake: false,
  };
  const set = (patch: Partial<PhoneChecksSetting>) =>
    onChange({
      ...question,
      settings: {
        ...question.settings,
        checks: {
          valid: c.valid || undefined,
          blockFake: c.blockFake || undefined,
          mobileOnly: c.mobileOnly || undefined,
          allowedCountries: c.allowedCountries.length ? c.allowedCountries : undefined,
          ...patch,
        },
      },
    });
  return (
    <>
      <SectionHead>Checks</SectionHead>
      <CheckRow
        label="Check the number is valid"
        hint="A real number for its country. Respondents pick the country from a list."
        checked={c.valid}
        onCheckedChange={(valid) => set({ valid: valid || undefined })}
      />
      <ListField
        key={c.allowedCountries.join(",")}
        label="Allowed countries"
        hint="Two-letter codes, like IN, AE. Empty: any country."
        values={c.allowedCountries}
        placeholder="IN, AE"
        normalize={(raw) => {
          const code = raw.trim().toUpperCase();
          return /^[A-Z]{2}$/.test(code) ? code : null;
        }}
        onChange={(allowedCountries) =>
          set({
            allowedCountries: allowedCountries.length ? allowedCountries : undefined,
          })
        }
      />
      <CheckRow
        label="Mobile numbers only"
        hint="Refuses landlines. Reliable for India from the number itself."
        checked={c.mobileOnly}
        pro
        allowed={allowed}
        onCheckedChange={(mobileOnly) => set({ mobileOnly: mobileOnly || undefined })}
      />
      <CheckRow
        label="Block repeated digits and test numbers"
        hint="9999999999, 1234567890, 0000000000."
        checked={c.blockFake}
        onCheckedChange={(blockFake) => set({ blockFake: blockFake || undefined })}
      />
      <CheckRow
        label="Verify with a code"
        hint="Coming later."
        checked={false}
        disabled
        onCheckedChange={() => {}}
      />
      {!allowed && (
        <PlanLockNote
          feature="lead_checks"
          reason="Mobile numbers only is on Pro and up."
        />
      )}
      <PanelNote>
        Numbers are saved in the international format (+919822012345).
      </PanelNote>
    </>
  );
}
