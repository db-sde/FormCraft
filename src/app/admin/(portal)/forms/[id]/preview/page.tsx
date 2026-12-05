import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import { VersionPreview } from "@/components/forms/version-preview";
import { Banner, PageHead } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Form preview" };

type Preview = {
  form: {
    id: string;
    title: string;
    slug: string;
    workspace_id: string;
    paused: boolean;
  };
  version: number;
  schema: unknown;
};

/**
 * The live version of a customer's form, inside the portal. Staff never
 * open the public link to look: that would count as a view and a start
 * in the customer's results. Here nothing is saved, sent or counted.
 */
export default async function FormPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaff("customers.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const result = await adminCall<Preview>("admin_form_preview", { p_form_id: id });
  const back = `/admin/forms?open=${id}`;

  if (!result.ok) {
    if (result.code !== "not_published") notFound();
    return (
      <>
        <PageHead
          crumbs={[{ href: "/admin/forms", label: "Forms" }, { label: "Preview" }]}
          title="Nothing to preview"
        />
        <Banner tone="info" title="This form isn't published.">
          Only a published form has a version visitors see.
        </Banner>
      </>
    );
  }

  const { form, version } = result;
  const compiled = compileFormSchema(parseFormSchema(result.schema));
  const title = form.title || "Untitled form";
  return (
    <>
      <PageHead
        crumbs={[
          { href: "/admin/forms", label: "Forms" },
          { href: back, label: title },
          { label: "Preview" },
        ]}
        title={<span className="[overflow-wrap:anywhere]">{title}</span>}
        subtitle={`Version ${version}, as visitors see it at /f/${form.slug}`}
      />
      <Banner tone="info" title="Nothing you do here is saved or counted.">
        It isn&apos;t a view, a start or a response in the customer&apos;s results, and no
        email or integration runs.
        {form.paused
          ? " The form is paused, so visitors see that it isn't available."
          : ""}
      </Banner>
      <VersionPreview compiled={compiled} />
    </>
  );
}
