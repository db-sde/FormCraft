import type { EndingV1 } from "./schema/v1";

/**
 * The "Made with FormCraft" badge (PRD P2.1). Always shown on a plan that
 * can't remove it. On one that can (Starter and up), it's off unless the
 * creator switched it on for that ending (QA FC17-P14, the product
 * owner's call on 30 Nov 2026). The plan is checked on the server that
 * renders the public form, so editing a form's settings alone can't
 * remove it.
 */
export function showsMadeWith(ending: EndingV1, brandingRemovable: boolean): boolean {
  return !brandingRemovable || ending.showMadeWith === true;
}
