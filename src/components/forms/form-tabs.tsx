import Link from "next/link";
import { cn } from "cn";

export type FormTab = "build" | "share" | "responses" | "integrations" | "settings";

/** The form's sections as pills, the current one in ink (Haikuform). Share
 * isn't a tab — it's the header's Share popover, which links to the
 * full Share page. */
const TABS: { id: FormTab; label: string; href: (formId: string) => string }[] = [
  { id: "build", label: "Build", href: (id) => `/forms/${id}` },
  { id: "responses", label: "Responses", href: (id) => `/forms/${id}/responses` },
  {
    id: "integrations",
    label: "Integrations",
    href: (id) => `/forms/${id}/integrations`,
  },
  { id: "settings", label: "Settings", href: (id) => `/forms/${id}/settings` },
];

export function FormTabs({
  formId,
  active,
  className,
  viewOnly = false,
  hideResponses = false,
}: {
  formId: string;
  active: FormTab;
  className?: string;
  /** Viewers see only what they can use. */
  viewOnly?: boolean;
  /** No Responses tab for a member who can't see them (HF-25). */
  hideResponses?: boolean;
}) {
  return (
    <nav
      aria-label="Form sections"
      className={cn(
        "bg-silk flex gap-0.5 rounded-full p-1 text-sm font-medium dark:bg-white/10",
        className,
      )}
    >
      {TABS.filter((tab) => !viewOnly || tab.id === "responses")
        .filter((tab) => !(hideResponses && tab.id === "responses"))
        .map((tab) => {
          const isActive = tab.id === active;
          return (
            <Link
              key={tab.id}
              href={tab.href(formId)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "fc-focus shrink-0 rounded-full px-3.5 py-1.5 whitespace-nowrap max-xl:px-2.5",
                // On a phone the form's tab bar has these (phone fixes P1-3).
                (tab.id === "build" || tab.id === "responses") && "max-md:hidden",
                "max-md:flex max-md:h-11 max-md:items-center max-md:px-4",
                isActive
                  ? "bg-sumi font-bold text-white dark:text-[#17181c]"
                  : "text-ink-2 hover:bg-card hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
    </nav>
  );
}
