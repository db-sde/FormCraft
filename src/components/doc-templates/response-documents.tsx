"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, RefreshCw } from "lucide-react";
import { formatBytes } from "@/domains/doc-templates/settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { toast } from "@/lib/toast";

export type ResponseDocument = {
  id: string;
  fileName: string;
  format: string;
  status: "queued" | "ready" | "failed" | "over_limit";
  error: string | null;
  sizeBytes: number | null;
  templateId: string | null;
  templateName: string;
  templateVersion: number;
  madeBy: string;
  createdAt: string;
};

const STATUS: Record<ResponseDocument["status"], string> = {
  queued: "Being made",
  ready: "Ready",
  failed: "Failed",
  over_limit: "Over limit",
};

/**
 * A response's documents from the owner's templates (P3 spec 29): each
 * file with its template version, Download, and Make again (the
 * template's newest version; older copies stay). Asks again while one is
 * being made.
 */
export function ResponseDocuments({
  formId,
  responseId,
  documents,
  templates,
  canMake,
}: {
  formId: string;
  responseId: string;
  documents: ResponseDocument[];
  templates: { id: string; name: string; version: number }[];
  canMake: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [making, setMaking] = useState<string | null>(null);
  const waiting = documents.some((d) => d.status === "queued");

  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      router.refresh();
      if (tries >= 20) clearInterval(timer);
    }, 3000);
    return () => clearInterval(timer);
  }, [waiting, router]);

  const make = (templateId: string) =>
    startTransition(async () => {
      setMaking(templateId);
      const res = await fetch("/api/documents/make", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ formId, responseId, templateId }),
      });
      const json = (await res.json().catch(() => null)) as { message?: string } | null;
      setMaking(null);
      if (!res.ok) {
        toast.error(json?.message ?? "It couldn't be made.");
        return;
      }
      router.refresh();
    });

  if (!documents.length && !templates.length) return null;
  return (
    <section
      aria-label="Documents from templates"
      className="bg-card flex flex-col gap-2 rounded-lg border p-3"
      data-testid="response-documents"
    >
      <h2 className="text-sm font-semibold">Documents</h2>
      {documents.length === 0 && (
        <p className="text-muted-foreground text-sm">
          No documents made for this response yet.
        </p>
      )}
      <ul className="flex flex-col divide-y">
        {documents.map((d) => (
          <li
            key={d.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
          >
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{d.fileName}</span>
              <span className="text-muted-foreground text-xs">
                {d.templateName} · version {d.templateVersion} ·{" "}
                {new Date(d.createdAt).toLocaleString("en-GB", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {d.sizeBytes ? ` · ${formatBytes(d.sizeBytes)}` : ""}
              </span>
              {d.error && d.status !== "ready" && (
                <span className="text-destructive text-xs">{d.error}</span>
              )}
              {/* A filled PDF's notes: "Address didn't fit in its box". */}
              {d.error && d.status === "ready" && (
                <span className="text-warning text-xs whitespace-pre-line">
                  {d.error}
                </span>
              )}
            </span>
            <span
              className={`ml-auto rounded px-1.5 py-0.5 text-xs ${d.status === "ready" ? "bg-muted" : d.status === "queued" ? "bg-muted text-muted-foreground" : "bg-destructive/10 text-destructive"}`}
            >
              {STATUS[d.status]}
            </span>
            {d.status === "ready" && (
              <Button size="sm" variant="ghost" asChild>
                <a href={`/api/documents/${d.id}/file`}>
                  <Download aria-hidden /> Download
                </a>
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canMake && templates.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t pt-2">
          {templates.map((t) => {
            const made = documents.some((d) => d.templateId === t.id);
            return (
              <Button
                key={t.id}
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => make(t.id)}
              >
                {making === t.id ? <ButtonSpinner /> : <RefreshCw aria-hidden />}
                {made ? "Make again" : "Make"}: {t.name}
              </Button>
            );
          })}
        </div>
      )}
    </section>
  );
}
