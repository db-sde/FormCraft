import Link from "next/link";
import { Contact, Mail, Phone, UsersRound } from "lucide-react";
import { listLeads } from "@/domains/leads";
import { listFormsForWorkspace } from "@/domains/forms";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { PageHeader } from "@/components/app-shell/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { FormFilter } from "@/components/dashboard/form-filter";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Metadata } from "next";
import { responseActivity } from "@/domains/responses/activity";
import { ActivityChip } from "@/components/responses/activity-chip";
import { DeleteResponseButton } from "@/components/responses/delete-response-button";
import { SearchBox } from "@/components/shared/search-box";
import { ExportMenu } from "@/components/shared/export-menu";
import { canEdit } from "@/domains/workspaces";
import { minimumPlan, planBlocks } from "@/domains/billing/entitlements";
import { LockedPreview } from "@/components/shared/locked-preview";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; form?: string; q?: string }>;
}) {
  const { page: pageParam, form: formParam, q } = await searchParams;
  const { supabase, workspace } = await getCurrentWorkspace();
  // The leads list is a Pro-and-up report (pricing doc).
  const blocked = await planBlocks(supabase, workspace.id, "advanced_reports");
  if (blocked) {
    // Not a dead end (other screens §7): the page as it would look, with
    // sample people, and what the plan adds.
    const plan = minimumPlan("advanced_reports") ?? "Pro";
    return (
      <>
        <PageHeader
          title="Leads"
          description="Everyone who left their contact details in one of your forms — including people who didn't finish."
        />
        <LockedPreview
          plan={plan}
          title="Every contact from every form, in one list"
          description="A Contact info step saves the name, email and phone the moment someone gets past it, even if they never submit. Your current plan doesn't include it."
          bullets={[
            "People who didn't finish, with how far they got",
            "Search and filter by form",
            "Export to CSV for your CRM or mailing list",
          ]}
          sample={<SampleLeads />}
        />
      </>
    );
  }
  const editable = canEdit(workspace.role);
  const forms = await listFormsForWorkspace(supabase, workspace.id);
  const formId = forms.some((f) => f.id === formParam) ? formParam : undefined;
  const page = Math.max(1, Number(pageParam) || 1);
  const leads = await listLeads(supabase, workspace.id, { page, formId, search: q });

  const exportHref = `/api/leads/export.csv${formId ? `?form=${formId}` : ""}`;
  const hrefFor = (p: number) =>
    `/leads?${formId ? `form=${formId}&` : ""}${q ? `q=${encodeURIComponent(q)}&` : ""}page=${p}`;

  return (
    <>
      <PageHeader
        eyebrow={`${leads.totalCount.toLocaleString()} lead${leads.totalCount === 1 ? "" : "s"} in ${workspace.name}`}
        title="Leads"
        description="Everyone who left their contact details in one of your forms — including people who didn't finish."
        actions={
          leads.totalCount > 0 && <ExportMenu href={exportHref} className="h-11" />
        }
      />

      {forms.length > 0 && (
        <div className="mb-[22px] flex flex-col gap-3 sm:flex-row">
          <SearchBox
            baseHref={formId ? `/leads?form=${formId}` : "/leads"}
            initial={q ?? ""}
            placeholder="Search name, email, phone…"
            label="Search leads"
            className="flex-1 sm:max-w-xs"
          />
          <FormFilter
            forms={forms.map((f) => ({ id: f.id, title: f.title }))}
            value={formId}
          />
        </div>
      )}

      {leads.items.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={
            q
              ? `No leads match “${q}”`
              : formId
                ? "No leads from this form yet"
                : "No leads yet"
          }
          description={
            <>
              Leads come from a <strong>Contact info</strong> step in your form. Put it
              before your last question: the moment someone gets past it, their name,
              email and phone are saved here — even if they never hit submit.
            </>
          }
          actions={
            forms.length > 0 ? (
              <Button asChild>
                <Link href={`/forms/${formId ?? forms[0].id}?leadCapture=1`}>
                  <Contact />
                  Add lead capture to a form
                </Link>
              </Button>
            ) : (
              <Button asChild>
                <Link href="/dashboard">Create a form</Link>
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="border-ink bg-card overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead className="hidden md:table-cell">Company</TableHead>
                  <TableHead className="hidden lg:table-cell">Form</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden xl:table-cell">Source</TableHead>
                  <TableHead className="whitespace-nowrap">Captured</TableHead>
                  {editable && (
                    <TableHead className="w-12">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.items.map((lead) => (
                  <TableRow key={lead.responseId} className="relative">
                    <TableCell className="font-semibold">
                      <Link
                        href={`/forms/${lead.formId}/responses/${lead.responseId}`}
                        className="after:absolute after:inset-0 after:content-['']"
                      >
                        {lead.name || (
                          <span className="text-muted-foreground">No name</span>
                        )}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="relative z-10 flex flex-col gap-0.5 text-sm">
                        {lead.email && (
                          <a
                            href={`mailto:${lead.email}`}
                            className="flex items-center gap-1.5 hover:underline"
                          >
                            <Mail className="text-muted-foreground size-3.5" />
                            {lead.email}
                          </a>
                        )}
                        {lead.phone && (
                          <a
                            href={`tel:${lead.phone}`}
                            className="text-muted-foreground flex items-center gap-1.5 hover:underline"
                          >
                            <Phone className="size-3.5" />
                            {lead.phone}
                          </a>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden md:table-cell">
                      {lead.company || "—"}
                    </TableCell>
                    <TableCell className="hidden max-w-48 lg:table-cell">
                      <span className="line-clamp-1">{lead.formTitle}</span>
                    </TableCell>
                    <TableCell>
                      <ActivityChip
                        activity={responseActivity({
                          status: lead.completed ? "completed" : "partial",
                          lastActiveAt: lead.lastActiveAt,
                        })}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden max-w-32 xl:table-cell">
                      <span className="line-clamp-1">{lead.source}</span>
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap">
                      <LocalTime iso={lead.capturedAt} variant="relative" />
                    </TableCell>
                    {editable && (
                      <TableCell className="relative z-10 px-2 text-right">
                        <DeleteResponseButton
                          formId={lead.formId}
                          responseId={lead.responseId}
                          who={lead.name || lead.email || undefined}
                          noun="lead"
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={leads.page} pageCount={leads.pageCount} hrefFor={hrefFor} />
        </>
      )}
    </>
  );
}

/** Made-up people for the locked preview: never real data. */
const SAMPLE_LEADS = [
  ["Priya Raman", "priya@example.com", "Workshop sign-up", "Completed", "2 min ago"],
  ["Tom Okafor", "tom@example.com", "Product feedback", "Stopped at Q4", "1 hour ago"],
  ["Lena Fischer", "lena@example.com", "Workshop sign-up", "Completed", "Yesterday"],
  ["Arjun Mehta", "+91 98200 00000", "Demo request", "Stopped at Q2", "2 days ago"],
] as const;

function SampleLeads() {
  return (
    <div className="border-border bg-card overflow-hidden rounded-md border text-[13px]">
      {/* On a phone: who (with their contact below) and status; the form
          column joins from sm up, so nothing is cut to "Priya Ra..." (QA FC24-P07). */}
      <div className="text-muted-foreground border-border grid grid-cols-[1fr_auto] gap-3 border-b px-3 py-2 text-[11.5px] font-semibold sm:grid-cols-[1.1fr_1.3fr_1fr_0.9fr]">
        <span>Name</span>
        <span className="hidden sm:block">Contact</span>
        <span className="hidden sm:block">Form</span>
        <span>Status</span>
      </div>
      {SAMPLE_LEADS.map(([name, contact, form, status, when]) => (
        <div
          key={name}
          className="border-border grid grid-cols-[1fr_auto] gap-3 border-b px-3 py-2.5 last:border-b-0 sm:grid-cols-[1.1fr_1.3fr_1fr_0.9fr]"
        >
          <span className="min-w-0 truncate font-semibold">
            {name}
            <span className="text-muted-foreground block truncate text-[11.5px] font-normal">
              <span className="sm:hidden">{contact} · </span>
              {when}
            </span>
          </span>
          <span className="hidden truncate sm:block">{contact}</span>
          <span className="text-muted-foreground hidden truncate sm:block">{form}</span>
          <span
            className={
              status === "Completed"
                ? "text-[var(--chip-live-fg)]"
                : "text-[var(--chip-pending-fg)]"
            }
          >
            {status}
          </span>
        </div>
      ))}
    </div>
  );
}
