import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { staffAnswerText } from "@/lib/admin/answers";
import { AdminTime } from "@/components/admin/admin-time";
import { Card, Empty, PageHead, buttonClass, td, th } from "@/components/admin/ui";
import { OpenResponses } from "./open-responses";

const UUID = /^[0-9a-f-]{36}$/i;

type Opened = { until: string; reason: string; workspace_name?: string | null };
type FormsResult = Opened & { forms: { id: string; title: string; responses: number }[] };
type ResponsesResult = Opened & {
  questions: { id: string; label?: string; type?: string }[];
  responses: { id: string; completed_at: string; answers: Record<string, unknown> }[];
};

/** The forms list, once per request (the title and the page share it). */
const loadForms = cache((id: string) =>
  adminCall<FormsResult>("admin_customer_responses", { p_workspace_id: id }),
);

/** The workspace's name, also before responses are opened (migration 170). */
function workspaceName(result: Awaited<ReturnType<typeof loadForms>>): string | null {
  const name = (result as { workspace_name?: unknown }).workspace_name;
  return typeof name === "string" && name ? name : null;
}

/** "Responses · Northwind", not "Customer responses" (RS-8). */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Responses" };
  await requireStaff("responses.read");
  const name = workspaceName(await loadForms(id));
  return { title: name ? `Responses · ${name}` : "Responses" };
}

/**
 * A customer's responses, for staff with response access (P2 spec 13).
 * Nothing shows until they give a reason (a ticket number and why); that
 * opens the workspace's responses to them for an hour, and the customer
 * sees "Haikuform support opened this workspace's responses" with the
 * reason in their audit log. Each form read is in the staff audit trail.
 */
export default async function CustomerResponsesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ form?: string }>;
}) {
  await requireStaff("responses.read");
  const { id } = await params;
  const { form } = await searchParams;
  if (!UUID.test(id)) notFound();
  const formId = form && UUID.test(form) ? form : null;
  const base = `/admin/customers/${id}`;
  const list = await loadForms(id);
  const crumbs = [
    { href: "/admin/customers", label: "Customers" },
    { href: base, label: workspaceName(list) ?? "This customer" },
    { label: "Responses" },
  ];
  if (!list.ok) {
    if (list.code === "not_found") notFound();
    return (
      <div className="flex flex-col gap-6">
        <PageHead
          crumbs={crumbs}
          title="Responses"
          subtitle="Respondents' answers are the customer's data. Open them only to help with a ticket."
        />
        <Card className="max-w-xl p-5">
          <OpenResponses workspaceId={id} />
        </Card>
      </div>
    );
  }

  const opened = (
    <p className="text-sm text-[#5E626B]">
      Open until <AdminTime iso={list.until} mode="day" /> for: {list.reason}. The
      customer can see this in their audit log.
    </p>
  );

  if (!formId) {
    return (
      <div className="flex flex-col gap-6">
        <PageHead crumbs={crumbs} title="Responses" subtitle={opened} />
        {list.forms.length === 0 ? (
          <Empty>This workspace has no forms.</Empty>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Form</th>
                <th className={th}>Finished responses</th>
              </tr>
            </thead>
            <tbody>
              {list.forms.map((f) => (
                <tr key={f.id}>
                  <td className={td}>
                    <Link className="underline" href={`${base}/responses?form=${f.id}`}>
                      {f.title}
                    </Link>
                  </td>
                  <td className={td}>{f.responses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  const one = await adminCall<ResponsesResult>("admin_customer_responses", {
    p_workspace_id: id,
    p_form_id: formId,
  });
  if (!one.ok) notFound();
  const title = list.forms.find((f) => f.id === formId)?.title ?? "Form";
  const questions = one.questions.filter((q) => q.id);
  return (
    <div className="flex flex-col gap-6">
      <PageHead
        crumbs={[
          ...crumbs.slice(0, 2),
          { href: `${base}/responses`, label: "Responses" },
          { label: title },
        ]}
        title={title}
        subtitle={opened}
        actions={
          <Link href={`${base}/responses`} className={buttonClass()}>
            All forms
          </Link>
        }
      />
      {one.responses.length === 0 ? (
        <Empty>No finished responses.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Finished</th>
                {questions.map((q) => (
                  <th key={q.id} className={th}>
                    {q.label || q.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {one.responses.map((r) => (
                <tr key={r.id}>
                  <td className={td}>
                    <AdminTime iso={r.completed_at} mode="day" />
                  </td>
                  {questions.map((q) => {
                    // Choice answers as their labels, not option ids (RS-7).
                    const shown = staffAnswerText(q, r.answers[q.id]);
                    return (
                      <td key={q.id} className={`${td} max-w-64 truncate`} title={shown}>
                        {shown}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[13px] text-[#5E626B]">The newest 25.</p>
        </div>
      )}
    </div>
  );
}
