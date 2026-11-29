import { notFound } from "next/navigation";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";

const FORM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A form that isn't there (or isn't this workspace's) is a real 404 for
 * every form page. Checked here, above the pages' loading screens: once a
 * page has started streaming, its own "not found" goes out as HTTP 200
 * (QA FC17-20).
 */
export default async function FormLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!FORM_ID.test(id)) notFound();
  const { supabase, workspace } = await getCurrentWorkspace();
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) notFound();
  return children;
}
