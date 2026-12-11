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
import { ProductBrandProvider } from "@/components/app-shell/product-brand";
import { currentAppHost, currentProductBrand } from "@/lib/white-label/current-app-host";
import { hoverOf } from "@/domains/white-label";
import { BLANK_ICON } from "@/app/f/[slug]/respondent-metadata";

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

/** The link-preview image is set here rather than as an
 * app/opengraph-image file: a file would be added on every host, including
 * an agency's own sign-in address (white-label phase C). Pages that set
 * their own openGraph replace it, as they did the file. */
const HAIKUFORM_METADATA: Metadata = {
  ...(process.env.NEXT_PUBLIC_APP_URL
    ? { metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL) }
    : {}),
  title: { default: "Haikuform", template: "%s · Haikuform" },
  description: "Build and publish forms, collect responses, and see the results.",
  openGraph: {
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Haikuform: short forms people enjoy filling out.",
      },
    ],
  },
};

/** On an agency's own sign-in address (white-label phase C), its product
 * name in every title and its mark as the icon; Haikuform's elsewhere. */
export async function generateMetadata(): Promise<Metadata> {
  const { onAppHost, brand } = await currentAppHost();
  if (!onAppHost) return HAIKUFORM_METADATA;
  if (!brand) return { title: "Not in use", robots: { index: false, follow: false } };
  const name = brand.whiteLabel.productName;
  const icon = brand.whiteLabel.markUrl ?? BLANK_ICON;
  return {
    title: { default: name, template: `%s · ${name}` },
    description: `Sign in to ${name}.`,
    robots: { index: false, follow: false },
    icons: { icon, shortcut: icon, apple: icon },
    // Set here so Haikuform's link-preview image and its text aren't used.
    openGraph: { title: name, siteName: name },
    twitter: { card: "summary", title: name },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // This request's CSP nonce (src/proxy.ts), for the one inline script
  // rendered here — the theme switcher's. Reading it also renders every
  // page per request, which a nonce needs.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { onAppHost, brand } = await currentAppHost();
  const product = await currentProductBrand();
  // The agency's colour on buttons, both themes (it passes 4.5 : 1 with
  // white, checked when it's saved). Ink, lines and focus stay as they are.
  const primary = brand?.whiteLabel.colours.primary;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${zenKaku.variable} ${jetbrainsMono.variable} ${inter.variable} ${poppins.variable} ${lora.variable} ${playfair.variable} ${nunito.variable} ${dmSerif.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {primary && /^#[0-9a-fA-F]{6}$/.test(primary) && (
          <style
            nonce={nonce}
          >{`:root,.dark{--primary:${primary};--primary-foreground:#ffffff;--primary-hover:${hoverOf(primary)}}`}</style>
        )}
        <ThemeProvider nonce={nonce}>
          <ProductBrandProvider value={product ?? undefined}>
            {onAppHost && !brand ? (
              <main className="grid min-h-screen place-items-center p-8 text-center">
                <div>
                  <h1 className="text-2xl font-bold">This address is not in use</h1>
                  <p className="text-muted-foreground mt-2">
                    There&apos;s nothing to sign in to here at the moment.
                  </p>
                </div>
              </main>
            ) : (
              <TooltipProvider>{children}</TooltipProvider>
            )}
          </ProductBrandProvider>
          <Toaster />
          <ConfirmHost />
        </ThemeProvider>
      </body>
    </html>
  );
}
