import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Inbox } from "lucide-react";
import { listFormsForWorkspace, type FormListItem } from "@/domains/forms";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { PageHeader } from "@/components/app-shell/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalTime } from "@/components/local-time";
import { cn } from "cn";

export const metadata: Metadata = { title: "Inbox" };

/**
 * The phone's Inbox tab (phone fixes P1-1): which forms have responses
 * nobody on the team has opened yet, newest activity first, each opening
 * that form's own inbox. Every form with responses is listed below.
 */
export default async function InboxPage() {
  const { supabase, workspace } = await getCurrentWorkspace();
  const forms = await listFormsForWorkspace(supabase, workspace.id);
  const withNew = forms
    .filter((f) => f.newCount > 0)
    .sort((a, b) => b.newCount - a.newCount);
  const rest = forms.filter((f) => f.newCount === 0 && f.responseCount > 0);
  const totalNew = withNew.reduce((sum, f) => sum + f.newCount, 0);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Inbox"
        className="max-md:sr-only"
        description="New responses across your forms."
      />
      <p className="text-muted-foreground text-[14px] md:hidden">
        {totalNew === 0
          ? "No new responses. You're all caught up."
          : `${totalNew.toLocaleString()} new response${totalNew === 1 ? "" : "s"} across ${withNew.length} form${withNew.length === 1 ? "" : "s"}.`}
      </p>
      {withNew.length === 0 && rest.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Nothing here yet"
          description="Responses show up here as soon as someone finishes one of your forms."
        />
      ) : (
        <>
          {withNew.length > 0 && <FormList label="New responses" forms={withNew} isNew />}
          {rest.length > 0 && <FormList label="Everything seen" forms={rest} />}
        </>
      )}
    </div>
  );
}

function FormList({
  label,
  forms,
  isNew = false,
}: {
  label: string;
  forms: FormListItem[];
  isNew?: boolean;
}) {
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <h2 className="text-muted-foreground text-[13px] font-bold">{label}</h2>
      <ul className="border-border bg-card divide-border flex flex-col divide-y overflow-hidden rounded-[14px] border">
        {forms.map((form) => (
          <li key={form.id}>
            <Link
              href={`/forms/${form.id}/responses${isNew ? "?show=new" : ""}`}
              className="fc-focus hover:bg-hover-wash flex min-h-16 items-center gap-3 px-4 py-3"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-bold">{form.title}</span>
                <span className="text-muted-foreground text-[13px]">
                  {form.responseCount.toLocaleString()} response
                  {form.responseCount === 1 ? "" : "s"} · Edited{" "}
                  <LocalTime iso={form.updatedAt} variant="relative" />
                </span>
              </span>
              {isNew && (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-[13px] font-bold",
                    "bg-[var(--chip-changes-bg)] text-[var(--chip-changes-fg)]",
                  )}
                >
                  {form.newCount.toLocaleString()} new
                </span>
              )}
              <ChevronRight className="text-muted-foreground size-5 shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
