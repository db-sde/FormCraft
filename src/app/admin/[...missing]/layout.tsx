import PortalLayout from "../(portal)/layout";

/**
 * The portal's own shell (sign-in check, menu) around the staff 404, as
 * inside the (portal) group (QA AR1-27), but without its loading.tsx:
 * under that the page streamed and the 404 went out as a 200 (AD24-06).
 */
export default function MissingStaffLayout({ children }: { children: React.ReactNode }) {
  return <PortalLayout>{children}</PortalLayout>;
}
