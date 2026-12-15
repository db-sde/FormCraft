import { createAdminClient } from "@/lib/supabase/admin";
import {
  blockNotFound,
  draftBlock,
  openedAsPage,
} from "@/domains/custom-code/block-route";

/** A draft HTML block for the builder's preview (P2 spec 7): only with
 * the signed query the builder was given. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ formId: string; blockId: string }> },
) {
  if (openedAsPage(request)) return blockNotFound();
  const { formId, blockId } = await params;
  return draftBlock(
    createAdminClient(),
    formId,
    blockId,
    new URL(request.url).searchParams,
  );
}
