import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SystemPage } from "@/components/shared/system-page";

export const metadata: Metadata = { title: "Not found" };

/** The staff portal's 404 (QA AR1-27): back to the portal, not to the
 * customer app. */
export default function StaffNotFound() {
  return (
    <SystemPage
      glyph="?"
      title="Not found"
      body="There's no staff page or record at this address. It may have been removed, or the link is mistyped."
      actions={
        <Button asChild className="shadow-card h-11 px-[18px]">
          <Link href="/admin">Staff home</Link>
        </Button>
      }
    />
  );
}
