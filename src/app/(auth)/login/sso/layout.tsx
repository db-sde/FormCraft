import type { Metadata } from "next";

/** The page says "Log in with SSO"; so does its tab (round-two retest). */
export const metadata: Metadata = { title: "Log in with SSO" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
