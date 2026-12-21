import { getViewer } from "@/lib/time/viewer-server";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { hasPermission } from "@/domains/workspaces/permissions";
import { responseInForm } from "@/domains/responses/records";
import { renderDocumentPdf } from "@/domains/documents/pdf";
import { publishedVersionNumber } from "@/domains/forms/versions/history";
import {
  certificateJson,
  certificateRows,
  type CertificateBody,
} from "@/domains/leads/certificates";

// Rendering a PDF: bounded explicitly (seconds).
export const maxDuration = 60;

/**
 * A response's consent certificate (P2 spec 5), for members who may see
 * responses: `?format=json` (the canonical file the verify page checks)
 * or `?format=pdf` (the same, to read and print). Confidential forms'
 * certificates follow their responses: the database only shows them to
 * those allowed.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; responseId: string }> },
) {
  const { id: formId, responseId } = await params;
  const format = request.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "json";
  const { supabase, workspace } = await getCurrentWorkspace();
  if (
    !(await hasPermission(supabase, workspace.id, "view_responses")) ||
    !(await responseInForm(supabase, workspace.id, formId, responseId))
  ) {
    return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  }
  const { data: row } = await supabase
    .from("consent_certificates")
    .select("id, body, content_hash, signature")
    .eq("response_id", responseId)
    .maybeSingle();
  if (!row) return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });

  const headers = { "cache-control": "private, no-store" };
  if (format === "json") {
    return new Response(certificateJson(row), {
      headers: {
        ...headers,
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="consent-certificate-${row.id}.json"`,
      },
    });
  }

  const { data: form } = await supabase
    .from("forms")
    .select("title")
    .eq("id", formId)
    .maybeSingle();
  const body = row.body as unknown as CertificateBody;
  const origin = request.nextUrl.origin;
  // Numbered as Version history numbers it (retest HF-44).
  const shownVersion = async () => {
    const { data: response } = await supabase
      .from("responses")
      .select("form_version_id")
      .eq("id", responseId)
      .maybeSingle();
    return response
      ? publishedVersionNumber(supabase, formId, response.form_version_id)
      : null;
  };
  const pdf = await renderDocumentPdf({
    kind: "summary",
    heading: "Consent certificate",
    intro:
      "What the respondent saw and agreed to, sealed when they sent the form. It can't be changed.",
    footer: `Certificate hash (SHA-256): ${row.content_hash}. Check the JSON file of this certificate at ${origin}/consent/verify?id=${row.id}.`,
    color: "#0f172a",
    formTitle: form?.title ?? "Form",
    numberLabel: row.id,
    issuedAt: body.createdAt,
    rows: certificateRows(body, {
      formTitle: form?.title ?? "Form",
      version: await shownVersion(),
      plainText: true,
      ...(await getViewer()),
    }),
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      ...headers,
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="consent-certificate-${row.id}.pdf"`,
    },
  });
}
