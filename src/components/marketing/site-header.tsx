"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  ChevronDown,
  CreditCard,
  GitBranch,
  LayoutList,
  Plug,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/app-shell/brand";
import { cn } from "cn";
import { featureAnchor } from "@/domains/marketing/features";

/**
 * The Haikuform marketing header (header/README.md): a floating glass
 * pill that narrows after 40px of scroll. On wide screens Product opens
 * a mega menu; under 1000px a round menu button opens a drawer from the
 * right. Both close on Escape or the overlay and hand focus back.
 */

const FEATURES = [
  { name: "Form builder", tag: "One question at a time, or classic", Icon: LayoutList },
  { name: "Logic and branching", tag: "Show the right next question", Icon: GitBranch },
  { name: "Responses and insights", tag: "Table, summary and drop-off", Icon: BarChart3 },
  { name: "Integrations", tag: "Sheets, Slack, webhooks and more", Icon: Plug },
  { name: "Payments", tag: "Stripe and Razorpay", Icon: CreditCard },
  { name: "Bookings", tag: "Let people pick a time slot", Icon: CalendarClock },
  { name: "Share and embed", tag: "Link, QR code or on your site", Icon: Share2 },
  { name: "AI form writer", tag: "Describe it, get a first draft", Icon: Sparkles },
] as const;

const FEATURES_HREF = "/#features";
/** Each feature has its own line on the home page (phone fixes P2-12). */
const featureHref = (name: string) => `/#${featureAnchor(name)}`;

const navLink =
  "fc-focus text-ink-2 hover:bg-silk hover:text-sumi rounded-full px-4 py-2 text-[15px] font-medium whitespace-nowrap transition-colors";

export function SiteHeader({
  signedIn = false,
  current,
}: {
  signedIn?: boolean;
  /** Marks the matching link with aria-current. */
  current?: "pricing" | "templates";
}) {
  const [scrolled, setScrolled] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const productBtn = useRef<HTMLButtonElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);

  const ctaHref = signedIn ? "/dashboard" : "/signup";
  const ctaLabel = signedIn ? "Dashboard" : "Start free";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const closeMega = useCallback((refocus: boolean) => {
    setMegaOpen(false);
    if (refocus) productBtn.current?.focus();
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    menuBtn.current?.focus();
  }, []);

  // Escape closes whichever is open.
  useEffect(() => {
    if (!megaOpen && !drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (megaOpen) closeMega(true);
      if (drawerOpen) closeDrawer();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [megaOpen, drawerOpen, closeMega, closeDrawer]);

  // The drawer: lock the page, focus the close button, keep Tab inside.
  useEffect(() => {
    if (!drawerOpen) return;
    const root = drawer.current;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // After the drawer becomes visible: a hidden element can't take focus.
    const raf = requestAnimationFrame(() =>
      root?.querySelector<HTMLElement>("[data-autofocus]")?.focus(),
    );
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !root) return;
      const items = [
        ...root.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
      ].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onTab);
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onTab);
    };
  }, [drawerOpen]);

  // A wide window has no drawer.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1000px)");
    const onChange = () => {
      if (mq.matches) setDrawerOpen(false);
      else setMegaOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return (
    <>
      <header
        className={cn(
          "pointer-events-none fixed inset-x-0 top-0 z-[300] px-3 pt-2.5 transition-[padding] duration-300 motion-reduce:transition-none min-[1000px]:px-6 min-[1000px]:pt-4",
          scrolled && "pt-2 min-[1000px]:pt-2.5",
        )}
      >
        <div
          className={cn(
            "pointer-events-auto relative z-[3] mx-auto flex items-center gap-3 rounded-full border border-[rgba(23,24,28,.08)] bg-white/80 pr-1.5 pl-4 backdrop-blur-[18px] backdrop-saturate-150 transition-[max-width,height,padding,background-color,box-shadow] duration-300 motion-reduce:transition-none min-[1000px]:gap-6 min-[1000px]:pr-2.5 min-[1000px]:pl-[22px] dark:border-white/10 dark:bg-[rgba(27,29,34,.8)]",
            scrolled
              ? "shadow-pill h-[50px] max-w-[1000px] min-[1000px]:h-[54px] min-[1000px]:pl-[18px]"
              : "h-14 max-w-[1200px] bg-white/60 shadow-[0_4px_20px_rgba(23,24,28,.05)] min-[1000px]:h-16",
          )}
        >
          <Link
            href="/"
            aria-label="Haikuform home"
            className="fc-focus flex shrink-0 items-center rounded-full"
          >
            <Logo
              height={scrolled ? 26 : 30}
              className="max-[999px]:hidden [&_img]:transition-[height,width] [&_img]:duration-300"
            />
            <Logo height={scrolled ? 24 : 26} className="min-[1000px]:hidden" />
          </Link>

          {/* Wide screens */}
          <div className="ml-auto flex items-center gap-2 max-[999px]:hidden">
            <nav aria-label="Main" className="flex items-center gap-0.5">
              <button
                ref={productBtn}
                type="button"
                aria-expanded={megaOpen}
                aria-controls="site-mega"
                onClick={() => setMegaOpen((o) => !o)}
                className={cn(
                  navLink,
                  "inline-flex items-center gap-1.5",
                  megaOpen && "bg-sumi hover:bg-sumi text-white hover:text-white",
                )}
              >
                Product
                <ChevronDown
                  aria-hidden
                  className={cn("size-3 transition-transform", megaOpen && "rotate-180")}
                />
              </button>
              <Link
                href="/templates"
                className={navLink}
                aria-current={current === "templates" ? "page" : undefined}
              >
                Templates
              </Link>
              <Link
                href="/pricing"
                className={cn(navLink, current === "pricing" && "text-sumi font-bold")}
                aria-current={current === "pricing" ? "page" : undefined}
              >
                Pricing
              </Link>
            </nav>
            {!signedIn && (
              <Link
                href="/login"
                className="fc-focus text-sumi hover:border-sumi rounded-full border border-[var(--border)] bg-white px-4 py-[9px] text-[15px] font-medium transition-colors dark:bg-transparent"
              >
                Log in
              </Link>
            )}
            <Link
              href={ctaHref}
              className="fc-focus bg-primary hover:bg-primary-hover inline-flex items-center gap-2 rounded-full px-[22px] py-[11px] text-[15px] font-bold text-white transition-colors"
            >
              {ctaLabel}
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </div>

          {/* Narrow screens: Log in in the header, not only in the drawer
              (phone fixes P2-12), and Start free where there's room for
              both. Pricing has its own sticky button (P1-8). */}
          {!signedIn && (
            <Link
              href="/login"
              className="fc-focus text-sumi ml-auto inline-flex min-h-11 items-center rounded-full px-3 text-[15px] font-medium min-[1000px]:hidden dark:text-white"
            >
              Log in
            </Link>
          )}
          {current !== "pricing" && (
            <Link
              href={ctaHref}
              className={cn(
                "fc-focus bg-primary inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold text-white min-[1000px]:hidden",
                signedIn ? "ml-auto max-[359px]:hidden" : "max-[419px]:hidden",
              )}
            >
              {ctaLabel}
            </Link>
          )}
          <button
            ref={menuBtn}
            type="button"
            aria-label="Menu"
            aria-expanded={drawerOpen}
            aria-controls="site-drawer"
            onClick={() => setDrawerOpen(true)}
            className="fc-focus bg-sumi flex size-11 shrink-0 flex-col items-center justify-center gap-1 rounded-full max-[359px]:ml-auto min-[1000px]:hidden dark:bg-white"
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="block h-0.5 w-[18px] rounded-full bg-white dark:bg-[#17181c]"
              />
            ))}
          </button>
        </div>

        {/* Mega menu */}
        <div
          id="site-mega"
          className={cn(
            "relative z-[2] mx-auto mt-3 transition-[opacity,transform,visibility,max-width] duration-200 motion-reduce:transition-none max-[999px]:hidden",
            scrolled ? "max-w-[1000px]" : "max-w-[1200px]",
            megaOpen
              ? "pointer-events-auto visible opacity-100"
              : "invisible -translate-y-2 opacity-0",
          )}
        >
          <div
            aria-hidden
            onClick={() => closeMega(false)}
            className="fixed inset-0 -z-10 bg-[rgba(23,24,28,.16)] backdrop-blur-[2px]"
          />
          <div className="bg-card shadow-pop grid grid-cols-[minmax(0,1fr)_280px] gap-6 rounded-[24px] border p-6">
            <div>
              <div className="mb-3.5 flex items-center justify-between">
                <span className="text-muted-foreground text-xs font-bold tracking-[0.08em] uppercase">
                  What you can build
                </span>
                <Link
                  href={FEATURES_HREF}
                  onClick={() => closeMega(false)}
                  className="fc-focus text-indigo rounded-xs text-[13px] font-medium hover:underline"
                >
                  See every feature →
                </Link>
              </div>
              <div className="mb-4 grid grid-cols-2 gap-2">
                {FEATURES.map(({ name, tag, Icon }) => (
                  <Link
                    key={name}
                    href={featureHref(name)}
                    onClick={() => closeMega(false)}
                    className="fc-focus group hover:bg-silk relative flex items-center gap-3 overflow-hidden rounded-[14px] border px-3.5 py-3 transition-colors hover:border-transparent"
                  >
                    <span
                      aria-hidden
                      className="bg-primary absolute inset-y-0 left-0 w-[3px] opacity-0 transition-opacity group-hover:opacity-100"
                    />
                    <span className="bg-silk text-sumi grid size-9 shrink-0 place-items-center rounded-[10px] group-hover:bg-white dark:bg-white/10">
                      <Icon aria-hidden className="size-[18px]" strokeWidth={1.8} />
                    </span>
                    <span>
                      <span className="text-sumi block text-sm leading-tight font-bold dark:text-white">
                        {name}
                      </span>
                      <span className="text-muted-foreground block text-[12.5px] leading-snug">
                        {tag}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
              <div className="flex gap-3">
                <Link
                  href="/templates"
                  onClick={() => closeMega(false)}
                  className="fc-focus text-sumi hover:border-sumi flex-1 rounded-full border bg-white px-5 py-3 text-center text-sm font-bold transition-colors dark:bg-transparent dark:text-white"
                >
                  Browse templates
                </Link>
                <Link
                  href="/pricing"
                  onClick={() => closeMega(false)}
                  className="fc-focus bg-sumi flex-1 rounded-full px-5 py-3 text-center text-sm font-bold text-white transition-colors hover:bg-[#3d4048]"
                >
                  See pricing
                </Link>
              </div>
            </div>
            <div className="bg-sumi relative flex flex-col justify-between gap-4 overflow-hidden rounded-[18px] p-6 text-white">
              <div>
                <LogoMark size={44} />
                <h3 className="mt-3.5 mb-2 text-xl leading-snug font-bold">
                  Three lines can say a lot.
                </h3>
                <p className="text-sm leading-relaxed text-white/75">
                  Short forms get finished. Start from a blank page or a template and
                  publish in minutes.
                </p>
              </div>
              <Link
                href={ctaHref}
                onClick={() => closeMega(false)}
                className="fc-focus bg-primary hover:bg-primary-hover self-start rounded-full px-5 py-[11px] text-sm font-bold text-white transition-colors"
              >
                {ctaLabel}
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Drawer */}
      <div
        aria-hidden
        onClick={closeDrawer}
        className={cn(
          "fixed inset-0 z-[500] bg-[rgba(23,24,28,.35)] transition-[opacity,visibility] duration-200 motion-reduce:transition-none min-[1000px]:hidden",
          drawerOpen ? "visible opacity-100" : "invisible opacity-0",
        )}
      />
      <div
        ref={drawer}
        id="site-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={cn(
          "bg-card fixed inset-y-0 right-0 z-[501] flex w-[min(86vw,360px)] flex-col duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none min-[1000px]:hidden",
          drawerOpen
            ? // Visible at once (not transitioned), so focus can move in.
              "visible translate-x-0 shadow-[-12px_0_40px_rgba(23,24,28,.16)] transition-transform"
            : "invisible translate-x-full transition-[transform,visibility]",
        )}
      >
        <div className="flex items-center justify-between border-b py-4 pr-4 pl-5">
          <Logo height={26} />
          <button
            type="button"
            data-autofocus
            aria-label="Close menu"
            onClick={closeDrawer}
            className="fc-focus text-sumi grid size-11 place-items-center rounded-full border bg-white dark:bg-transparent dark:text-white"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pt-3 pb-5">
          <button
            type="button"
            aria-expanded={productOpen}
            onClick={() => setProductOpen((o) => !o)}
            className="fc-focus hover:bg-silk text-sumi flex min-h-[52px] w-full items-center justify-between rounded-[12px] px-3 text-left text-[17px] font-bold dark:text-white"
          >
            Product
            <ChevronDown
              aria-hidden
              className={cn("size-4 transition-transform", productOpen && "rotate-180")}
            />
          </button>
          {productOpen && (
            <div className="grid gap-0.5 pt-1 pb-2 pl-3">
              {FEATURES.map(({ name }) => (
                <Link
                  key={name}
                  href={featureHref(name)}
                  onClick={() => setDrawerOpen(false)}
                  className="fc-focus text-ink-2 hover:bg-silk hover:text-sumi flex min-h-11 items-center rounded-[10px] px-3 text-[15px] font-medium"
                >
                  {name}
                </Link>
              ))}
              <Link
                href={FEATURES_HREF}
                onClick={() => setDrawerOpen(false)}
                className="fc-focus text-indigo hover:bg-silk flex min-h-11 items-center rounded-[10px] px-3 text-[15px] font-bold"
              >
                See every feature →
              </Link>
            </div>
          )}
          <Link
            href="/templates"
            className="fc-focus hover:bg-silk text-sumi flex min-h-[52px] items-center rounded-[12px] px-3 text-[17px] font-bold dark:text-white"
          >
            Templates
          </Link>
          <Link
            href="/pricing"
            aria-current={current === "pricing" ? "page" : undefined}
            className="fc-focus hover:bg-silk text-sumi flex min-h-[52px] items-center rounded-[12px] px-3 text-[17px] font-bold dark:text-white"
          >
            Pricing
          </Link>
        </nav>
        <div className="grid gap-2.5 border-t px-5 pt-4 pb-6">
          {!signedIn && (
            <Link
              href="/login"
              className="fc-focus text-sumi flex min-h-12 items-center justify-center rounded-full border text-[15px] font-bold dark:text-white"
            >
              Log in
            </Link>
          )}
          <Link
            href={ctaHref}
            className="fc-focus bg-primary flex min-h-12 items-center justify-center gap-2 rounded-full text-[15px] font-bold text-white"
          >
            {ctaLabel}
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* Room for the fixed pill. */}
      <div aria-hidden className="h-[76px] min-[1000px]:h-24" />
    </>
  );
}
