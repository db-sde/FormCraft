import { canAdmin, type WorkspaceRole } from "./team";

type Ws = {
  kind?: string | null;
  agencyId?: string | null;
  viaAgency?: boolean;
  role: WorkspaceRole;
};

/**
 * Whether Clients and White-label show locked with the Agency badge (bug
 * list HF-11): for owners and admins of a workspace outside any agency,
 * unless they're also an agency's client, who should never be shown
 * Haikuform's Agency plan by their agency's product.
 */
export function agencyUpsellFor(current: Ws, all: Ws[]): boolean {
  if (current.agencyId || !canAdmin(current.role)) return false;
  return !all.some((w) => w.kind === "client" && !w.viaAgency);
}
