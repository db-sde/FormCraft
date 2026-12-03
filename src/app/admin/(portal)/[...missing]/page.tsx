import { notFound } from "next/navigation";

/** Any other address under /admin: the staff portal's own 404. */
export default function MissingStaffPage() {
  notFound();
}
