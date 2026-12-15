import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { CUSTOM_DOMAIN_HEADER } from "@/lib/http/custom-domain";
import {
  blockNotFound,
  openedAsPage,
  publishedBlock,
} from "@/domains/custom-code/block-route";

/** A published HTML block's sandboxed page (P2 spec 7). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ versionId: string; blockId: string }> },
) {
  if (openedAsPage(request)) return blockNotFound();
  const { versionId, blockId } = await params;
  const domainId = (await headers()).get(CUSTOM_DOMAIN_HEADER);
  return publishedBlock(createAdminClient(), versionId, blockId, domainId);
}
