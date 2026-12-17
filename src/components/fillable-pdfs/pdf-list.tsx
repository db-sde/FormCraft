"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileInput, Upload } from "lucide-react";
import { MAX_PDF_BYTES } from "@/domains/fillable-pdfs/fields";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { toast } from "@/lib/toast";

export type PdfSummary = {
  id: string;
  name: string;
  sourceName: string;
  pages: number;
  fields: number;
  linked: number;
  trigger: "every" | "matching" | "manual";
  version: number;
};

const TRIGGER: Record<PdfSummary["trigger"], string> = {
  every: "Every new response",
  matching: "Responses that match",
  manual: "Only by hand",
};

/**
 * A form's fillable PDFs (P3 spec 30) on its Integrations page: each
 * one and its links, and uploading a new one. Pro and up.
 */
export function FillablePdfList({
  formId,
  pdfs,
  allowed,
  limit,
}: {
  formId: string;
  pdfs: PdfSummary[];
  allowed: boolean;
  /** PDFs a form may have on this plan; null for no limit. */
  limit: number | null;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, startUploading] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const full = limit !== null && pdfs.length >= limit;
  const base = `/forms/${formId}/integrations/pdfs`;

  const upload = (file: File) =>
    startUploading(async () => {
      setError(null);
      if (file.size > MAX_PDF_BYTES) {
        setError("This PDF is larger than 20 MB. Upload a smaller file.");
        return;
      }
      const data = new FormData();
      data.set("file", file);
      const res = await fetch(`/api/forms/${formId}/pdf-templates`, {
        method: "POST",
        body: data,
      });
      const body = (await res.json().catch(() => ({}))) as {
        id?: string;
        fields?: number;
        noFields?: boolean;
        message?: string;
      };
      if (!res.ok || !body.id) {
        setError(body.message ?? "The PDF couldn't be uploaded. Try again.");
        return;
      }
      toast.success(
        body.noFields
          ? "No fields found. Draw boxes where the answers should go."
          : `Found ${body.fields} ${body.fields === 1 ? "field" : "fields"}.`,
      );
      router.push(`${base}/${body.id}`);
    });

  return (
    <div className="flex flex-col gap-3 border-t pt-4" data-testid="fillable-pdfs">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Fill in your own PDF</h3>
        <PlanBadge plan="Pro" locked={!allowed} />
      </div>
      <p className="text-muted-foreground text-sm">
        Upload a PDF form, such as a government or bank form, link its fields to your
        questions, and every response fills in its own copy.
      </p>
      {pdfs.length > 0 && (
        <ul className="flex flex-col divide-y rounded-md border">
          {pdfs.map((p) => (
            <li key={p.id}>
              <Link
                href={`${base}/${p.id}`}
                className="hover:bg-muted/50 flex items-center gap-3 px-3 py-2"
              >
                <FileInput className="text-muted-foreground size-4" aria-hidden />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{p.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {p.pages} {p.pages === 1 ? "page" : "pages"} · {TRIGGER[p.trigger]} ·
                    version {p.version}
                  </span>
                </span>
                <span
                  className={
                    p.linked < p.fields
                      ? "text-warning ml-auto text-xs"
                      : "text-muted-foreground ml-auto text-xs"
                  }
                >
                  {p.linked} of {p.fields} fields linked
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {full ? (
          <span className="text-muted-foreground text-xs">
            A form can have {limit} fillable PDFs on this plan.
          </span>
        ) : (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              aria-label="PDF to fill"
              data-testid="pdf-upload-input"
              disabled={!allowed || uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) upload(file);
                e.target.value = "";
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!allowed || uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? <ButtonSpinner /> : <Upload aria-hidden />} Upload a PDF
            </Button>
            <span className="text-muted-foreground text-xs">
              Up to 20 MB and 50 pages.
            </span>
          </>
        )}
      </div>
    </div>
  );
}
