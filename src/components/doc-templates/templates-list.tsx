import Link from "next/link";
import { FileCode2, FileText, Plus, Upload } from "lucide-react";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button } from "@/components/ui/button";

export type TemplateSummary = {
  id: string;
  name: string;
  kind: "html" | "docx";
  trigger: "every" | "matching" | "manual";
  version: number;
  missing: number;
};

const TRIGGER: Record<TemplateSummary["trigger"], string> = {
  every: "Every new response",
  matching: "Responses that match",
  manual: "Only by hand",
};

/**
 * A form's own document templates (P3 spec 29) on its Integrations page:
 * each one, and the ways to add one. Lower plans see it with a Pro badge.
 */
export function TemplatesList({
  formId,
  templates,
  allowed,
  limit,
}: {
  formId: string;
  templates: TemplateSummary[];
  allowed: boolean;
  /** Templates a form may have on this plan; null for no limit. */
  limit: number | null;
}) {
  const full = limit !== null && templates.length >= limit;
  const base = `/forms/${formId}/integrations/documents`;
  return (
    <div className="flex flex-col gap-3 border-t pt-4" data-testid="doc-templates">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">From your own templates</h3>
        <PlanBadge plan="Pro" locked={!allowed} />
      </div>
      <p className="text-muted-foreground text-sm">
        Write an offer letter, invoice or certificate with tags like{" "}
        <code>{"{{answer.full_name}}"}</code>, or upload a Word file, and every response
        gets its own PDF.
      </p>
      {templates.length > 0 && (
        <ul className="flex flex-col divide-y rounded-md border">
          {templates.map((t) => (
            <li key={t.id}>
              <Link
                href={`${base}/${t.id}`}
                className="hover:bg-muted/50 flex items-center gap-3 px-3 py-2"
              >
                {t.kind === "html" ? (
                  <FileCode2 className="text-muted-foreground size-4" aria-hidden />
                ) : (
                  <FileText className="text-muted-foreground size-4" aria-hidden />
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{t.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {t.kind === "html" ? "HTML" : "Word"} · {TRIGGER[t.trigger]} · version{" "}
                    {t.version}
                  </span>
                </span>
                {t.missing > 0 && (
                  <span className="text-warning ml-auto text-xs">
                    {t.missing === 1 ? "A tag is" : `${t.missing} tags are`} no longer on
                    the form
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {full ? (
          <span className="text-muted-foreground text-xs">
            A form can have {limit} templates on this plan.
          </span>
        ) : (
          <>
            <Button size="sm" variant="outline" asChild>
              <Link href={`${base}/new`}>
                <Plus aria-hidden /> New template
              </Link>
            </Button>
            <Button size="sm" variant="ghost" asChild>
              <Link href={`${base}/new?kind=docx`}>
                <Upload aria-hidden /> Use a Word file
              </Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
