import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import {
  count,
  formState,
  planName,
  planTone,
  plural,
  workspaceStatus,
} from "@/lib/admin/format";
import {
  Card,
  Empty,
  PageHead,
  Pill,
  SectionTitle,
  inputClass,
} from "@/components/admin/ui";

export const metadata: Metadata = { title: "Search" };

type Customer = {
  id: string;
  name: string;
  plan_id: string;
  plan_name: string | null;
  status: string;
  billing_status: string | null;
  owner_email: string | null;
};
type Form = {
  id: string;
  title: string;
  slug: string;
  state: string;
  responses: number;
  workspace_name: string;
};

const UUID = /^[0-9a-f-]{36}$/i;
const SHOW = 8;

/** The header search (admin handoff §3): customers and forms in one
 * place. A workspace id goes straight to that customer. */
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireStaff("customers.read");
  const q = ((await searchParams).q ?? "").trim().slice(0, 120);
  const [customers, forms] = q
    ? await Promise.all([
        adminCall<{ customers: Customer[]; total: number }>("admin_list_customers", {
          p_query: q,
          p_view: "all",
          p_limit: SHOW,
          p_offset: 0,
        }),
        adminCall<{ forms: Form[]; total: number }>("admin_list_forms", {
          p_query: q,
          p_hide_test: false,
          p_limit: SHOW,
          p_offset: 0,
        }),
      ])
    : [null, null];
  if (
    UUID.test(q) &&
    customers?.ok &&
    customers.total === 1 &&
    customers.customers[0]?.id === q.toLowerCase()
  )
    redirect(`/admin/customers/${customers.customers[0].id}`);

  const cRows = customers?.ok ? customers.customers : [];
  const fRows = forms?.ok ? forms.forms : [];
  const enc = encodeURIComponent(q);

  return (
    <>
      <PageHead
        title="Search"
        subtitle={q ? `Results for “${q}”` : "Find a customer or a form."}
      />
      <form action="/admin/search" role="search" className="flex gap-2.5">
        <label htmlFor="search-page-q" className="sr-only">
          Search customers and forms
        </label>
        <input
          id="search-page-q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={120}
          placeholder="Workspace, owner email, workspace id or form title"
          className={`${inputClass} flex-1`}
        />
      </form>
      {q && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card
            as="section"
            aria-labelledby="found-customers"
            className="flex flex-col gap-2 p-5"
          >
            <SectionTitle id="found-customers" className="text-base">
              Customers {customers?.ok ? `(${count(customers.total)})` : ""}
            </SectionTitle>
            {!customers?.ok ? (
              <Empty>Couldn&apos;t search customers.</Empty>
            ) : cRows.length === 0 ? (
              <p className="text-sm text-[#5E626B]">
                No workspace matches. Try an email or workspace id.
              </p>
            ) : (
              <ul className="flex flex-col">
                {cRows.map((c) => {
                  const s = workspaceStatus(c.status, c.billing_status);
                  return (
                    <li
                      key={c.id}
                      className="relative flex flex-wrap items-center gap-2 border-b border-[#E6E3DD] py-2.5 last:border-b-0"
                    >
                      <Link
                        href={`/admin/customers/${c.id}`}
                        className="hk-focus rounded-xs font-bold [overflow-wrap:anywhere] underline after:absolute after:inset-0"
                      >
                        {c.name}
                      </Link>
                      <Pill tone={planTone(c.plan_id)}>
                        {planName(c.plan_id, c.plan_name)}
                      </Pill>
                      {c.status !== "active" || c.billing_status === "past_due" ? (
                        <Pill tone={s.tone}>{s.label}</Pill>
                      ) : null}
                      <span className="w-full text-[13px] text-[#5E626B]">
                        {c.owner_email ?? "No owner"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {customers?.ok && customers.total > SHOW && (
              <Link
                href={`/admin/customers?q=${enc}`}
                className="hk-focus self-start rounded-xs text-sm font-bold underline"
              >
                All {count(customers.total)} customers
              </Link>
            )}
          </Card>
          <Card
            as="section"
            aria-labelledby="found-forms"
            className="flex flex-col gap-2 p-5"
          >
            <SectionTitle id="found-forms" className="text-base">
              Forms {forms?.ok ? `(${count(forms.total)})` : ""}
            </SectionTitle>
            {!forms?.ok ? (
              <Empty>Couldn&apos;t search forms.</Empty>
            ) : fRows.length === 0 ? (
              <p className="text-sm text-[#5E626B]">No form matches.</p>
            ) : (
              <ul className="flex flex-col">
                {fRows.map((f) => {
                  const s = formState(f.state);
                  return (
                    <li
                      key={f.id}
                      className="relative flex flex-wrap items-center gap-2 border-b border-[#E6E3DD] py-2.5 last:border-b-0"
                    >
                      <Link
                        href={`/admin/forms?q=${enc}&test=show&open=${f.id}`}
                        className="hk-focus rounded-xs font-bold [overflow-wrap:anywhere] underline after:absolute after:inset-0"
                      >
                        {f.title || "Untitled form"}
                      </Link>
                      <Pill tone={s.tone}>{s.label}</Pill>
                      <span className="w-full text-[13px] text-[#5E626B]">
                        {f.workspace_name} · {plural(f.responses, "response")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {forms?.ok && forms.total > SHOW && (
              <Link
                href={`/admin/forms?q=${enc}&test=show`}
                className="hk-focus self-start rounded-xs text-sm font-bold underline"
              >
                All {count(forms.total)} forms
              </Link>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
