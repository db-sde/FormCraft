import type { Metadata } from "next";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { inmailQuestion } from "@/domains/surveys/inmail";
import { submitEncryption } from "@/domains/encryption/state";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { loadFormForPage } from "../../../../load-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublishedSchema } from "@/domains/forms/queries";
import { prefillable } from "@/domains/sources/prefill";
import { CONTACT_FIELD_LABELS } from "@/domains/forms/schema/question-types";
import { listSummaries } from "@/domains/surveys/contacts";
import {
  linkBase,
  listRecipients,
  sendingContext,
  sendStats,
  usedToday,
} from "@/domains/surveys/sends";
import { SendEmail, STOPPED_MESSAGE, RECIPIENT_STATUSES } from "@/domains/surveys/model";
import { SendSetup } from "@/components/surveys/send-setup";
import { SendStatusView } from "@/components/surveys/send-status";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Email to a list` };
}

/**
 * One send to a contact list (P3 spec 40): its settings while a draft
 * (screen list-01), then how it's going (list-02, list-m1).
 */
export default async function SendPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; sendId: string }>;
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const { id: formId, sendId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(sendId)) notFound();
  const { supabase, workspace, form, viewOnly } = await loadFormForPage(formId);
  // The member's own client: the send must be this workspace's form's.
  const { data: send } = await supabase
    .from("survey_sends")
    .select("*")
    .eq("id", sendId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!send) notFound();
  const admin = createAdminClient();
  const ctx = await sendingContext(admin, workspace.id);
  const email = SendEmail.parse(send.email);
  // A recurring survey's wave goes back to its schedule (P3 spec 42).
  const back = (
    <Link
      href={
        send.schedule_id
          ? `/forms/${formId}/share/recurring/${send.schedule_id}`
          : `/forms/${formId}/share`
      }
      className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
    >
      <ChevronLeft className="size-4" /> {send.schedule_id ? "Recurring survey" : "Share"}
    </Link>
  );

  if (send.status === "draft") {
    const [lists, schema, used, base] = await Promise.all([
      listSummaries(supabase, workspace.id),
      getPublishedSchema(supabase, formId),
      usedToday(admin, workspace.id, ctx.timeZone ?? send.time_zone),
      linkBase(admin, workspace.id),
    ]);
    return (
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-4 py-6">
        {back}
        <SendSetup
          formId={formId}
          formTitle={form.title}
          send={{
            id: send.id,
            name: send.name,
            listId: send.list_id,
            email,
            timeZone: send.time_zone,
            windowStart: send.window_start,
            windowEnd: send.window_end,
          }}
          lists={lists.map((l) => ({
            id: l.id,
            name: l.name,
            size: l.size,
            fieldNames: l.fieldNames,
          }))}
          hidden={(schema?.hiddenFields ?? []).map((h) => h.name)}
          questions={(schema?.questions ?? []).flatMap((q) =>
            q.type === "contact_info"
              ? // Each part of a contact question on its own (HF-109).
                q.settings.fields.map((part) => ({
                  id: `${q.id}#${part}`,
                  label: `${readableTitle(q.label, schema?.questions ?? [], "Untitled question")} · ${CONTACT_FIELD_LABELS[part]}`,
                }))
              : prefillable(q)
                ? [
                    {
                      id: q.id,
                      label: readableTitle(
                        q.label,
                        schema?.questions ?? [],
                        "Untitled question",
                      ),
                    },
                  ]
                : [],
          )}
          workspaceTimeZone={ctx.timeZone}
          usage={{ used, cap: ctx.cap, planName: ctx.planName }}
          canEdit={!viewOnly}
          stopped={ctx.stopped ? STOPPED_MESSAGE : null}
          firstQuestion={
            schema
              ? inmailQuestion(
                  schema,
                  // An encrypted first question stays on the form (P3 spec 38).
                  (await submitEncryption(admin, formId, schema)).encryptedIds,
                )
              : { reason: "Publish the form to put its first question in the email." }
          }
          formUrl={`${base}/f/${form.slug}`}
        />
      </div>
    );
  }

  const query = await searchParams;
  const status = (RECIPIENT_STATUSES as readonly string[]).includes(query.status ?? "")
    ? query.status!
    : null;
  const page = Math.max(1, Number(query.page) || 1);
  const [stats, recipients, list, used] = await Promise.all([
    sendStats(admin, send),
    listRecipients(admin, send.id, { status, q: query.q?.slice(0, 100), page }),
    send.list_id
      ? supabase.from("contact_lists").select("name").eq("id", send.list_id).maybeSingle()
      : Promise.resolve({ data: null }),
    usedToday(admin, workspace.id, ctx.timeZone ?? send.time_zone),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-4 py-6">
      {back}
      <SendStatusView
        formId={formId}
        send={{
          id: send.id,
          name: send.name,
          status: send.status,
          listName: list.data?.name ?? null,
          startedAt: send.started_at,
          scheduledAt: send.scheduled_at,
          pausedReason: send.paused_reason,
          autoPaused: Boolean(send.auto_paused_at) && send.status === "paused",
          manualReminderAt: send.manual_reminder_at,
          reminders: email.reminders,
          timeZone: send.time_zone,
        }}
        stats={stats}
        recipients={recipients}
        filter={{ status, q: query.q ?? "", page }}
        usage={{ used, cap: ctx.cap, planName: ctx.planName }}
        canEdit={!viewOnly}
      />
    </div>
  );
}
