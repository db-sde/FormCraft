import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { getWorkspacePlan } from "@/domains/billing";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { LogoMark } from "@/components/app-shell/brand";
import { CopyLinkRow } from "@/components/forms/share-now";
import { LiveShareButtons } from "@/components/make/live-share-buttons";
import { loadFormForPage } from "../load-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} is live` };
}

/**
 * "Your form is live" (growth flywheel v1, screen 06c): where a form made
 * at /make lands once it's published. The link, the ways to send it and,
 * on Free, a word about the badge.
 */
export default async function FormLivePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, workspace, form, isLive } = await loadFormForPage(id);
  if (!isLive) redirect(`/forms/${id}`);
  const [{ entitlements }, whiteLabel] = await Promise.all([
    getWorkspacePlan(supabase, workspace.id),
    effectiveWhiteLabel(supabase, workspace.id).catch(() => null),
  ]);
  const showsBadge = !entitlements.remove_branding && !whiteLabel;
  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <header className="bg-card shadow-card m-3 flex h-16 items-center gap-3 rounded-[18px] px-3 sm:m-4 sm:px-4">
        <Link
          href="/dashboard"
          aria-label="Your forms"
          className="fc-focus rounded-[8px]"
        >
          <LogoMark size={34} />
        </Link>
        <h1 className="min-w-0 truncate text-[16px] font-bold">{form.title}</h1>
        <span className="shrink-0 rounded-full bg-[#e3f1e8] px-2.5 py-1 text-[12px] font-semibold text-[#1a6b43]">
          Live
        </span>
        <div className="ml-auto flex shrink-0 gap-2">
          <Link
            href={`/forms/${id}/responses`}
            className="fc-focus border-input bg-card hover:bg-accent hidden h-10 items-center rounded-[10px] border px-4 text-[14.5px] font-semibold sm:flex"
          >
            Responses
          </Link>
          <Link
            href={`/forms/${id}`}
            className="fc-focus border-input bg-card hover:bg-accent flex h-10 items-center rounded-[10px] border px-4 text-[14.5px] font-semibold"
          >
            Edit
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-3 py-6 sm:py-14">
        <section className="bg-card border-border flex flex-col gap-5 rounded-[18px] border p-6 sm:p-9">
          <span className="flex size-14 items-center justify-center rounded-full bg-[#e3f1e8] text-[#1a6b43]">
            <Check className="size-7" strokeWidth={3} aria-hidden />
          </span>
          <div className="flex flex-col gap-2">
            <h2 className="text-[30px] leading-tight font-bold tracking-tight">
              Your form is live
            </h2>
            <p className="text-muted-foreground text-[15.5px] leading-relaxed">
              Share the link and answers will show up under Responses.
            </p>
          </div>
          <CopyLinkRow slug={form.slug} />
          <LiveShareButtons formId={id} slug={form.slug} title={form.title} />
        </section>
        {showsBadge && (
          <section
            data-testid="live-badge-note"
            className="bg-card border-border flex flex-col gap-3 rounded-[18px] border p-5 sm:flex-row sm:items-center sm:gap-4"
          >
            <span className="flex h-8 w-fit shrink-0 items-center gap-1.5 rounded-full border border-[#e3e1db] bg-white px-3 text-[12px] text-[#3d3d3a]">
              <LogoMark size={14} /> Made with{" "}
              <strong className="text-[#17181c]">Haikuform</strong>
            </span>
            <p className="text-muted-foreground flex-1 text-[14px]">
              Free forms show this small badge. Starter removes it.
            </p>
            <Link
              href="/settings?tab=plan"
              className="fc-focus border-input bg-card hover:bg-accent flex h-10 w-fit items-center rounded-[10px] border px-4 text-[14px] font-semibold"
            >
              See plans
            </Link>
          </section>
        )}
      </main>
    </div>
  );
}
