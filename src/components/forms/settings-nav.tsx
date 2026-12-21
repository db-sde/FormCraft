import Link from "next/link";
import { cn } from "cn";
import type { Feature } from "@/domains/billing/entitlements";
import { PlanBadge } from "@/components/shared/plan-badge";

/** A form's settings, one section at a time (other screens §5). */
export const SETTINGS_SECTIONS = [
  { key: "open", label: "Open & closing", group: "Access" },
  { key: "link", label: "Link & URL", group: "Access" },
  { key: "password", label: "Password", group: "Access" },
  { key: "spam", label: "Spam protection", group: "Access" },
  { key: "country", label: "Restrict by country", group: "Access" },
  { key: "unfinished", label: "Unfinished responses", group: "Responses" },
  { key: "recovery", label: "Recovery emails", group: "Responses" },
  { key: "duplicates", label: "Duplicate responses", group: "Responses" },
  { key: "edits", label: "Editing after sending", group: "Responses" },
  { key: "consent", label: "Consent certificates", group: "Responses" },
  { key: "confidential", label: "Confidential feedback", group: "Responses" },
  { key: "prefill", label: "Prefill from a sheet", group: "Responses" },
  { key: "enrichment", label: "Lead enrichment", group: "Responses" },
  { key: "rewards", label: "Rewards", group: "Responses" },
  { key: "encryption", label: "Encryption", group: "Responses" },
  { key: "seo", label: "Sharing & SEO", group: "Sharing" },
  { key: "kiosk", label: "Kiosk mode", group: "Sharing" },
  { key: "code", label: "Custom code", group: "Sharing" },
  { key: "ab", label: "A/B testing", group: "Experiments" },
  { key: "style", label: "Form style", group: "Form" },
  { key: "versions", label: "Version history", group: "Form" },
  { key: "archive", label: "Archive form", group: "Form" },
] as const;

export type SettingsSectionKey = (typeof SETTINGS_SECTIONS)[number]["key"];

/** The plan feature each paid section needs, for its lock in the menu
 * (retest N-11, as Integrations shows them). */
export const SECTION_FEATURES: Partial<Record<SettingsSectionKey, Feature>> = {
  country: "country_rules",
  unfinished: "partial_responses",
  recovery: "recovery_emails",
  edits: "respondent_edits",
  consent: "consent_certificates",
  confidential: "advanced_reports",
  prefill: "data_lookups",
  enrichment: "lead_enrichment",
  // Rewards isn't here: points and badges are on every plan with it,
  // only the games need Pro, so its menu line says that instead.
  encryption: "encrypted_forms",
  seo: "custom_seo",
  kiosk: "embed_controls",
  code: "custom_code",
  ab: "ab_testing",
};

export function isSettingsSection(value: unknown): value is SettingsSectionKey {
  return SETTINGS_SECTIONS.some((s) => s.key === value);
}

const GROUPS = ["Access", "Responses", "Sharing", "Experiments", "Form"] as const;

export function SettingsNav({
  formId,
  current,
  meta,
  locks,
}: {
  formId: string;
  current: SettingsSectionKey;
  /** Short state shown after a label ("On", "Running"). */
  meta: Partial<Record<SettingsSectionKey, string>>;
  /** Sections not on this plan: the plan they need ("Pro"). */
  locks?: Partial<Record<SettingsSectionKey, string>>;
}) {
  return (
    <nav aria-label="Settings" className="min-w-0 max-md:hidden">
      <div className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col lg:overflow-visible">
        {GROUPS.map((group, i) => (
          <div key={group} className="contents">
            <span
              className={cn(
                "text-muted-foreground hidden px-2.5 pb-1.5 text-[11px] font-bold tracking-[0.09em] uppercase lg:block",
                i === 0 ? "pt-1" : "pt-3",
              )}
            >
              {group}
            </span>
            {SETTINGS_SECTIONS.filter((s) => s.group === group).map((s) => {
              const on = s.key === current;
              return (
                <Link
                  key={s.key}
                  href={`/forms/${formId}/settings?section=${s.key}`}
                  aria-current={on ? "page" : undefined}
                  scroll={false}
                  className={cn(
                    "fc-focus flex shrink-0 items-center gap-2 rounded-[7px] px-2.5 py-2 text-[13.5px] font-semibold whitespace-nowrap",
                    on ? "bg-secondary text-secondary-foreground" : "hover:bg-accent",
                  )}
                >
                  {s.label}
                  {locks?.[s.key] ? (
                    <PlanBadge plan={locks[s.key]!} className="ml-auto" />
                  ) : (
                    meta[s.key] && (
                      <span
                        className={cn(
                          "ml-auto pl-2 text-[11px] font-semibold",
                          on ? "text-secondary-foreground/80" : "text-muted-foreground",
                        )}
                      >
                        {meta[s.key]}
                      </span>
                    )
                  )}
                </Link>
              );
            })}
          </div>
        ))}
        <p className="text-muted-foreground hidden px-2.5 pt-4 text-[12px] leading-[1.45] lg:block">
          Notifications and emails live in{" "}
          <Link
            href={`/forms/${formId}/integrations?section=email`}
            className="font-semibold underline underline-offset-2"
          >
            Integrations
          </Link>
          .
        </p>
      </div>
    </nav>
  );
}
