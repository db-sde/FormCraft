import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { previewFromSchema, type FormPreview } from "@/domains/forms/queries";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { categoryName } from "./categories";

type Client = SupabaseClient<Database>;

export type TemplateListItem = {
  id: string;
  /** The public page's address, /templates/<slug>; null for the old
   * starter templates. */
  slug: string | null;
  title: string;
  /** The category's id (library) or name (older templates). */
  category: string;
  description: string | null;
};

export type TemplateKind = "form" | "quiz" | "poll";

export type TemplateCard = TemplateListItem & {
  kind: TemplateKind;
  /** The category as shown. */
  categoryLabel: string;
  subcategory: string | null;
  tags: string[];
  featured: boolean;
  /** Features it needs: payments, bookings, scoring... */
  requires: string[];
  estimatedMinutes: number | null;
  /** The first question in the template's theme, for the card art. */
  preview: FormPreview;
  /** Answerable questions (welcome screens and statements don't count). */
  questionCount: number;
};

const CARD_COLUMNS =
  "id, slug, title, kind, category, subcategory, description, tags, featured, requires, estimated_minutes, question_count, preview";

type CardRow = {
  id: string;
  slug: string | null;
  title: string;
  kind: string;
  category: string;
  subcategory: string | null;
  description: string | null;
  tags: string[] | null;
  featured: boolean;
  requires: string[] | null;
  estimated_minutes: number | null;
  question_count: number;
  preview: unknown;
};

function toCard(row: CardRow): TemplateCard {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    kind: (["form", "quiz", "poll"].includes(row.kind)
      ? row.kind
      : "form") as TemplateKind,
    category: row.category,
    categoryLabel: categoryName(row.category),
    subcategory: row.subcategory,
    description: row.description,
    tags: row.tags ?? [],
    featured: row.featured,
    requires: row.requires ?? [],
    estimatedMinutes: row.estimated_minutes,
    // Stored at import (templateCardFields); a card still draws without.
    preview: (row.preview as FormPreview | null) ?? previewFromSchema(null),
    questionCount: row.question_count,
  };
}

/** What a gallery card stores beside the template (set at import), so a
 * gallery of hundreds never sends whole schemas. */
export function templateCardFields(schema: unknown): {
  preview: FormPreview;
  questionCount: number;
} {
  const questions =
    (schema as { questions?: { type?: string }[] } | null)?.questions ?? [];
  return {
    preview: previewFromSchema(schema),
    questionCount: questions.filter((q) => !NON_ANSWERABLE_TYPES.has(q.type ?? ""))
      .length,
  };
}

/** For the template gallery (published templates; RLS keeps the rest
 * out). The schema itself isn't returned — only the bits the card draws. */
export async function listTemplates(supabase: Client): Promise<TemplateCard[]> {
  const { data, error } = await supabase
    .from("templates")
    .select(CARD_COLUMNS)
    .eq("published", true)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(toCard);
}

/** The gallery for visitors who aren't signed in (phone fixes P2-12),
 * through public_templates(): the same cards, without table access. */
export async function listPublicTemplates(supabase: Client): Promise<TemplateCard[]> {
  const { data, error } = await supabase.rpc("public_templates");
  if (error) throw error;
  return (data ?? []).map(toCard);
}

/** One template for the public preview, through public_template(). */
export async function getPublicTemplate(
  supabase: Client,
  id: string,
): Promise<TemplateWithSchema | null> {
  const { data, error } = await supabase.rpc("public_template", { p_id: id });
  if (error) throw error;
  const row = data?.[0];
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    description: row.description,
    schema: parseFormSchema(row.schema),
  };
}

export type TemplatePage = TemplateWithSchema & {
  kind: TemplateKind;
  categoryLabel: string;
  subcategory: string | null;
  tags: string[];
  requires: string[];
  estimatedMinutes: number | null;
  questionCount: number;
  seo: { title: string; meta_description: string; h1: string; intro: string } | null;
};

/** A template's public page, /templates/<slug>. */
export async function getPublicTemplateBySlug(
  supabase: Client,
  slug: string,
): Promise<TemplatePage | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 60) return null;
  const { data, error } = await supabase.rpc("public_template_by_slug", { p_slug: slug });
  if (error) throw error;
  const row = data?.[0];
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    kind: (["form", "quiz", "poll"].includes(row.kind)
      ? row.kind
      : "form") as TemplateKind,
    category: row.category,
    categoryLabel: categoryName(row.category),
    subcategory: row.subcategory,
    description: row.description,
    tags: row.tags ?? [],
    requires: row.requires ?? [],
    estimatedMinutes: row.estimated_minutes,
    questionCount: row.question_count,
    seo: (row.seo as TemplatePage["seo"]) ?? null,
    schema: parseFormSchema(row.schema),
  };
}

export type TemplateWithSchema = TemplateListItem & { schema: FormSchemaV1 };

export async function getTemplateById(
  supabase: Client,
  id: string,
): Promise<TemplateWithSchema | null> {
  const { data, error } = await supabase
    .from("templates")
    .select("id, slug, title, category, description, schema")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    slug: data.slug,
    title: data.title,
    category: data.category,
    description: data.description,
    // A template's schema was already validated at seed time (see
    // scripts/seed-templates.ts), but re-parsing here is cheap and
    // means a hand-edited row in the DB can never hand the builder an
    // invalid schema silently.
    schema: parseFormSchema(data.schema),
  };
}
