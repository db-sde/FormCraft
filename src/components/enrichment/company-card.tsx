"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  ExternalLink,
  Factory,
  Info,
  MapPin,
  RefreshCw,
  Users,
} from "lucide-react";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { lookUpAgainAction } from "@/app/(form)/forms/[id]/(sections)/responses/enrichment-actions";
import {
  bareWebsite,
  failText,
  skipText,
  sourceLine,
  type CompanyData,
} from "@/domains/enrichment/settings";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import { companyInitials } from "./company-cell";

/**
 * A response's Company card (P3 spec 59, screens enrich-02 and
 * enrich-m1): logo, name, size, industry, location, LinkedIn and
 * website, where it came from and when, and "Look up again". On a phone
 * the details are chips with an "Open LinkedIn page" button.
 */
export function CompanyCard({
  formId,
  responseId,
  enrichment,
  logoUrl,
  canLookUp,
}: {
  formId: string;
  responseId: string;
  enrichment: {
    status: string;
    reason: string | null;
    domain: string | null;
    source: string | null;
    finishedAt: string | null;
    data: CompanyData | null;
  };
  logoUrl: string | null;
  canLookUp: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const d = enrichment.status === "enriched" ? enrichment.data : null;
  const website = bareWebsite(d?.website ?? null) ?? enrichment.domain;
  const linkedin = d?.linkedin ?? null;

  const again = () =>
    start(async () => {
      const result = await lookUpAgainAction(formId, responseId);
      if (!result.ok) toast.error(result.message);
      else if (result.status === "pending")
        toast("Still looking it up. It'll show here when it's done.");
      router.refresh();
    });

  const button = canLookUp ? (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={again}
      disabled={pending}
      className="max-md:border-border max-md:h-11 max-md:w-full max-md:border"
    >
      {pending ? <ButtonSpinner /> : <RefreshCw aria-hidden className="size-3.5" />}
      Look up again
    </Button>
  ) : null;

  const note =
    enrichment.status === "enriched"
      ? sourceLine(enrichment.source, null)
      : enrichment.status === "pending"
        ? "Looking up the company…"
        : enrichment.status === "not_found"
          ? `Nothing found for ${enrichment.domain ?? "this domain"}.`
          : enrichment.status === "skipped"
            ? skipText(enrichment.reason, enrichment.domain)
            : failText(enrichment.reason);

  return (
    <section
      data-testid="company-card"
      className="border-ink bg-card flex flex-col gap-3.5 rounded-lg border px-[18px] py-4"
    >
      <header className="flex items-center gap-2">
        <h2 className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
          Company
        </h2>
        <span className="grow" />
        <span className="max-md:hidden">{button}</span>
      </header>

      {d ? (
        <>
          <div className="flex items-center gap-3">
            {logoUrl ? (
              // A logo kept in our own storage, never the company's server.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt=""
                className="border-border size-12 flex-none rounded-xl border bg-white object-contain"
              />
            ) : (
              <span
                aria-hidden
                className="bg-foreground text-background inline-flex size-12 flex-none items-center justify-center rounded-xl text-[17px] font-bold"
              >
                {companyInitials(d.name)}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[17px] font-bold" data-testid="company-name">
                {d.name ?? website}
              </p>
              {website && <p className="text-muted-foreground text-xs">{website}</p>}
            </div>
          </div>

          {/* Desktop: label and value. */}
          <dl className="grid grid-cols-[90px_1fr] gap-x-2.5 gap-y-1.5 text-[13px] max-md:hidden">
            {d.size && (
              <>
                <dt className="text-muted-foreground">Size</dt>
                <dd className="font-semibold" data-testid="company-size">
                  {d.size} people
                </dd>
              </>
            )}
            {d.industry && (
              <>
                <dt className="text-muted-foreground">Industry</dt>
                <dd className="font-semibold">{d.industry}</dd>
              </>
            )}
            {d.location && (
              <>
                <dt className="text-muted-foreground">Location</dt>
                <dd className="font-semibold">{d.location}</dd>
              </>
            )}
            {linkedin && (
              <>
                <dt className="text-muted-foreground">LinkedIn</dt>
                <dd className="min-w-0 truncate">
                  <a
                    href={linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    {linkedin.replace(/^https:\/\/www\./, "")}
                  </a>
                </dd>
              </>
            )}
            {d.website && (
              <>
                <dt className="text-muted-foreground">Website</dt>
                <dd className="min-w-0 truncate">
                  <a
                    href={`https://${bareWebsite(d.website)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    {bareWebsite(d.website)}
                  </a>
                </dd>
              </>
            )}
          </dl>

          {/* Phone: chips and a big LinkedIn button. */}
          <div className="flex flex-wrap gap-1.5 md:hidden">
            {d.size && (
              <span className="border-border inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold">
                <Users aria-hidden className="size-3.5" />
                {d.size} people
              </span>
            )}
            {d.industry && (
              <span className="border-border inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold">
                <Factory aria-hidden className="size-3.5" />
                {d.industry}
              </span>
            )}
            {d.location && (
              <span className="border-border inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold">
                <MapPin aria-hidden className="size-3.5" />
                {d.location}
              </span>
            )}
          </div>
          {linkedin && (
            <Button asChild variant="outline" className="h-11 w-full md:hidden">
              <a href={linkedin} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden className="size-4" />
                Open LinkedIn page
              </a>
            </Button>
          )}
        </>
      ) : (
        <div className="flex items-center gap-3">
          <span className="bg-accent text-muted-foreground inline-flex size-12 flex-none items-center justify-center rounded-xl">
            <Building2 aria-hidden className="size-5" />
          </span>
          <p className="text-sm font-semibold" data-testid="company-status">
            {note}
          </p>
        </div>
      )}

      {d && (
        <p className="text-muted-foreground text-xs" data-testid="company-source">
          {note}
          {enrichment.finishedAt && (
            <>
              {" · "}
              <LocalTime iso={enrichment.finishedAt} />
            </>
          )}
          .{d.fromWebsite?.includes("logo") ? " Logo from the company's website." : ""}
        </p>
      )}
      <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
        <Info aria-hidden className="mt-px size-3.5 flex-none" />
        <span>
          Respondents never see these details.
          {enrichment.domain && enrichment.status !== "skipped"
            ? ` Only the domain ${enrichment.domain} was looked up.`
            : ""}
        </span>
      </p>
      {button && <div className="md:hidden">{button}</div>}
    </section>
  );
}
