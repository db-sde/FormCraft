"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SystemPage } from "@/components/shared/system-page";
import { DocumentTitle } from "@/components/shared/document-title";

/**
 * The app's own "Page not found". A client component with no props on
 * purpose: Next.js sends the root not-found boundary along with every
 * page, and as a client reference it carries none of Haikuform's name or
 * logo into a white-label form's page (P1 spec 3).
 */
export function AppNotFound() {
  return (
    <>
      <DocumentTitle title="Page not found" branded />
      <SystemPage
        glyph="?"
        title="Page not found"
        body="We looked everywhere, including under the sofa. The page may have moved, or the link might be mistyped."
        actions={
          <Button asChild className="shadow-card h-11 px-[18px]">
            <Link href="/dashboard">Go to your forms</Link>
          </Button>
        }
      />
    </>
  );
}
