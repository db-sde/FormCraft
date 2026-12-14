/**
 * Haikuform's branding on a form (growth flywheel v1, "Plan gating, in
 * one place"). Every surface asks here: the badge on each page, the
 * "Make one like this" card on the thank-you and closed pages, and the
 * seal on the link preview image. The plan is checked on the server that
 * renders the form, so a plan change takes effect everywhere at once and
 * editing a form's settings alone can't remove the badge on Free.
 */

export type BrandedForm = {
  /** The plan can switch the badge off (Starter and up). */
  brandingRemovable: boolean;
  /** An agency's white-label workspace: never any Haikuform branding. */
  whiteLabel: boolean;
  schema: {
    meta: { showBadge?: boolean };
    endings: readonly { showMadeWith?: boolean }[];
  };
};

/** The form's own switch. Unset, an ending switched on before the switch
 * moved to the whole form (QA FC17-P14) still turns it on. */
export function badgeSwitchOn(schema: BrandedForm["schema"]): boolean {
  return schema.meta.showBadge ?? schema.endings.some((e) => e.showMadeWith === true);
}

/** Free: always. Starter and up: the form's own switch, off by default.
 * White-label: never, whatever the form says. */
export function showHaikuformBranding(form: BrandedForm): boolean {
  if (form.whiteLabel) return false;
  if (!form.brandingRemovable) return true;
  return badgeSwitchOn(form.schema);
}

/** The "Make one like this" card (thank-you, closed and full pages):
 * Free forms only in version 1. */
export function showMakeCard(form: BrandedForm): boolean {
  return showHaikuformBranding(form) && !form.brandingRemovable;
}
