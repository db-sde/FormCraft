import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { adminSurfaceEnabled } from "@/lib/admin/surface";
import { ViewerProvider } from "@/components/local-time";
import { VIEWER_COOKIE, parseViewer } from "@/lib/time/viewer";

export const metadata: Metadata = {
  // Absolute, so Home's tab isn't "Haikuform staff · Haikuform" (the
  // root layout's template would add the brand again).
  title: { absolute: "Haikuform staff", template: "%s · Haikuform staff" },
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/** The Super Admin portal: a 404 unless ADMIN_SURFACE serves it (surface.ts).
 * Times render in the zone the staff member's browser reported (QA RT2-02). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!adminSurfaceEnabled()) notFound();
  const viewer = parseViewer((await cookies()).get(VIEWER_COOKIE)?.value);
  return (
    <ViewerProvider value={viewer} labelZone>
      <div className="bg-background min-h-dvh">{children}</div>
    </ViewerProvider>
  );
}
