import { NextResponse, type NextRequest } from "next/server";
import { apiError, withApiKey, methodNotAllowed } from "../shared";
import { agencyClients, agencyOf } from "@/domains/agencies";

/**
 * An agency's workspaces with this month's usage (P1 spec 1), for a key
 * with `agency:read` made in the agency's own workspace. Each client's
 * own keys still read only that client's forms.
 */
export async function GET(request: NextRequest) {
  return withApiKey(request, "agency:read", async (caller, admin) => {
    const found = await agencyOf(admin, caller.workspaceId);
    if (!found || found.kind !== "agency_home" || found.agency.status !== "active")
      return apiError(
        "forbidden",
        "This key's workspace isn't an agency's own workspace on the Agency plan.",
        403,
      );
    const rows = await agencyClients(admin, found.agency.id);
    return NextResponse.json({
      agency: { id: found.agency.id, name: found.agency.name },
      data: rows.map((r) => ({
        id: r.workspaceId,
        name: r.name,
        kind: r.kind === "agency_home" ? "agency" : "client",
        archived: r.archivedAt !== null,
        handover_pending: r.handoverPending,
        custom_domain: r.customDomain,
        last_activity: r.lastActivity,
        usage: {
          forms: r.forms,
          responses: r.responses,
          emails: r.emails,
          ai_credits: r.aiCredits,
          address_suggestions: r.addressLookups,
          storage_bytes: r.storageBytes,
        },
      })),
    });
  });
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["GET"]);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
