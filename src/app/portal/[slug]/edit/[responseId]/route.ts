import { NextResponse, type NextRequest } from "next/server";
import { issuePortalEditLink } from "@/domains/responses/edits";
import { ownResponseId } from "@/domains/portal/submissions";
import { currentSession, portalOf, sameOrigin } from "@/domains/portal/request";
import { requestOrigin } from "@/lib/http/origin";

type Params = { params: Promise<{ slug: string; responseId: string }> };

/**
 * Edit, or "Change your answers" (P3 spec 31): a fresh 15-minute edit
 * link for the session's own response, then the normal edit page. A
 * response that isn't theirs is 404.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const { slug, responseId } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404 });
  if (!(await sameOrigin()))
    return new NextResponse("Open the portal and try again.", { status: 403 });
  const found = await portalOf(slug);
  if (!found) return notFound();
  const session = await currentSession(found.admin, found.portal);
  if (!session) {
    return NextResponse.redirect(
      new URL(found.portal.basePath, requestOrigin(request)),
      303,
    );
  }
  if (!(await ownResponseId(found.admin, found.portal, session, responseId)))
    return notFound();
  const token = await issuePortalEditLink(found.admin, responseId);
  if (!token) {
    const back = new URL(
      `${found.portal.basePath}?open=${responseId}`,
      requestOrigin(request),
    );
    return NextResponse.redirect(back, 303);
  }
  return NextResponse.redirect(new URL(`/e/${token}`, requestOrigin(request)), 303);
}
