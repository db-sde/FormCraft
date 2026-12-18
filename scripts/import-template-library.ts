/**
 * Imports the template library (website/src/data/templates-v2, the v2
 * library the website shows, 939 templates since 18 Dec 2026) into
 * the `templates` table: converts each template into a Haikuform form
 * (src/domains/templates/library.ts), checks it with the same validation
 * as a saved draft, and writes SQL that upserts every row by slug and
 * unpublishes every template not in the library (the old starter set).
 * Forms made from a template are their own copies and are never touched.
 *
 *   npm run templates:import            # writes SQL and applies it to local Supabase
 *   npm run templates:import -- --out <dir>   # only writes the SQL files
 *
 * Production: write the files with --out, then apply them in order with
 * `npx supabase db query --linked -f <file>` (owner's OK first). Safe to
 * re-run: rows are matched by slug.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  convertLibraryTemplate,
  type LibraryRow,
} from "../src/domains/templates/library";
import { templateCardFields } from "../src/domains/templates/queries";
import { parseFormSchema, validateSemantics } from "../src/domains/forms/schema/validate";
import { TEMPLATE_CATEGORIES } from "../src/domains/templates/categories";

const ROOT = join(__dirname, "..", "website", "src", "data", "templates-v2");
const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
/** Rows per file: the hosted query endpoint takes a few hundred KB. */
const CHUNK = 40;

function loadLibrary(): { row: LibraryRow; order: number }[] {
  const catalog = JSON.parse(readFileSync(join(ROOT, "catalog.json"), "utf8")) as {
    templates: { slug: string; n: number }[];
  };
  const order = new Map(catalog.templates.map((t) => [t.slug, t.n]));
  const categories = new Set(TEMPLATE_CATEGORIES.map((c) => c.id));
  const out: { row: LibraryRow; order: number }[] = [];
  const dir = join(ROOT, "templates");
  for (const category of readdirSync(dir).sort()) {
    for (const file of readdirSync(join(dir, category)).sort()) {
      if (!file.endsWith(".json")) continue;
      const raw: unknown = JSON.parse(readFileSync(join(dir, category, file), "utf8"));
      const row = convertLibraryTemplate(raw);
      if (!categories.has(row.category))
        throw new Error(`${file}: unknown category ${row.category}`);
      // The check: a template that fails here would fail in the builder.
      validateSemantics(parseFormSchema(row.schema));
      out.push({ row, order: order.get(row.slug) ?? 9999 });
    }
  }
  const slugs = new Set<string>();
  for (const { row } of out) {
    if (slugs.has(row.slug)) throw new Error(`duplicate slug ${row.slug}`);
    slugs.add(row.slug);
  }
  return out.sort((a, b) => a.order - b.order);
}

/** A SQL string literal. */
function text(value: string | null): string {
  return value === null ? "null" : `'${value.replace(/'/g, "''")}'`;
}
function json(value: unknown): string {
  return `${text(JSON.stringify(value))}::jsonb`;
}
function textArray(values: string[]): string {
  return `array[${values.map(text).join(", ")}]::text[]`;
}

function upsert({ row, order }: { row: LibraryRow; order: number }): string {
  const card = templateCardFields(row.schema);
  const values = [
    text(row.slug),
    text(row.title),
    text(row.kind),
    text(row.category),
    text(row.subcategory),
    text(row.description),
    textArray(row.tags),
    row.featured ? "true" : "false",
    textArray(row.requires),
    String(row.estimatedMinutes),
    json(row.seo),
    json(row.schema),
    String(card.questionCount),
    json(card.preview),
    String(order),
  ];
  return `insert into public.templates (slug, title, kind, category, subcategory, description, tags, featured, requires, estimated_minutes, seo, schema, question_count, preview, sort_order, published)
values (${values.join(", ")}, true)
on conflict (slug) do update set title = excluded.title, kind = excluded.kind, category = excluded.category, subcategory = excluded.subcategory, description = excluded.description, tags = excluded.tags, featured = excluded.featured, requires = excluded.requires, estimated_minutes = excluded.estimated_minutes, seo = excluded.seo, schema = excluded.schema, question_count = excluded.question_count, preview = excluded.preview, sort_order = excluded.sort_order, published = true;`;
}

function main() {
  const outIndex = process.argv.indexOf("--out");
  const outDir =
    outIndex > -1 ? process.argv[outIndex + 1] : join(__dirname, "..", ".template-sql");
  const library = loadLibrary();
  mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  for (let i = 0; i < library.length; i += CHUNK) {
    const file = join(
      outDir,
      `${String(files.length + 1).padStart(2, "0")}-templates.sql`,
    );
    writeFileSync(
      file,
      `begin;\n${library
        .slice(i, i + CHUNK)
        .map(upsert)
        .join("\n")}\ncommit;\n`,
    );
    files.push(file);
  }
  // Last: hide every template that isn't in the library.
  const last = join(
    outDir,
    `${String(files.length + 1).padStart(2, "0")}-unpublish-others.sql`,
  );
  writeFileSync(
    last,
    `update public.templates set published = false
 where published and (slug is null or not (slug = any(${textArray(library.map((l) => l.row.slug))})));
select count(*) filter (where published) as published, count(*) filter (where not published) as hidden from public.templates;\n`,
  );
  files.push(last);
  console.log(
    `${library.length} templates converted and checked; ${files.length} SQL files in ${outDir}`,
  );

  if (outIndex > -1) return;
  for (const file of files) {
    execFileSync("psql", [LOCAL_DB, "-q", "-v", "ON_ERROR_STOP=1", "-f", file], {
      stdio: ["ignore", "inherit", "inherit"],
    });
  }
  console.log("Applied to local Supabase.");
}

main();
