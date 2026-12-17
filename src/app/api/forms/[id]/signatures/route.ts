import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { saveSetup } from "@/domains/signatures/manage";

/**
 * Saves the form's signing setup (P3 spec 28). Editors only; Pro and up,
 * with the plan's signer limit. Switched on, the setup must be complete.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const access = await editableFormForDocs(formId);
  if (!access) {
    return NextResponse.json(
      { ok: false, message: "Only editors can change signing." },
      { status: 403 },
    );
  }
  if (!access.entitlements.signatures) {
    return NextResponse.json(
      { ok: false, message: "E-signature workflows are on Pro and up." },
      { status: 403 },
    );
  }
  const body = (await request.json().catch(() => null)) as { setup?: unknown } | null;
  const admin = createAdminClient();
  const result = await saveSetup(
    admin,
    { formId, entitlements: access.entitlements, schema: access.schema },
    body?.setup,
  );
  if (!result.ok) return NextResponse.json(result, { status: 400 });
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "signing_setup.saved",
    target: { type: "form", id: formId },
    metadata: {
      enabled: result.setup.enabled,
      source: result.setup.source.kind,
      signers: result.setup.signers.length,
    },
  });
  return NextResponse.json({ ok: true });
}
