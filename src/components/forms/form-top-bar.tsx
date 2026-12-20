import Link from "next/link";
import { checkAvailability } from "@/domains/forms/availability";
import { ChevronRight } from "lucide-react";
import type { PublishState } from "@/domains/forms";
import { FormStatusBadge } from "./form-status-badge";
import { FormTabs, type FormTab } from "./form-tabs";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { myPermissions } from "@/domains/workspaces/permissions";
import { cn } from "cn";

/**
 * The top of a form's Responses / Integrations / Settings / Share pages
 * (Part 5): breadcrumb, the form's name, its publish state and the
 * section tabs as pills, over a hairline.
 */
export async function FormSectionHeader({
  formId,
  title,
  active,
  state,
  hasChanges = false,
  crumbs = [],
  actions,
}: {
  formId: string;
  title: string;
  active: FormTab;
  state: PublishState;
  hasChanges?: boolean;
  /** Extra breadcrumb steps after the form, e.g. a response. */
  crumbs?: { label: string; href?: string }[];
  actions?: React.ReactNode;
}) {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const viewOnly = !canEdit(workspace.role);
  const may = await myPermissions(supabase, workspace, user.id);
  // The form's name leads where this member can go: Responses, else the
  // builder (retest HF-25), else Share.
  const home = may.view_responses
    ? `/forms/${formId}/responses`
    : viewOnly
      ? `/forms/${formId}/share`
      : `/forms/${formId}`;
  const trail = [{ label: title, href: home }, ...crumbs];
  const { data: pause } = await supabase
    .from("forms")
    .select("staff_paused_at")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  // Closed, full or scheduled, as the dashboard says (retest N-3), read
  // with the member's own client.
  const availability =
    pause && state === "live"
      ? await checkAvailability(supabase, formId).catch(() => null)
      : null;
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:gap-5",
        // Responses, Settings and Integrations on a phone: the form's
        // header and tab bar hold all of this (phone fixes P1-7, P1-9).
        (active === "responses" || active === "settings" || active === "integrations") &&
          "max-md:hidden",
      )}
    >
      {/* On a phone the form's own header names it (phone fixes P1-3). */}
      <nav
        aria-label="Breadcrumb"
        className="flex min-w-0 items-center gap-2 text-sm max-md:hidden"
      >
        <Link
          href="/dashboard"
          className="text-muted-foreground hover:text-foreground shrink-0"
        >
          Forms
        </Link>
        {trail.map((step, i) => {
          const last = i === trail.length - 1;
          return (
            <span key={i} className="flex min-w-0 items-center gap-2">
              <ChevronRight
                aria-hidden
                className="text-subtle-foreground size-3.5 shrink-0"
              />
              {last || !step.href ? (
                <b aria-current={last ? "page" : undefined} className="truncate">
                  {step.label}
                </b>
              ) : (
                <Link
                  href={step.href}
                  className="text-muted-foreground hover:text-foreground truncate"
                >
                  {step.label}
                </Link>
              )}
            </span>
          );
        })}
      </nav>
      <div className="border-ink flex flex-col gap-4 border-b pb-3.5 max-md:gap-3 max-md:border-b-0 max-md:pb-0 lg:flex-row lg:items-end lg:justify-between lg:gap-5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 max-md:hidden">
          <h1 className="font-heading min-w-0 text-[28px] leading-[1.1] font-bold tracking-[-0.02em] break-words sm:text-[36px] sm:leading-[1.05]">
            {title}
          </h1>
          <FormStatusBadge
            state={state}
            hasChanges={hasChanges}
            paused={Boolean(pause?.staff_paused_at)}
            closed={availability && !availability.open ? availability.reason : null}
          />
        </div>
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          {viewOnly ? (
            <span className="text-muted-foreground text-[13px] font-semibold">
              View only
            </span>
          ) : (
            actions
          )}
          <FormTabs
            formId={formId}
            active={active}
            viewOnly={viewOnly}
            hideResponses={!may.view_responses}
            className={cn(
              "no-scrollbar max-w-full overflow-x-auto",
              // The tab bar has Responses on a phone.
              active === "responses" && "max-md:hidden",
            )}
          />
        </div>
      </div>
    </div>
  );
}
