import Link from "next/link";
import { LogoMark } from "@/components/app-shell/brand";
import { SOC2_SHORT } from "@/domains/marketing/claims";

const FOOTER_LINKS = [
  ["/pricing", "Pricing"],
  ["/templates", "Templates"],
  ["/developers", "Developers"],
  ["/security", "Security"],
  ["/legal/subprocessors", "Subprocessors"],
  ["/legal/privacy", "Privacy"],
  ["/legal/terms", "Terms"],
] as const;

/** The footer on Haikuform's public pages: links, and the hosting line
 * (the approved SOC 2 wording, which names the providers). */
export function SiteFooter() {
  return (
    <footer className="text-muted-foreground mx-auto box-content flex max-w-[1200px] flex-col gap-3 px-[clamp(16px,4vw,40px)] py-7 text-[13.5px]">
      <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
        <span className="text-foreground flex items-center gap-2 font-bold">
          <LogoMark size={14} />
          Haikuform
        </span>
        <span>© 2026 Haikuform</span>
        <div className="flex-1" />
        {/* Phones: two columns of 44px rows (phone fixes P2-12). */}
        <nav
          aria-label="Footer"
          className="grid w-full grid-cols-2 gap-x-6 sm:flex sm:w-auto sm:flex-wrap sm:gap-y-2"
        >
          {FOOTER_LINKS.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="fc-focus flex min-h-11 items-center rounded-xs text-[15px] hover:underline sm:min-h-0 sm:text-[13.5px]"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <p>{SOC2_SHORT}</p>
    </footer>
  );
}
