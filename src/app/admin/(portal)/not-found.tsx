import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not found" };

/** A missing page or record inside the portal: the staff menu stays, so
 * the way back is one click (QA AR1-27). */
export default function PortalNotFound() {
  return (
    // The portal's shell has the page's <main>; this is inside it.
    <div className="flex flex-col items-start gap-3 py-6">
      <h1 className="text-[32px] leading-tight font-bold tracking-[-0.02em] text-[#17181C] max-sm:text-[26px]">
        Not found
      </h1>
      <p className="text-muted-foreground max-w-[60ch]">
        There&apos;s no staff page or record at this address. It may have been removed, or
        the link is mistyped.
      </p>
      <Link className="text-sm font-semibold underline" href="/admin">
        Staff home
      </Link>
    </div>
  );
}
