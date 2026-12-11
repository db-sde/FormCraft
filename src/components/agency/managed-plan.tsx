import { Building2, Mail } from "lucide-react";

/** Settings → Plan in a client workspace (P1 spec 1): who manages it,
 * and how to reach them. No prices, meters or invoices. */
export function ManagedPlan({
  agencyName,
  supportEmail,
  agencyTeam,
}: {
  agencyName: string;
  supportEmail: string | null;
  /** The viewer is on the agency's own team. */
  agencyTeam: boolean;
}) {
  return (
    <section className="border-border bg-card flex max-w-[620px] flex-col gap-3 rounded-lg border p-5">
      <span className="bg-secondary text-secondary-foreground grid size-10 place-items-center rounded-[10px]">
        <Building2 className="size-5" />
      </span>
      <h2 className="font-heading text-[24px] leading-tight font-bold">
        Managed by {agencyName}
      </h2>
      <p className="text-[15px] leading-normal">
        {agencyName} looks after this workspace&apos;s plan and billing. For more
        responses, storage or features, or to take the workspace over yourself, get in
        touch with them.
      </p>
      {supportEmail && (
        <a
          href={`mailto:${supportEmail}`}
          className="fc-focus text-primary flex min-h-11 items-center gap-2 self-start text-[15px] font-bold"
        >
          <Mail className="size-4" /> {supportEmail}
        </a>
      )}
      {agencyTeam && (
        <p className="text-muted-foreground text-[13.5px]">
          You&apos;re on {agencyName}&apos;s team: limits, slots and billing are on the
          agency&apos;s own workspace, under Clients and Settings → Plan.
        </p>
      )}
    </section>
  );
}
