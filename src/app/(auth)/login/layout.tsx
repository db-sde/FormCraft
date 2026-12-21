import type { Metadata } from "next";
import { currentAppHost } from "@/lib/white-label/current-app-host";

/**
 * "Log in · Haikuform" (or the agency's product name on its own host).
 * The template is set again here: a plain title in this layout dropped
 * the root's, so "Email me a sign-in link" had no product name and the
 * SSO page said "Log in" (round-two retest).
 */
export async function generateMetadata(): Promise<Metadata> {
  const { onAppHost, brand } = await currentAppHost();
  const name = onAppHost && brand ? brand.whiteLabel.productName : "Haikuform";
  return { title: { absolute: `Log in · ${name}`, template: `%s · ${name}` } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
