"use client";

import { usePathname } from "next/navigation";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Light / Dark / System for the creator app (Account settings). Follows
 * the OS by default. Respondent forms (/f/…) and shared results reports
 * (/r/…, P2 spec 9) are always drawn in the creator's own theme, so the
 * app's dark mode is switched off there.
 */
export function ThemeProvider({
  children,
  nonce,
}: {
  children: React.ReactNode;
  /** The page's CSP nonce, for next-themes' inline script. */
  nonce?: string;
}) {
  const pathname = usePathname();
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
      forcedTheme={
        pathname?.startsWith("/f/") || pathname?.startsWith("/r/") ? "light" : undefined
      }
    >
      {children}
    </NextThemesProvider>
  );
}
