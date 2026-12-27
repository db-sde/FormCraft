import { statusLine, type CompanyData } from "@/domains/enrichment/settings";

/** Two letters for a company without a stored logo: "BL". */
export function companyInitials(name: string | null | undefined): string {
  const words = (name ?? "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .trim()
    .split(/\s+/);
  const letters =
    words.length > 1
      ? `${words[0][0] ?? ""}${words[1][0] ?? ""}`
      : (words[0] ?? "").slice(0, 2);
  return letters.toUpperCase() || "?";
}

/** The responses table's Company cell (P3 spec 59): the name, or why
 * there isn't one, in words. */
export function CompanyCell({
  enrichment,
}: {
  enrichment: {
    status: string;
    reason: string | null;
    domain: string | null;
    data: CompanyData | null;
  } | null;
}) {
  if (!enrichment) return <span className="text-muted-foreground">—</span>;
  if (enrichment.status === "enriched" && enrichment.data?.name)
    return (
      <span className="inline-flex min-w-0 items-center gap-2" data-testid="company-cell">
        <span
          aria-hidden
          className="bg-foreground text-background inline-flex size-6 flex-none items-center justify-center rounded-[6px] text-[10px] font-bold"
        >
          {companyInitials(enrichment.data.name)}
        </span>
        <span className="truncate font-semibold">{enrichment.data.name}</span>
      </span>
    );
  return (
    <span
      className="text-muted-foreground truncate text-[12.5px]"
      data-testid="company-cell"
    >
      {statusLine(enrichment)}
    </span>
  );
}
