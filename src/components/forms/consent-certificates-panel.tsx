"use client";

import { PlanLockNote } from "@/components/shared/plan-gate";
import { useState, useTransition } from "react";
import { Info } from "lucide-react";
import { setConsentCertificatesAction } from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/toast";

/**
 * Settings → Consent certificates (P2 spec 5): one switch. Each response
 * then gets a sealed record of the consent questions as the person saw
 * them, what they ticked and when, where the form was, and their browser.
 */
export function ConsentCertificatesPanel({
  formId,
  initial,
  consentQuestions,
  upgrade,
  canManage,
  count,
}: {
  formId: string;
  initial: boolean;
  /** The form's consent questions, by title. */
  consentQuestions: string[];
  /** Why the plan can't (null: it can). */
  upgrade: string | null;
  canManage: boolean;
  /** Certificates kept for this form so far. */
  count: number;
}) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const blocked =
    upgrade ??
    (consentQuestions.length === 0
      ? 'Add a consent question first: a checkbox or switch with "This is a consent question" on in its settings (or a consent page).'
      : null);

  function save(enabled: boolean) {
    setOn(enabled);
    start(async () => {
      const result = await setConsentCertificatesAction(formId, enabled);
      if (!result.ok) {
        setOn(!enabled);
        toast.error(result.message);
        return;
      }
      toast.success(
        enabled
          ? "On. Each new response gets a consent certificate."
          : "Off. Certificates already kept stay with their responses.",
      );
    });
  }

  return (
    <SettingsSection
      title="Consent certificates"
      description="Proof of what each person saw and agreed to, sealed when they send the form. For DPDP, GDPR and TCPA-style questions about consent."
      wide
    >
      <div className="flex flex-col gap-5" data-testid="consent-certificates">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="consent-on" className="text-[15px] font-bold">
            Keep a consent certificate for each response
          </Label>
          <Switch
            id="consent-on"
            checked={on && !upgrade}
            disabled={!canManage || pending || (blocked !== null && !on)}
            onCheckedChange={save}
          />
        </div>
        {/* Not on the plan: badge, reason and Upgrade (retest HF-11). */}
        {upgrade && <PlanLockNote feature="consent_certificates" reason={upgrade} />}
        {blocked && !upgrade && (
          <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {blocked}
          </p>
        )}
        {consentQuestions.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-semibold">Consent questions on this form</h3>
            <ul className="text-muted-foreground list-disc pl-5 text-[13.5px]">
              {consentQuestions.map((label, i) => (
                <li key={i}>{label || "Untitled"}</li>
              ))}
            </ul>
          </section>
        )}
        <section className="text-muted-foreground flex flex-col gap-1.5 text-[13.5px]">
          <h3 className="text-foreground text-sm font-semibold">
            Each certificate holds
          </h3>
          <p>
            The exact wording of each consent question as shown (in the language they
            used), whether it was ticked and when, the form version, the page the form was
            on (the page around it when embedded), their IP address (shown masked) and
            browser.
          </p>
          <p>
            It&apos;s sealed when the response is sent and can&apos;t be changed.
            It&apos;s kept as long as the response; deleting the response deletes it.
            Anyone with the downloaded file can check it at /consent/verify.
          </p>
        </section>
        {count > 0 && (
          <p className="text-[13.5px]" data-testid="consent-count">
            <strong>{count.toLocaleString("en")}</strong>{" "}
            {count === 1 ? "certificate" : "certificates"} kept for this form.
          </p>
        )}
      </div>
    </SettingsSection>
  );
}
