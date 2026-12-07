import type { Metadata } from "next";
import Link from "next/link";
import { QUESTION_TYPES } from "@/domains/forms/schema/question-types";
import { SiteFooter } from "@/components/marketing/site-footer";
import {
  ArrowRight,
  AtSign,
  BarChart3,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  CircleDot,
  CreditCard,
  Gauge,
  GitBranch,
  LayoutList,
  Paperclip,
  Plug,
  Plus,
  Share2,
  Sheet,
  Sparkles,
  Star,
  TextCursorInput,
  ToggleRight,
  Webhook,
} from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/marketing/site-header";
import { featureAnchor } from "@/domains/marketing/features";
import { SOC2_SHORT } from "@/domains/marketing/claims";
import { LogoMark } from "@/components/app-shell/brand";

const CHIPS: [string, typeof Star][] = [
  ["Short text", TextCursorInput],
  ["Multiple choice", CircleDot],
  ["Rating", Star],
  ["Email", AtSign],
  ["Opinion scale", Gauge],
  ["Yes / No", ToggleRight],
  ["File upload", Paperclip],
  ["Date", Calendar],
  ["+8 more", Plus],
];

const primaryCta =
  "fc-focus inline-flex h-[52px] items-center gap-2 rounded-full bg-primary px-7 text-base font-bold text-white transition-colors hover:bg-primary-hover";

/** A question card, the "+1 response" toast and a progress card. */
function HeroArt() {
  return (
    <div
      aria-hidden
      className="relative h-[clamp(380px,44vw,480px)] max-w-[540px] min-w-0 flex-[1_1_380px]"
    >
      <div className="bg-card shadow-card absolute top-[4%] left-0 flex w-[58%] flex-col gap-3 rounded-[18px] border p-6 max-sm:hidden">
        <span className="text-muted-foreground text-xs font-medium">2 of 5</span>
        <span className="text-[16px] leading-snug font-bold">
          How likely are you to recommend us?
        </span>
        <div className="grid grid-cols-6 gap-1.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className={
                i === 4
                  ? "border-primary bg-primary aspect-square rounded-full border"
                  : "aspect-square rounded-full border border-[#c9c6bf]"
              }
            />
          ))}
        </div>
      </div>
      <div className="bg-card shadow-lift absolute top-[22%] right-0 flex w-[62%] flex-col gap-3.5 rounded-[18px] border p-[26px] max-sm:top-0 max-sm:w-[94%]">
        <div className="bg-silk h-1 rounded-full">
          <div className="bg-primary h-full w-3/5 rounded-full" />
        </div>
        <span className="text-muted-foreground text-xs font-medium">3 of 5</span>
        <span className="text-[clamp(17px,1.8vw,20px)] leading-[1.3] font-bold">
          How did you hear about us?<span className="text-primary">*</span>
        </span>
        <div className="flex flex-col gap-[7px] text-sm">
          <span className="border-primary text-sumi flex items-center gap-2.5 rounded-[12px] border bg-[#fce9e5] px-3 py-2.5 font-bold dark:text-[#17181c]">
            <span className="bg-primary grid size-5 place-items-center rounded-[6px] text-[11px] font-bold text-white">
              A
            </span>
            A friend told me
            <Check className="text-primary ml-auto size-4" />
          </span>
          {[
            ["B", "Search"],
            ["C", "A podcast"],
          ].map(([key, label]) => (
            <span
              key={key}
              className="flex items-center gap-2.5 rounded-[12px] border px-3 py-2.5"
            >
              <span className="grid size-5 place-items-center rounded-[6px] border border-[#c9c6bf] text-[11px] font-bold">
                {key}
              </span>
              {label}
            </span>
          ))}
        </div>
        <span className="bg-primary self-start rounded-full px-[22px] py-2.5 text-sm font-bold text-white">
          OK
        </span>
      </div>
      <div className="bg-sumi shadow-card absolute top-[50%] left-0 flex items-center gap-2.5 rounded-full px-4 py-2.5 text-sm text-white max-sm:top-auto max-sm:bottom-0 dark:bg-[#2a2d33]">
        <span className="size-2 rounded-full bg-[#4cc27f]" />
        <b>+1 response</b>
        <span className="text-[#a3a7af]">just now</span>
      </div>
    </div>
  );
}

const FEATURE_CARD =
  "flex flex-col overflow-hidden rounded-[18px] border bg-card shadow-card";

const MORE_FEATURES: [string, string, typeof Star][] = [
  ["Form builder", "One question at a time, or the classic layout.", LayoutList],
  ["Logic and branching", "Show the right next question, skip the rest.", GitBranch],
  ["Responses and insights", "Table, summary and where people drop off.", BarChart3],
  ["Integrations", "Google Sheets, Slack, signed webhooks and more.", Plug],
  ["Payments", "Take a payment with Stripe or Razorpay.", CreditCard],
  ["Bookings", "Let people pick a time slot.", CalendarClock],
  ["Share and embed", "A link, a QR code or a form on your own site.", Share2],
  ["AI form writer", "Describe the form and get a first draft.", Sparkles],
];

/** Only what the product does today (phone fixes P2-12): each answer is
 * a fact the app or the pricing page already states. */
const FAQ: [string, React.ReactNode][] = [
  [
    "Is there a free plan?",
    "Yes. The Free plan doesn't run out and doesn't need a card. Upgrade when you need more.",
  ],
  [
    "What happens to answers from people who don't finish?",
    "They're saved as people go, so you see partial responses next to completed ones, and where people stopped.",
  ],
  [
    "What if I go over my plan's monthly responses?",
    "Nothing is lost. Responses past the limit are still saved and delivered, and you're asked to upgrade.",
  ],
  [
    "Can I put a form on my own website?",
    "Yes. Share a link or a QR code, or embed the form in your page.",
  ],
  [
    "Can I take payments or bookings?",
    <>
      Yes. Take a payment with Stripe or Razorpay, or let people pick a time slot, on the
      plans that include them. See{" "}
      <Link href="/pricing" className="fc-focus text-indigo rounded-xs underline">
        pricing
      </Link>
      .
    </>,
  ],
  [
    "Where is my data kept?",
    <>
      {SOC2_SHORT}. More on the{" "}
      <Link href="/security" className="fc-focus text-indigo rounded-xs underline">
        security page
      </Link>
      .
    </>,
  ],
];

export const metadata: Metadata = {
  title: { absolute: "Haikuform — Forms people enjoy filling out" },
  description: `Build conversational forms, quizzes and surveys with ${QUESTION_TYPES.length} question types, logic, payments and integrations. Unlimited responses on every plan, including Free.`,
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const accountDeleted = (await searchParams).account === "deleted";
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const heroCta = user ? "Go to dashboard" : "Start building for free";
  const heroHref = user ? "/dashboard" : "/signup";

  return (
    <div className="bg-background flex-1 overflow-x-clip">
      <SiteHeader signedIn={Boolean(user)} />

      {accountDeleted && (
        <p
          role="status"
          className="text-muted-foreground mx-auto mb-2 max-w-[1200px] px-[clamp(16px,4vw,40px)] text-sm"
        >
          Your account and all its data have been deleted.
        </p>
      )}

      <main>
        <section className="mx-auto box-content flex max-w-[1200px] flex-wrap items-center gap-[clamp(40px,6vw,72px)] px-[clamp(16px,4vw,40px)] pt-[clamp(24px,5vw,64px)] pb-[clamp(48px,8vw,104px)]">
          <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-6">
            <span className="bg-card flex items-center gap-2 self-start rounded-full border py-[5px] pr-3 pl-1.5 text-[13px] font-medium">
              <span className="rounded-full bg-[#fce9e5] px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] text-[#a9301c]">
                NEW
              </span>
              Branching logic you can actually read
            </span>
            <h1 className="font-heading text-[clamp(42px,6.6vw,80px)] leading-[1.02] font-bold tracking-[-0.015em] text-balance">
              Forms people <span className="text-primary">actually</span> enjoy filling
              out.
            </h1>
            <p className="text-muted-foreground max-w-[520px] text-[clamp(16px,1.6vw,19px)] leading-[1.6] text-pretty">
              One question at a time, in your colours and your font. Branching logic,
              responses as they come in, and a link you can share anywhere.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href={heroHref} className={primaryCta}>
                {heroCta}
                <ArrowRight className="size-[18px]" />
              </Link>
              <Link
                href="/templates"
                className="fc-focus bg-card hover:border-sumi inline-flex h-[52px] items-center rounded-full border px-[24px] text-base font-bold transition-colors"
              >
                Browse templates
              </Link>
            </div>
            <span className="text-muted-foreground text-[13.5px]">
              Free plan for good. No card needed.
            </span>
          </div>
          <HeroArt />
        </section>

        <section id="features" className="bg-card scroll-mt-24 border-t">
          <div className="mx-auto box-content flex max-w-[1200px] flex-col gap-10 px-[clamp(16px,4vw,40px)] py-[clamp(48px,7vw,88px)]">
            <h2 className="font-heading max-w-[640px] text-[clamp(30px,4.2vw,48px)] leading-[1.08] font-bold tracking-[-0.015em] text-balance">
              Everything a form needs. Nothing it doesn&apos;t.
            </h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-5">
              <div className={FEATURE_CARD}>
                <div className="bg-silk flex h-[180px] flex-wrap content-center gap-2 border-b p-5">
                  {CHIPS.map(([name, Icon]) => (
                    <span
                      key={name}
                      className="bg-card flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12.5px] font-medium"
                    >
                      <Icon className="size-[13px]" />
                      {name}
                    </span>
                  ))}
                </div>
                <div className="flex flex-col gap-2 p-[22px]">
                  <h3 className="font-heading text-[21px] leading-[1.2] font-bold">
                    Build in minutes
                  </h3>
                  <p className="text-muted-foreground text-[15px] leading-[1.6]">
                    {QUESTION_TYPES.length} question types, easy reordering, branching
                    logic and a theme that&apos;s actually yours.
                  </p>
                </div>
              </div>
              <div className={FEATURE_CARD}>
                <div className="bg-silk flex h-[180px] items-end gap-2.5 border-b px-6 py-5">
                  <div className="flex flex-1 flex-col gap-1.5 self-center">
                    <span className="font-heading text-[40px] leading-none font-bold">
                      1,032
                    </span>
                    <span className="text-muted-foreground text-[13px] font-medium">
                      responses · 68% complete
                    </span>
                  </div>
                  <div aria-hidden className="flex h-[110px] items-end gap-1.5">
                    {[30, 55, 42, 78, 100].map((h, i) => (
                      <span
                        key={h}
                        className={
                          i >= 3
                            ? "bg-primary w-4 rounded-[4px]"
                            : "w-4 rounded-[4px] bg-[#d9d6cf] dark:bg-white/20"
                        }
                        style={{ height: `${h}%` }}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-2 p-[22px]">
                  <h3 className="font-heading text-[21px] leading-[1.2] font-bold">
                    See every response
                  </h3>
                  <p className="text-muted-foreground text-[15px] leading-[1.6]">
                    Completed and partial answers, a per-question summary, filters, and a
                    CSV whenever you want one.
                  </p>
                </div>
              </div>
              <div className={FEATURE_CARD}>
                <div className="bg-silk flex h-[180px] items-center justify-center border-b p-5">
                  <LogoMark size={52} />
                  <span className="border-input w-12 border-t border-dashed" />
                  <div className="flex flex-col gap-2.5">
                    <span className="bg-card flex items-center gap-2 rounded-[12px] border px-3 py-2 text-[13px] font-medium">
                      <Webhook className="size-[15px]" />
                      Webhook
                    </span>
                    <span className="bg-card flex items-center gap-2 rounded-[12px] border px-3 py-2 text-[13px] font-medium">
                      <Sheet className="size-[15px] text-[#1a6b43]" />
                      Google Sheets
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 p-[22px]">
                  <h3 className="font-heading text-[21px] leading-[1.2] font-bold">
                    Connect your stack
                  </h3>
                  <p className="text-muted-foreground text-[15px] leading-[1.6]">
                    Signed webhooks to your own server, or a new row in Google Sheets for
                    every completed response.
                  </p>
                </div>
              </div>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-2">
              {MORE_FEATURES.map(([name, line, Icon]) => (
                <li
                  key={name}
                  id={featureAnchor(name)}
                  // The Product menu lands on each line (phone fixes P2-12).
                  className="target:border-primary target:bg-silk flex scroll-mt-28 items-start gap-3 rounded-[14px] border px-3.5 py-3"
                >
                  <span className="bg-silk grid size-9 shrink-0 place-items-center rounded-[10px]">
                    <Icon aria-hidden className="size-[18px]" strokeWidth={1.8} />
                  </span>
                  <span>
                    <span className="block text-sm leading-tight font-bold">{name}</span>
                    <span className="text-muted-foreground block text-[13px] leading-snug">
                      {line}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="faq" className="border-t">
          <div className="mx-auto box-content flex max-w-[860px] flex-col gap-6 px-[clamp(16px,4vw,40px)] py-[clamp(48px,7vw,88px)]">
            <h2
              id="faq"
              className="font-heading text-[clamp(28px,3.8vw,40px)] leading-[1.1] font-bold tracking-[-0.015em]"
            >
              Questions people ask
            </h2>
            <div className="divide-border flex flex-col divide-y border-y">
              {FAQ.map(([question, answer]) => (
                <details key={question} className="group">
                  <summary className="fc-focus flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-xs py-3 text-[16px] font-bold [&::-webkit-details-marker]:hidden">
                    {question}
                    <ChevronDown
                      aria-hidden
                      className="text-muted-foreground size-5 shrink-0 transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="text-muted-foreground pb-4 text-[15px] leading-relaxed">
                    {answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-[#17181c] text-white">
          <div className="mx-auto box-content flex max-w-[1200px] flex-wrap items-center justify-between gap-6 px-[clamp(16px,4vw,40px)] py-[clamp(48px,7vw,80px)]">
            <div className="flex items-center gap-5">
              <LogoMark size={48} className="max-sm:hidden" />
              <h2 className="font-heading max-w-[620px] text-[clamp(28px,3.8vw,44px)] leading-[1.1] font-bold tracking-[-0.015em]">
                Your first form takes about two minutes.
              </h2>
            </div>
            <Link
              href={heroHref}
              className="inline-flex h-[52px] items-center gap-2 rounded-full bg-[#c93a23] px-7 text-base font-bold text-white transition-colors outline-none hover:bg-[#a9301c] focus-visible:shadow-[0_0_0_2px_#17181c,0_0_0_4px_#ffffff]"
            >
              {heroCta}
              <ArrowRight className="size-[18px]" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
