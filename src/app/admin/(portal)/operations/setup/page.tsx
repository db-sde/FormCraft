import type { Metadata } from "next";
import { requireStaff } from "@/lib/admin/staff";
import { getBackupStatus } from "@/domains/observability/backups";
import { Card, PageHead, Pill, SectionTitle } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Operations setup" };

/** The one-time setup notes that used to sit on Operations (admin
 * handoff §5.6: "setup guide on its own page"). */
export default async function OperationsSetupPage() {
  await requireStaff("ops.read");
  const backups = await getBackupStatus();
  return (
    <>
      <PageHead
        crumbs={[
          { label: "Platform" },
          { href: "/admin/operations", label: "Operations" },
          { label: "Setup guide" },
        ]}
        title="Setup guide"
        subtitle="One-time steps an owner does on the hosting and database."
      />
      <Card
        as="section"
        aria-labelledby="backup-status"
        className="flex flex-col gap-3 p-5 text-sm leading-relaxed"
      >
        <div className="flex flex-wrap items-center gap-3">
          <SectionTitle id="backup-status" className="text-base">
            Backup status on Operations
          </SectionTitle>
          <Pill tone={backups.configured ? (backups.ok ? "good" : "warn") : "neutral"}>
            {backups.configured
              ? backups.ok
                ? "Connected"
                : "Connected, not answering"
              : "Not connected"}
          </Pill>
        </div>
        <p className="max-w-[70ch]">
          Operations reads the latest backup from Supabase. An owner sets two values on
          the hosting (Vercel) for this deployment:
        </p>
        <ul className="ml-5 list-disc">
          <li>
            <code>SUPABASE_PROJECT_REF</code>: the project&apos;s id.
          </li>
          <li>
            <code>SUPABASE_MANAGEMENT_TOKEN</code>: a Supabase access token, used only to
            read backup status.
          </li>
        </ul>
        <p className="max-w-[70ch]">
          Until then, check backups in the Supabase dashboard (Database → Backups).
        </p>
      </Card>
      <Card
        as="section"
        aria-labelledby="drills-how"
        className="flex flex-col gap-3 p-5 text-sm leading-relaxed"
      >
        <SectionTitle id="drills-how" className="text-base">
          Restore drills
        </SectionTitle>
        <p className="max-w-[70ch]">
          Every 90 days, restore a recent backup into a separate project, check that
          forms, responses and files are there, and record it on Operations with Record a
          drill. Never restore over the live database.
        </p>
      </Card>
      <Card
        as="section"
        aria-labelledby="sentry-how"
        className="flex flex-col gap-3 p-5 text-sm leading-relaxed"
      >
        <SectionTitle id="sentry-how" className="text-base">
          Error reporting
        </SectionTitle>
        <p className="max-w-[70ch]">
          Errors go to Sentry when <code>NEXT_PUBLIC_SENTRY_DSN</code> is set on the
          hosting. Use Send a test error on Operations to check it end to end.
        </p>
      </Card>
    </>
  );
}
