import type { Metadata } from "next";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { listContacts, listSummaries } from "@/domains/surveys/contacts";
import { ContactsManager } from "@/components/surveys/contacts-manager";

export const metadata: Metadata = { title: "Contacts" };

/**
 * The workspace's contacts and lists (P3 spec 40): people to email a
 * survey to, from a CSV, past responses or a Google Sheet. A contact
 * belongs to the workspace and can be on many lists.
 */
export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ list?: string; q?: string; page?: string }>;
}) {
  const { supabase, workspace } = await getCurrentWorkspace();
  const query = await searchParams;
  const [{ entitlements }, lists] = await Promise.all([
    getWorkspacePlan(supabase, workspace.id),
    listSummaries(supabase, workspace.id),
  ]);
  const listId = lists.some((l) => l.id === query.list) ? query.list! : null;
  const page = Math.max(1, Number(query.page) || 1);
  const { contacts, total } = await listContacts(supabase, workspace.id, {
    listId,
    q: query.q?.slice(0, 100),
    page,
  });
  return (
    <div className="flex flex-col gap-[22px]">
      <div>
        <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.015em] sm:text-[56px] sm:tracking-[-0.015em]">
          Contacts
        </h1>
        <p className="text-muted-foreground mt-2.5 max-w-2xl text-[15px]">
          People you can email a survey to from a form&apos;s Share page. Each gets their
          own link, and you see who answered.
        </p>
      </div>
      <ContactsManager
        lists={lists}
        listId={listId}
        contacts={contacts}
        total={total}
        page={page}
        q={query.q ?? ""}
        canEdit={canEdit(workspace.role)}
        locked={entitlements.survey_sends ? null : notOnPlanMessage("survey_sends")}
        limits={{
          perList: entitlements.contacts_per_list ?? null,
          lists: entitlements.contact_lists ?? null,
        }}
      />
    </div>
  );
}
