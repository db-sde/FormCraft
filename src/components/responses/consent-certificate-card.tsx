"use client";

import { NoticeText } from "@/components/runtime/range-consent-inputs";
import { useState } from "react";
import { Check, Copy, Download, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A response's consent certificate (P2 spec 5, screen lead-02): what the
 * respondent saw and ticked, when, where and from which browser, with
 * the JSON and PDF and a link anyone can use to check the file.
 */
export function ConsentCertificateCard({
  id,
  rows,
  contentHash,
  downloadBase,
  verifyUrl,
}: {
  id: string;
  rows: { label: string; value: string }[];
  contentHash: string;
  /** The download route, without ?format. */
  downloadBase: string;
  verifyUrl: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <section
      data-testid="consent-certificate"
      className="bg-card border-border flex flex-col gap-4 rounded-xl border p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-[#e7f4ec] text-[#1f7a4d]">
            <ShieldCheck aria-hidden className="size-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold">Consent certificate</h2>
            <p
              className="text-muted-foreground font-mono text-xs"
              data-testid="certificate-id"
            >
              {id}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={`${downloadBase}?format=json`} download>
              <Download className="size-3.5" />
              JSON
            </a>
          </Button>
          <Button asChild size="sm">
            <a href={`${downloadBase}?format=pdf`} download>
              <Download className="size-3.5" />
              PDF
            </a>
          </Button>
        </div>
      </header>
      <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-[10rem_1fr]">
        {rows.map((row, i) => (
          <div key={i} className="contents">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd
              className={
                row.label.startsWith("Consent")
                  ? "border-foreground/80 bg-hover-wash rounded-r-md border-l-2 px-3 py-2 whitespace-pre-line"
                  : "font-medium break-words"
              }
            >
              {/* Formatted as the live form shows it, not "##" and "**"
                  (retest HF-58). */}
              {row.label.startsWith("Consent") ? (
                <NoticeText text={row.value} />
              ) : (
                row.value
              )}
            </dd>
          </div>
        ))}
        <dt className="text-muted-foreground">Certificate hash</dt>
        <dd className="font-mono text-xs break-all">sha256: {contentHash}</dd>
      </dl>
      <div className="border-border flex flex-col gap-2 border-t pt-4">
        <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          Share proof
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <code className="bg-hover-wash rounded-md px-2.5 py-1.5 text-xs break-all">
            {verifyUrl}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void navigator.clipboard?.writeText(verifyUrl).then(() => setCopied(true));
            }}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          Send this link with the JSON file: anyone can check the file is unchanged. The
          check page shows nothing else about the response. Certificates are sealed when
          the response is sent, can&apos;t be edited and are kept as long as the response.
        </p>
      </div>
    </section>
  );
}
