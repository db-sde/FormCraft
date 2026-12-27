"use client";

import { PlanGate, PlanLockNote } from "@/components/shared/plan-gate";
import { useBuilderCapabilities } from "./builder-capabilities";
import { mediaOf } from "@/domains/forms/media";
import { MediaSettings } from "./media-settings";
import { useState } from "react";
import type { EndingV1, FormSchemaV1 } from "@/domains/forms/schema/v1";
import { DEFAULT_REDIRECT_DELAY } from "@/domains/forms/redirect";
import { isSchedulerUrl } from "@/domains/forms/scheduler";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PANEL_INPUT, PanelField, SectionHead, SwitchRow } from "./panel-ui";
import { hasRecall } from "@/domains/logic/recall-pattern";
import { RecallFallbacks } from "./pipe-fields";
import type { RecallChoice } from "./recall-menu";
import { ContentBlocksSettings } from "./content-blocks-settings";
import { CelebrationField, EndingButtonFields } from "./ending-touches";
import { redirectsByItself } from "@/domains/forms/celebration";

const DELAYS = [0, 3, 5, 10, 30];

function DelaySelect({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (seconds: number) => void;
  label: string;
}) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger className="h-[38px] w-full" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {DELAYS.map((s) => (
          <SelectItem key={s} value={String(s)}>
            {s === 0 ? "Straight away" : `After ${s} seconds`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Settings for the selected ending (Part 4, right panel). Its title
 * and description are edited on the canvas. The form's default
 * redirect (P2.9) lives here too: it's what endings without their own
 * redirect do. */
export function EndingSettingsPanel({
  ending,
  onChange,
  meta,
  onMetaChange,
  brandingRemovable = true,
  badgeOn = false,
  workspaceId,
  formId,
  endingMediaAllowed = true,
  unavailableEmbeds,
  recall = [],
}: {
  /** The names of answers piped into the title and description. */
  recall?: RecallChoice[];
  /** Media blocks on endings need Pro (P1 spec 13). */
  endingMediaAllowed?: boolean;
  /** Linked posts the checks found gone, for flags. */
  unavailableEmbeds?: ReadonlySet<string>;
  brandingRemovable?: boolean;
  /** The form's own "Made with Haikuform" switch (badgeSwitchOn). */
  badgeOn?: boolean;
  /** For uploading a picture or GIF (P1 spec 2); no Media section
   * without them. */
  workspaceId?: string;
  formId?: string;
  ending: EndingV1;
  onChange: (next: EndingV1) => void;
  meta?: FormSchemaV1["meta"];
  onMetaChange?: (next: FormSchemaV1["meta"]) => void;
}) {
  const fallback = meta?.defaultRedirect;
  // Typed text, so a half-written URL doesn't fail the whole draft's save:
  // only a valid https address is stored.
  const [defaultUrl, setDefaultUrl] = useState(fallback?.url ?? "");
  const defaultValid = /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(defaultUrl);

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
      {(hasRecall(ending.title) || hasRecall(ending.description)) && (
        <>
          {/* As for a question's: the boxes show names, so what shows when
              an answer is blank is set here (round-four list N-1). */}
          <SectionHead>Piped answers</SectionHead>
          <div className="col-span-full flex flex-col gap-1.5">
            <RecallFallbacks
              value={ending.title}
              recall={recall}
              onValueChange={(title) => onChange({ ...ending, title })}
            />
            <RecallFallbacks
              value={ending.description ?? ""}
              recall={recall}
              onValueChange={(description) => onChange({ ...ending, description })}
            />
            <span className="text-muted-foreground text-[12.5px]">
              Click one to set what shows when there&apos;s no answer.
            </span>
          </div>
        </>
      )}
      <CelebrationField ending={ending} onChange={onChange} />
      <ContentBlocksSettings
        blocks={ending.blocks}
        onChange={(blocks) => onChange({ ...ending, blocks })}
        workspaceId={workspaceId}
        formId={formId}
        unavailable={unavailableEmbeds}
        mediaNote={
          endingMediaAllowed
            ? undefined
            : // QA BUG-54: say which media. A picture, GIF or video in the
              // Media section is every plan (P1 spec 2); posts and videos
              // from a link under the title are Pro (P1 spec 13).
              "Posts and videos from a link under the title are on Pro and up on endings. Text, pictures, dividers and the Media section below are on every plan."
        }
      />
      <EndingButtonFields
        ending={ending}
        onChange={onChange}
        inheritsDefault={!!fallback}
      />
      {ending.redirectUrl && redirectsByItself(ending) && (
        <PanelField label="Countdown">
          <DelaySelect
            label="When to redirect"
            value={ending.redirectDelaySeconds ?? DEFAULT_REDIRECT_DELAY}
            onChange={(redirectDelaySeconds) =>
              onChange({ ...ending, redirectDelaySeconds })
            }
          />
        </PanelField>
      )}
      <SchedulerGate ending={ending} onChange={onChange} />
      {workspaceId && formId && (
        <MediaSettings
          media={mediaOf(ending)}
          onChange={(media) => onChange({ ...ending, media })}
          workspaceId={workspaceId}
          formId={formId}
        />
      )}
      {meta && onMetaChange && (
        // The whole form's switch (growth flywheel v1): the badge shows on
        // every page, not just this ending.
        <SwitchRow
          label="Show “Made with Haikuform”"
          hint={
            brandingRemovable
              ? "On every page of this form."
              : "On every page of Free forms."
          }
          checked={!brandingRemovable || badgeOn}
          disabled={!brandingRemovable}
          onCheckedChange={(on) => onMetaChange({ ...meta, showBadge: on })}
        />
      )}
      {meta && onMetaChange && (
        // The card under the thank-you message and on closed pages (bug
        // list HF-82: people looked for it here). It follows the plan, like
        // the badge: always on Free, never on paid plans.
        <SwitchRow
          label="Show “Make a form like this”"
          hint={
            brandingRemovable
              ? "Shown on Free forms only, under the thank-you message and on closed pages."
              : "Under the thank-you message and on closed pages of Free forms."
          }
          checked={!brandingRemovable}
          disabled
          onCheckedChange={() => {}}
        />
      )}
      {meta && onMetaChange && !brandingRemovable && (
        // Both switches come off on Starter: badge, reason, Upgrade
        // (retest HF-11).
        <PlanLockNote
          feature="remove_branding"
          className="col-span-full"
          reason="Turning these off starts on Starter."
        />
      )}

      {meta && onMetaChange && (
        <>
          <SectionHead>Every ending</SectionHead>
          <PanelField
            label="Default redirect (optional)"
            hint={
              defaultUrl && !defaultValid
                ? "Use a full https:// address."
                : "For endings without their own redirect URL."
            }
          >
            <Input
              type="url"
              className={PANEL_INPUT}
              value={defaultUrl}
              placeholder="https://example.com/next"
              aria-invalid={!!defaultUrl && !defaultValid}
              onChange={(e) => {
                const url = e.target.value.trim();
                setDefaultUrl(e.target.value);
                if (!url) {
                  onMetaChange({ ...meta, defaultRedirect: undefined });
                } else if (/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(url)) {
                  onMetaChange({
                    ...meta,
                    defaultRedirect: {
                      url,
                      delaySeconds: fallback?.delaySeconds ?? DEFAULT_REDIRECT_DELAY,
                    },
                  });
                }
              }}
            />
          </PanelField>
          {fallback && (
            <PanelField label="Default redirect">
              <DelaySelect
                label="When to use the default redirect"
                value={fallback.delaySeconds}
                onChange={(delaySeconds) =>
                  onMetaChange({
                    ...meta,
                    defaultRedirect: { ...fallback, delaySeconds },
                  })
                }
              />
            </PanelField>
          )}
        </>
      )}
    </div>
  );
}

/** The booking page field, locked below Starter (bug list HF-10, HF-11).
 * One that's already set can still be cleared. */
function SchedulerGate({
  ending,
  onChange,
}: {
  ending: EndingV1;
  onChange: (next: EndingV1) => void;
}) {
  const { entitlements } = useBuilderCapabilities();
  const locked = entitlements?.ending_scheduler === false;
  return (
    <>
      <PlanGate
        feature="ending_scheduler"
        allowed={!locked || !!ending.scheduler}
        reason="Calendly and Cal.com booking pages on endings are on Starter and up."
      >
        <SchedulerField ending={ending} onChange={onChange} />
      </PlanGate>
      {locked && ending.scheduler && (
        <PlanLockNote
          feature="ending_scheduler"
          reason="Booking pages on endings are on Starter and up: the live form doesn't show it. Remove it or upgrade to publish."
        />
      )}
    </>
  );
}

/** A Calendly / Cal.com booking page on this ending (P2.16). Shown on the
 * live form only on plans with it (Starter and up). */
function SchedulerField({
  ending,
  onChange,
}: {
  ending: EndingV1;
  onChange: (next: EndingV1) => void;
}) {
  const provider = ending.scheduler?.provider ?? "none";
  const [url, setUrl] = useState(ending.scheduler?.url ?? "");
  const valid = provider !== "none" && isSchedulerUrl(provider, url);
  return (
    <>
      <PanelField label="Booking page">
        <Select
          value={provider}
          onValueChange={(next) => {
            if (next === "none") onChange({ ...ending, scheduler: undefined });
            else if (isSchedulerUrl(next as "calendly" | "cal", url)) {
              onChange({
                ...ending,
                scheduler: { provider: next as "calendly" | "cal", url },
              });
            } else {
              onChange({ ...ending, scheduler: undefined });
            }
          }}
        >
          <SelectTrigger className="h-[38px] w-full" aria-label="Booking page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None</SelectItem>
            <SelectItem value="calendly">Calendly</SelectItem>
            <SelectItem value="cal">Cal.com</SelectItem>
          </SelectContent>
        </Select>
      </PanelField>
      <PanelField
        label="Booking link"
        hint={
          url && !valid
            ? "Use your Calendly or Cal.com link (https://calendly.com/… or https://cal.com/…)."
            : "Shown on this ending, filled in with their name and email."
        }
      >
        <Input
          type="url"
          className={PANEL_INPUT}
          value={url}
          placeholder="https://calendly.com/you/intro"
          onChange={(e) => {
            const next = e.target.value.trim();
            setUrl(e.target.value);
            const chosen: "calendly" | "cal" | null = /calendly\.com/.test(next)
              ? "calendly"
              : /cal\.com/.test(next)
                ? "cal"
                : null;
            if (chosen && isSchedulerUrl(chosen, next)) {
              onChange({ ...ending, scheduler: { provider: chosen, url: next } });
            } else if (!next) {
              onChange({ ...ending, scheduler: undefined });
            }
          }}
        />
      </PanelField>
    </>
  );
}
