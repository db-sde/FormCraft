"use client";

import { useState, useTransition } from "react";
import { saveTrackingAction } from "@/app/(form)/forms/[id]/(sections)/integrations/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLiveStatus } from "./live-status";
import { toast } from "@/lib/toast";
import { notOnPlanMessage } from "@/domains/billing/entitlements";

/** Analytics and ad pixels (P2.12): only the IDs; Haikuform adds the
 * official snippet for each on the live form. */
export function TrackingPanel({
  formId,
  initial,
  allowed,
  advancedAllowed = true,
}: {
  /** LinkedIn and TikTok pixels (Pro and up): locked, with why, when the
   * plan lacks them (QA FC17-14). */
  advancedAllowed?: boolean;
  formId: string;
  initial: {
    gaMeasurementId: string;
    gtmContainerId: string;
    metaPixelId: string;
    linkedinPartnerId: string;
    linkedinConversionId: string;
    tiktokPixelId: string;
    consent: "none" | "ask";
  };
  allowed: boolean;
}) {
  const [values, setValues] = useState(initial);
  const showStatus = useLiveStatus("analytics");
  const [pending, start] = useTransition();
  const hasAny = Object.entries(initial).some(([k, v]) => k !== "consent" && Boolean(v));

  if (!allowed && !hasAny) {
    return (
      <p className="text-muted-foreground text-sm">
        {notOnPlanMessage("tracking_pixels")} See Settings → Plan.
      </p>
    );
  }

  const field = (
    key: Exclude<keyof typeof values, "consent">,
    label: string,
    placeholder: string,
    locked = false,
  ) => (
    <div className={`grid gap-1.5 ${locked ? "opacity-60" : ""}`}>
      <Label htmlFor={`tracking-${key}`}>{label}</Label>
      <Input
        id={`tracking-${key}`}
        value={values[key]}
        placeholder={locked ? "Pro and up" : placeholder}
        disabled={locked}
        onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
      />
    </div>
  );
  const advancedLocked = !advancedAllowed;

  return (
    <form
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await saveTrackingAction(formId, values);
          if (result.ok) {
            showStatus(
              [
                values.gaMeasurementId,
                values.gtmContainerId,
                values.metaPixelId,
                values.linkedinPartnerId,
                values.tiktokPixelId,
              ].some((id) => id.trim() !== ""),
            );
            toast.success("Saved.");
          } else toast.error(result.message);
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {field("gaMeasurementId", "Google Analytics 4", "G-XXXXXXX")}
        {field("gtmContainerId", "Google Tag Manager", "GTM-XXXXXX")}
        {field("metaPixelId", "Meta Pixel", "123456789012345")}
        {field("linkedinPartnerId", "LinkedIn Partner ID", "1234567", advancedLocked)}
        {field(
          "linkedinConversionId",
          "LinkedIn conversion ID (submit)",
          "12345678",
          advancedLocked,
        )}
        {field("tiktokPixelId", "TikTok Pixel", "C4ABCDEFGHIJKLMNOPQR", advancedLocked)}
      </div>
      {advancedLocked && (
        <p className="text-muted-foreground text-[13px]">
          {notOnPlanMessage("advanced_pixels")}
        </p>
      )}
      <label className="flex items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={values.consent === "ask"}
          onChange={(e) =>
            setValues((v) => ({ ...v, consent: e.target.checked ? "ask" : "none" }))
          }
        />
        <span className="flex flex-col">
          <b>Ask respondents first</b>
          <span className="text-muted-foreground text-xs">
            Nothing loads until they allow it on the form (remembered in their browser).
            Browsers that send Global Privacy Control never load pixels.
          </span>
        </span>
      </label>
      <p className="text-muted-foreground text-xs leading-normal">
        Events: a page view, one start (Google, Tag Manager, TikTok) and one submit
        (Google, Tag Manager, Meta “Lead”, TikTok “SubmitForm”, LinkedIn with a conversion
        ID), only after the response is saved. To check them, open the live form with{" "}
        <code>?fc_pixel_debug=1</code> and watch the browser console.
      </p>
      <p className="text-muted-foreground text-xs leading-normal">
        These load only on the live form (never in Preview) and send page views, starts
        and submissions — no answers. They set cookies and share visits with Google or
        Meta: say so in your privacy notice, and ask for consent where the law requires
        it.
      </p>
      <Button type="submit" className="self-start" disabled={pending}>
        {pending && <ButtonSpinner />}
        Save
      </Button>
    </form>
  );
}
