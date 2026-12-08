import { notFound } from "next/navigation";

/**
 * Any other address under /admin: the staff 404, inside the portal's
 * shell (layout.tsx). It sits outside the (portal) group on purpose:
 * under the portal's loading.tsx the page streamed, so the 200 was
 * already sent before notFound() ran (QA AD24-06, run 24).
 */
export default function MissingStaffPage() {
  notFound();
}
