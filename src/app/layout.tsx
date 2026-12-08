import type { Metadata } from "next";
import {
  DM_Serif_Display,
  Inter,
  JetBrains_Mono,
  Lora,
  Nunito,
  Playfair_Display,
  Poppins,
  Zen_Kaku_Gothic_New,
} from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmHost } from "@/components/ui/confirm";
import { headers } from "next/headers";
import { ThemeProvider } from "@/components/theme-provider";

// Self-hosted at build time by next/font (no request to Google at runtime).
// Haikuform's one typeface: 400 body, 500 labels and nav, 700 titles and
// buttons (there is no 600 or 800).
const zenKaku = Zen_Kaku_Gothic_New({
  variable: "--font-zen-kaku",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

// The "Inter" choice in a form's theme (respondent forms only).
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Paid theme fonts (P2.22). Not preloaded: a font file is only fetched
// by a page that actually uses it.
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  preload: false,
});
const lora = Lora({ variable: "--font-lora", subsets: ["latin"], preload: false });
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  preload: false,
});
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"], preload: false });
const dmSerif = DM_Serif_Display({
  variable: "--font-dm-serif",
  subsets: ["latin"],
  weight: "400",
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "Haikuform", template: "%s · Haikuform" },
  description: "Build and publish forms, collect responses, and see the results.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // This request's CSP nonce (src/proxy.ts), for the one inline script
  // rendered here — the theme switcher's. Reading it also renders every
  // page per request, which a nonce needs.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${zenKaku.variable} ${jetbrainsMono.variable} ${inter.variable} ${poppins.variable} ${lora.variable} ${playfair.variable} ${nunito.variable} ${dmSerif.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider nonce={nonce}>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster />
          <ConfirmHost />
        </ThemeProvider>
      </body>
    </html>
  );
}
