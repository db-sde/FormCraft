import { renderPublicForm, type PublicQuery } from "./form-page";

export { generateMetadata } from "./form-page";

export default async function PublicFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<PublicQuery>;
}) {
  const { slug } = await params;
  return renderPublicForm(slug, await searchParams);
}
