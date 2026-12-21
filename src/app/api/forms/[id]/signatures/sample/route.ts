import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { buildSource } from "@/domains/signatures/engine";
import { SOURCE_KINDS, type SourceKind } from "@/domains/signatures/setup";
import { renderDocumentPdf } from "@/domains/documents/pdf";
import { answerQuestions } from "@/domains/doc-templates/keys";
import { readableRecall } from "@/domains/logic/recall-pattern";

// A template prints in up to 60 seconds.
export const maxDuration = 90;

/**
 * The document the setup page places fields on (P3 spec 28): the fixed
 * PDF, the fillable PDF, a template filled with stand-in values (its
 * {{sign}} tags' places in `x-tag-fields`), or a stand-in response.
 * Editors only, 20 a minute.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const access = await editableFormForDocs(formId);
  if (!access) return new NextResponse("Not found", { status: 404 });
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `sign-sample:${access.user.id}`, 20, 60_000)).allowed) {
    return new NextResponse("Too many requests", { status: 429 });
  }
  const kind = request.nextUrl.searchParams.get("kind") as SourceKind;
  const ref = request.nextUrl.searchParams.get("ref");
  if (!SOURCE_KINDS.includes(kind))
    return new NextResponse("Bad request", { status: 400 });
  try {
    let bytes: Uint8Array;
    let tagFields: unknown[] = [];
    if (kind === "response_pdf") {
      bytes = await renderDocumentPdf({
        kind: "summary",
        heading: "Response summary",
        color: "#e8603c",
        formTitle: access.form.title,
        numberLabel: "0001",
        issuedAt: new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(
          new Date(),
        ),
        // Questions that take an answer, as a real summary lists them:
        // no welcome screen, statements or page breaks (round-two retest).
        rows: answerQuestions(access.schema)
          .slice(0, 40)
          .map((q) => ({
            label: readableRecall(q.label.trim(), access.schema.questions) || "Question",
            value: "Their answer",
          })),
      });
    } else {
      if (
        kind === "upload" &&
        (!ref || !ref.startsWith(`${access.workspace.id}/forms/${formId}/`))
      ) {
        return new NextResponse("Not found", { status: 404 });
      }
      const made = await buildSource(admin, { formId, kind, ref, responseId: null });
      bytes = made.bytes;
      tagFields = made.tagFields;
    }
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "content-type": "application/pdf",
        "cache-control": "private, no-store",
        "x-tag-fields": encodeURIComponent(JSON.stringify(tagFields)),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The document couldn't be made.";
    return NextResponse.json({ ok: false, message }, { status: 422 });
  }
}
