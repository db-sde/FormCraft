import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Not found" };

/** A missing page or record inside the portal: the staff menu stays, so
 * the way back is one click (QA AR1-27), with a breadcrumb like every
 * staff page (retest HF-96). */
export default function PortalNotFound() {
  return (
    <>
      <PageHead
        crumbs={[{ label: "Staff home", href: "/admin" }, { label: "Not found" }]}
        title="Not found"
        subtitle="There's no staff page or record at this address. It may have been removed, or the link is mistyped."
      />
      <Link className="text-sm font-semibold underline" href="/admin">
        Go to staff home
      </Link>
    </>
  );
}
