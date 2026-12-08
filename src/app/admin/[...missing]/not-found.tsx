import type { Metadata } from "next";
import PortalNotFound from "../(portal)/not-found";

export const metadata: Metadata = { title: "Not found" };

/** The portal's 404, drawn inside the portal's shell (layout.tsx here). */
export default function MissingStaffNotFound() {
  return <PortalNotFound />;
}
