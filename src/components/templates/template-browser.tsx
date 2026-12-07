import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import {
  KIND_FILTERS,
  categoryName,
  galleryCategories,
  filterTemplates,
  templatesHref,
  type TemplateCard,
  type TemplateFilters,
} from "@/domains/templates";
import { cn } from "cn";

/** Cards per category on the gallery's front page; "See all" shows the rest. */
const PER_CATEGORY = 4;

/**
 * The template gallery (template library stage 2): a search, a kind
 * (Forms, Quizzes, Polls), the library's categories, and a Popular row
 * from the featured templates. Shared by the public gallery and the
 * app's Templates page, which draw their own cards. Everything is a
 * link or a GET form, so it works before (or without) JavaScript.
 */
export function TemplateBrowser({
  templates,
  filters,
  card,
  gridClassName = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-4",
}: {
  templates: TemplateCard[];
  filters: TemplateFilters;
  card: (template: TemplateCard) => ReactNode;
  gridClassName?: string;
}) {
  const ofKind = filters.kind
    ? templates.filter((t) => t.kind === filters.kind)
    : templates;
  const categories = galleryCategories(templates)
    .map((c) => ({
      ...c,
      count: ofKind.filter((t) => t.category === c.id).length,
    }))
    .filter((c) => c.count > 0);
  const results = filterTemplates(templates, filters);
  const grid = (items: TemplateCard[]) => (
    <ul className={gridClassName}>
      {items.map((t) => (
        <li key={t.id} className="relative flex min-w-0">
          {card(t)}
        </li>
      ))}
    </ul>
  );

  const front = !filters.q && !filters.category;
  const popular = front ? results.filter((t) => t.featured) : [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <form action="/templates" role="search" className="sm:w-[min(420px,100%)]">
          {filters.kind && <input type="hidden" name="kind" value={filters.kind} />}
          {filters.category && (
            <input type="hidden" name="category" value={filters.category} />
          )}
          <label className="border-input bg-card focus-within:border-ink flex h-12 items-center gap-2.5 rounded-[12px] border px-3.5 focus-within:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--ring)]">
            <Search aria-hidden className="text-muted-foreground size-5 shrink-0" />
            <input
              type="search"
              name="q"
              defaultValue={filters.q}
              maxLength={80}
              placeholder="Search templates, e.g. wedding, quote, NPS"
              aria-label="Search templates"
              className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none"
            />
          </label>
        </form>
        <nav aria-label="Kind of template" className="flex flex-wrap gap-2">
          {KIND_FILTERS.map(({ kind, label }) => (
            <Link
              key={label}
              href={templatesHref({ ...filters, kind })}
              aria-current={filters.kind === kind ? "page" : undefined}
              scroll={false}
              className={chip(filters.kind === kind)}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:items-start lg:gap-8">
        <nav
          aria-label="Template categories"
          className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 [contain:inline-size] lg:sticky lg:top-4 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:[contain:none]"
        >
          {[{ id: null, name: "All templates", count: ofKind.length }, ...categories].map(
            (c) => (
              <Link
                key={c.id ?? "all"}
                href={templatesHref({ ...filters, category: c.id })}
                aria-current={filters.category === c.id ? "page" : undefined}
                scroll={false}
                className={cn(
                  chip(filters.category === c.id),
                  "lg:h-auto lg:min-h-9 lg:justify-between lg:rounded-sm lg:border-0 lg:px-2.5 lg:py-1.5 lg:text-[14px]",
                  filters.category !== c.id && "lg:hover:bg-accent lg:bg-transparent",
                )}
              >
                {c.name}
                <span
                  className={cn(
                    "ml-1.5 text-[12.5px] tabular-nums max-lg:hidden",
                    filters.category !== c.id && "text-muted-foreground",
                  )}
                >
                  {c.count}
                </span>
              </Link>
            ),
          )}
        </nav>

        <div className="flex min-w-0 flex-col gap-9">
          {!front || results.length === 0 ? (
            <section className="flex flex-col gap-4" aria-live="polite">
              <h2 className="font-heading text-[clamp(22px,3vw,28px)] leading-[1.15] font-bold">
                {filters.q
                  ? `${results.length} template${results.length === 1 ? "" : "s"} for “${filters.q}”`
                  : filters.category
                    ? categoryName(filters.category)
                    : "No templates yet"}
                {filters.q && filters.category && (
                  <span className="text-muted-foreground font-normal">
                    {" "}
                    in {categoryName(filters.category)}
                  </span>
                )}
              </h2>
              {results.length > 0 ? (
                grid(results)
              ) : (
                <p className="text-muted-foreground">
                  Nothing matches that.{" "}
                  <Link
                    href={templatesHref({ kind: filters.kind })}
                    className="underline"
                  >
                    See every template
                  </Link>{" "}
                  or start from a blank form.
                </p>
              )}
            </section>
          ) : (
            <>
              {popular.length > 0 && (
                <section aria-labelledby="popular" className="flex flex-col gap-4">
                  <h2
                    id="popular"
                    className="font-heading text-[clamp(22px,3vw,28px)] leading-[1.15] font-bold"
                  >
                    Popular
                  </h2>
                  <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 [scrollbar-width:thin] gap-4 overflow-x-auto px-4 pb-2 [contain:inline-size] lg:mx-0 lg:scroll-px-0 lg:px-0">
                    {popular.map((t) => (
                      // Relative: a card's screen-reader text (position: absolute)
                      // stays inside the scrolling row, not past the page's edge.
                      <li
                        key={t.id}
                        className="relative flex w-[250px] shrink-0 snap-start"
                      >
                        {card(t)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {categories.map((c) => {
                const items = results.filter((t) => t.category === c.id);
                return (
                  <section
                    key={c.id}
                    aria-labelledby={`cat-${c.id}`}
                    className="flex flex-col gap-4"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h2
                        id={`cat-${c.id}`}
                        className="font-heading text-[clamp(20px,2.6vw,26px)] leading-[1.15] font-bold"
                      >
                        {c.name}
                      </h2>
                      {items.length > PER_CATEGORY && (
                        <Link
                          href={templatesHref({ ...filters, category: c.id })}
                          className="fc-focus text-primary flex min-h-11 items-center gap-1 rounded-xs text-[14px] font-bold"
                        >
                          See all {items.length}
                          <span className="sr-only"> in {c.name}</span>
                          <ArrowRight aria-hidden className="size-3.5" />
                        </Link>
                      )}
                    </div>
                    {grid(items.slice(0, PER_CATEGORY))}
                  </section>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function chip(current: boolean) {
  return cn(
    "fc-focus flex h-11 shrink-0 items-center rounded-full px-3.5 text-[14px] whitespace-nowrap",
    current
      ? "bg-secondary text-secondary-foreground font-semibold"
      : "border-input bg-card border",
  );
}

/** "Quiz" or "Poll" on a card (forms need no label). */
export function KindLabel({ kind }: { kind: TemplateCard["kind"] }) {
  if (kind === "form") return null;
  return (
    <span className="bg-secondary text-secondary-foreground w-fit rounded-full px-2 py-0.5 text-[11.5px] font-semibold">
      {kind === "quiz" ? "Quiz" : "Poll"}
    </span>
  );
}

/** "8 questions · 3 min" */
export function templateMeta(
  t: Pick<TemplateCard, "questionCount" | "estimatedMinutes">,
) {
  const minutes = t.estimatedMinutes ?? Math.max(1, Math.round(t.questionCount / 3));
  return `${t.questionCount} question${t.questionCount === 1 ? "" : "s"} · ${minutes} min`;
}
