import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { loadFormForPage } from "../../../load-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/domains/workspaces/permissions";
import { canEdit } from "@/domains/workspaces";
import { requestPage } from "@/domains/signatures/manage";
import { RequestView } from "@/components/signatures/request-view";

/** One signing request with its audit trail (P3 spec 28, screen sign-02). */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Signing` };
}

export default async function SigningRequestPage({
  params,
}: {
  params: Promise<{ id: string; requestId: string }>;
}) {
  const { id: formId, requestId } = await params;
  const { supabase, workspace } = await loadFormForPage(formId);
  if (!(await hasPermission(supabase, workspace.id, "view_responses"))) notFound();
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) notFound();
  // The member's own client first: the request must be their workspace's.
  const { data: own } = await supabase
    .from("signature_requests")
    .select("id")
    .eq("id", requestId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!own) notFound();
  const page = await requestPage(createAdminClient(), formId, requestId);
  if (!page) notFound();
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-4 py-6">
      <Link
        href={
          page.responseId
            ? `/forms/${formId}/responses/${page.responseId}`
            : `/forms/${formId}/responses`
        }
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
      >
        <ChevronLeft className="size-4" />{" "}
        {page.responseId ? "Back to the response" : "Responses"}
      </Link>
      <RequestView formId={formId} page={page} canAct={canEdit(workspace.role)} />
    </div>
  );
}
