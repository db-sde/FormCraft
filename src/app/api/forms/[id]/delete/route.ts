import { NextResponse, type NextRequest } from "next/server";
import { deleteFormAction } from "@/app/(dashboard)/actions";
import { sameOriginRequest } from "../same-origin";

/**
 * Deletes a form, like the dashboard's Delete form, as a plain request
 * so a delete still waiting out its Undo can be sent with `keepalive`
 * when the page is reloaded or closed (QA FC24-01): a server action's
 * request is dropped as the page unloads. The action does the session,
 * workspace and permission checks.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ message: "Not allowed." }, { status: 403 });
  }
  const { id } = await params;
  const result = await deleteFormAction(id);
  return result.ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ message: result.message }, { status: 400 });
}
