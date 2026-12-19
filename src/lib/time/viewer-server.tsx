import "server-only";
import { cookies } from "next/headers";
import { ViewerProvider } from "@/components/local-time";
import { VIEWER_COOKIE, parseViewer, type Viewer } from "@/lib/time/viewer";

/** The zone and locale the viewer's browser reported, or null before it
 * has (its first page). */
export async function reportedViewer(): Promise<Viewer | null> {
  return parseViewer((await cookies()).get(VIEWER_COOKIE)?.value);
}

/** The same, falling back to UTC, for times a server page writes out
 * (bug list HF-38). */
export async function getViewer(): Promise<Viewer> {
  return (await reportedViewer()) ?? { timeZone: "UTC", locale: "en-GB" };
}

/** Gives the pages inside it the viewer's zone, so times render in it on
 * the server and don't change once the browser takes over. */
export async function ViewerZone({ children }: { children: React.ReactNode }) {
  return <ViewerProvider value={await reportedViewer()}>{children}</ViewerProvider>;
}
