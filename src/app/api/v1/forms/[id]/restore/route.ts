import { methodNotAllowed } from "../../../shared";
import type { NextRequest } from "next/server";
import { archiveViaApi } from "../../archive-shared";

/** Restores an archived form, unpublished, with its slug and responses. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return archiveViaApi(request, (await params).id, false);
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["POST"]);
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
