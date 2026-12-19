/**
 * What an empty customer list says (bug list CUS-2, CUS-3): it names the
 * view and only the filters that are set, and how to widen the search.
 */
export function customersEmpty(f: {
  q?: string;
  /** The saved view: its id and how its tab reads. */
  view: string;
  viewLabel: string;
  plan?: boolean;
  since?: boolean;
}): string {
  const inView = f.view === "all" ? "" : ` in “${f.viewLabel}”`;
  const filters = [f.plan ? "Any plan" : "", f.since ? "Any time" : ""].filter(Boolean);
  const widen = [...(f.view === "all" ? [] : ["the All view"]), ...filters];
  const tryText = widen.length ? ` Try ${widen.join(" or ")}.` : "";
  if (f.q)
    return `No workspace${inView} matches “${f.q}”.${
      tryText || " Try an email, a workspace name or its id."
    }`;
  if (filters.length) return `No workspace${inView} fits these filters.${tryText}`;
  if (f.view === "all") return "No customers yet.";
  return `No workspace is in “${f.viewLabel}” right now.`;
}
