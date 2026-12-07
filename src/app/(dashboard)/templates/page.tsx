import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FilePlus, LayoutTemplate, Plus } from "lucide-react";
import {
  categoryName,
  categoryRank,
  listTemplates,
  listWorkspaceTemplates,
} from "@/domains/templates";
import { canAdmin, canEdit } from "@/domains/workspaces";
import { WorkspaceTemplates } from "@/components/dashboard/workspace-template-card";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { getWorkspacePlan } from "@/domains/billing";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import {
  createBlankFormAction,
  createFormAction,
  createFormFromTemplateAction,
} from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState } from "@/components/shared/empty-state";
import { FormPreviewArt } from "@/components/forms/form-preview-art";
import { GenerateFormCard } from "@/components/dashboard/generate-form-card";
import { ImportFormCard } from "@/components/dashboard/import-form-card";
import { aiConfigured } from "@/domains/ai/config";
import { cn } from "cn";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category: picked } = await searchParams;
  const { supabase, user, workspace } = await getCurrentWorkspace();
  const [templates, own, plan] = await Promise.all([
    listTemplates(supabase),
    listWorkspaceTemplates(supabase, workspace.id, user.id),
    getWorkspacePlan(supabase, workspace.id),
  ]);
  const allCategories = [...new Set(templates.map((tpl) => tpl.category))].sort(
    (a, b) => categoryRank(a) - categoryRank(b),
  );
  // A phone's category chips (phone fixes P1-2) narrow to one category.
  const category = allCategories.includes(picked ?? "") ? picked : undefined;
  const categories = category ? [category] : allCategories;

  return (
    <div className="flex flex-col gap-[22px]">
      <Link
        href="/dashboard"
        className="fc-focus text-muted-foreground hover:text-foreground flex w-fit items-center gap-1.5 rounded-xs text-sm font-semibold max-md:hidden"
      >
        <ArrowLeft className="size-4" />
        Back to forms
      </Link>
      {allCategories.length > 1 && (
        <nav
          aria-label="Template categories"
          className="-mx-4 -mb-2 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 md:hidden"
        >
          {[undefined, ...allCategories].map((c) => (
            <Link
              key={c ?? "all"}
              href={c ? `/templates?category=${encodeURIComponent(c)}` : "/templates"}
              aria-current={c === category ? "page" : undefined}
              scroll={false}
              className={cn(
                "fc-focus flex h-11 shrink-0 items-center rounded-full px-3.5 text-[14px] whitespace-nowrap",
                c === category
                  ? "bg-secondary text-secondary-foreground font-medium"
                  : "border-input bg-card border",
              )}
            >
              {c ? categoryName(c) : "All"}
            </Link>
          ))}
        </nav>
      )}
      <div className="max-md:sr-only">
        <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.015em] sm:text-[56px] sm:tracking-[-0.015em]">
          Choose a template
        </h1>
        <p className="text-muted-foreground mt-2.5 text-[15px]">
          Start from something that works, then make it yours.
        </p>
      </div>

      <div className="grid gap-3 max-md:hidden sm:grid-cols-2">
        <form action={createFormAction}>
          <button
            type="submit"
            className="fc-focus group border-ink bg-card hover:bg-accent flex h-full w-full items-center gap-[18px] rounded-lg border border-dashed px-5 py-4 text-left"
          >
            <span className="border-ink bg-primary shadow-raised grid size-11 shrink-0 place-items-center rounded-sm border text-white">
              <Plus className="size-5" />
            </span>
            <span className="flex flex-col gap-[3px]">
              <span className="font-heading text-lg leading-[1.2] font-bold">
                Start from scratch
              </span>
              <span className="text-muted-foreground text-sm">
                A short contact form to reshape: a welcome, a question and contact
                details.
              </span>
            </span>
          </button>
        </form>
        <form action={createBlankFormAction}>
          <button
            type="submit"
            className="fc-focus group border-ink bg-card hover:bg-accent flex h-full w-full items-center gap-[18px] rounded-lg border border-dashed px-5 py-4 text-left"
          >
            <span className="border-ink bg-card shadow-raised grid size-11 shrink-0 place-items-center rounded-sm border">
              <FilePlus className="size-5" />
            </span>
            <span className="flex flex-col gap-[3px]">
              <span className="font-heading text-lg leading-[1.2] font-bold">
                Blank form
              </span>
              <span className="text-muted-foreground text-sm">
                Just a welcome screen. Add every question yourself.
              </span>
            </span>
          </button>
        </form>
      </div>

      {own.length > 0 && (
        <section
          // On a phone, Haikuform's templates come first (P1-2).
          className="mt-3 flex flex-col gap-3.5 max-md:order-last"
          aria-label="Your workspace's templates"
        >
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-heading text-[26px] leading-[1.1] font-bold tracking-[-0.02em]">
              Your workspace&apos;s templates
            </h2>
            <span className="text-muted-foreground text-[13px]">
              {own.length} template{own.length === 1 ? "" : "s"}
            </span>
          </div>
          <WorkspaceTemplates
            templates={own}
            canEdit={canEdit(workspace.role)}
            canAdmin={canAdmin(workspace.role)}
          />
        </section>
      )}

      <div id="describe" className="scroll-mt-20 max-md:order-last">
        <GenerateFormCard
          enabled={aiConfigured()}
          lockedReason={
            plan.entitlements.ai_form_tools ? null : notOnPlanMessage("ai_form_tools")
          }
        />
      </div>
      <div id="import" className="scroll-mt-20 max-md:order-last">
        <ImportFormCard />
      </div>

      {templates.length === 0 && (
        <EmptyState
          icon={LayoutTemplate}
          tint="var(--silk)"
          title="No templates here yet"
          description="We're still stocking the shelves. A blank form is just as quick."
          className="py-10"
        />
      )}

      {categories.map((category) => {
        const items = templates.filter((tpl) => tpl.category === category);
        return (
          <section
            key={categoryName(category)}
            className="mt-3 flex flex-col gap-3.5 max-md:mt-0"
          >
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-heading text-[26px] leading-[1.1] font-bold tracking-[-0.02em] max-md:text-[20px]">
                {category}
              </h2>
              <span className="text-muted-foreground text-[13px]">
                {items.length} template{items.length === 1 ? "" : "s"}
              </span>
            </div>
            {/* Two compact columns on a phone (P1-2). */}
            <div className="wide:grid-cols-4 grid grid-cols-2 gap-3 md:gap-[22px] lg:grid-cols-3">
              {/* An odd last card takes the whole row on a phone, so no
                  empty slot (phone fixes P2-15). */}
              {items.map((template) => (
                <div
                  key={template.id}
                  className="border-ink bg-card flex flex-col overflow-hidden rounded-lg border max-md:last:odd:col-span-2"
                >
                  <FormPreviewArt
                    preview={template.preview}
                    progress={false}
                    className="border-ink h-[136px] border-b max-md:h-[84px]"
                  />
                  <div className="flex flex-1 flex-col gap-1.5 p-[18px] max-md:gap-1 max-md:p-3">
                    <h3 className="font-heading text-[17px] leading-[1.3] font-bold max-md:text-[15px]">
                      {template.title}
                    </h3>
                    <p className="text-muted-foreground flex-1 text-sm leading-[1.45] text-pretty max-md:hidden">
                      {template.description}
                    </p>
                    <p className="text-muted-foreground mt-1 flex-1 text-[12.5px] md:flex-none">
                      {template.questionCount} question
                      {template.questionCount === 1 ? "" : "s"} · ~
                      {Math.max(1, Math.round(template.questionCount / 3))} min
                    </p>
                    <form
                      action={createFormFromTemplateAction.bind(null, template.id)}
                      className="mt-2.5"
                    >
                      <SubmitButton
                        variant="outline"
                        className="data-[loading=true]:bg-primary w-full font-semibold max-md:h-11"
                        pendingLabel="Creating form…"
                      >
                        Use this template
                      </SubmitButton>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
