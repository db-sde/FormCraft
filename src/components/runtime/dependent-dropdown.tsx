"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronDown, Loader2, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  ancestorsOf,
  GEONAMES_CREDIT,
  GEONAMES_URL,
  isChoicePick,
  levelWord,
  matchesSearch,
  NOT_LISTED_MAX,
  parentNotListed,
  parentPathFor,
  showsSearch,
  type Choice,
  type ChoicePick,
} from "@/domains/choice-lists/model";
import { LimitAnswersContext } from "./option-limits";

/**
 * Dependent dropdowns (P3 spec 57) for respondents: a level is locked,
 * with its placeholder, until the level above has an answer; then its
 * choices come from the page (small lists, a Places chain's countries) or
 * from /api/f/{form}/choices/{question}. Changing a level clears the ones
 * below it, with a line saying why.
 */

type Ctx = {
  formId: string | null;
  /** The version's id, or "draft" (the builder's Preview). */
  version: string | null;
  /** A test link's token, so a draft test link loads its draft. */
  test?: string | null;
  schema: Pick<FormSchemaV1, "questions">;
  /** Levels with nothing under the pick above (HF-118). */
  empty: ReadonlySet<string>;
  setEmpty: (questionId: string, isEmpty: boolean) => void;
  /** Why an answer was cleared, by question ("Cleared because you
   * changed the state."), until they answer it again. */
  notes: Map<string, string>;
};

const DependentContext = createContext<Ctx | null>(null);

export function DependentChoicesProvider({
  formId,
  version,
  test = null,
  schema,
  children,
}: {
  formId: string | null;
  version: string | null;
  test?: string | null;
  schema: Pick<FormSchemaV1, "questions">;
  children: ReactNode;
}) {
  // One map for the page's life; written when answers are cleared.
  const [notes] = useState(() => new Map<string, string>());
  const [empty, setEmptySet] = useState<ReadonlySet<string>>(() => new Set());
  const setEmpty = useCallback((questionId: string, isEmpty: boolean) => {
    setEmptySet((current) => {
      if (current.has(questionId) === isEmpty) return current;
      const next = new Set(current);
      if (isEmpty) next.add(questionId);
      else next.delete(questionId);
      return next;
    });
  }, []);
  const value = useMemo(
    () => ({ formId, version, test, schema, notes, empty, setEmpty }),
    [formId, version, test, schema, notes, empty, setEmpty],
  );
  return <DependentContext.Provider value={value}>{children}</DependentContext.Provider>;
}

/** For the runtimes: the levels with nothing to choose (HF-118). */
const NO_EMPTY: ReadonlySet<string> = new Set();
export function useEmptyLevels(): ReadonlySet<string> {
  return useContext(DependentContext)?.empty ?? NO_EMPTY;
}

/** For the runtimes: say why these answers were cleared. */
export function useDependentNotes() {
  const ctx = useContext(DependentContext);
  return useCallback(
    (cleared: string[], changed: QuestionV1) => {
      if (!ctx) return;
      for (const id of cleared)
        ctx.notes.set(id, `Cleared because you changed the ${levelWord(changed)}.`);
    },
    [ctx],
  );
}

// Choices fetched once per page view, by URL.
const fetched = new Map<string, Promise<Choice[]>>();

function loadChoices(url: string): Promise<Choice[]> {
  let p = fetched.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { choices?: Choice[] }) => d.choices ?? []);
    p.catch(() => fetched.delete(url));
    fetched.set(url, p);
  }
  return p;
}

type Loaded = { key: string; choices: Choice[] | null; failed: boolean };

export function DependentDropdown({
  question,
  value,
  onChange,
  label,
  autoFocus,
  preview = false,
}: {
  question: Extract<QuestionV1, { type: "dropdown" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  label: string;
  autoFocus: boolean;
  preview?: boolean;
}) {
  const dep = question.settings.dependent!;
  const ctx = useContext(DependentContext);
  const answers = useContext(LimitAnswersContext);
  const schema = ctx?.schema ?? { questions: [question] };
  const ancestors = ancestorsOf(schema, question.id);
  const parent = ancestors[ancestors.length - 1];
  const typedAbove = parentNotListed(schema, question.id, answers);
  const path = dep.level === 1 ? [] : parentPathFor(schema, question.id, answers);
  const locked = !typedAbove && path === null;
  const key = JSON.stringify(path);
  const pick = isChoicePick(value) ? value : null;
  const places = dep.source === "places";

  const inline = useMemo(() => {
    if (!dep.inline || path === null) return null;
    const list = dep.inline.filter(
      (c) => c.p.length === path.length && c.p.every((v, i) => v === path[i]),
    );
    // The whole level is on the page: no match means no choices.
    return list.map((c) => ({ value: c.v, label: c.l }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dep.inline, key]);

  const [loaded, setLoaded] = useState<Loaded>({ key: "", choices: null, failed: false });
  const url =
    !inline && path !== null && ctx?.formId && ctx.version
      ? `/api/f/${ctx.formId}/choices/${encodeURIComponent(question.id)}?version=${encodeURIComponent(
          ctx.version,
        )}${path.map((v) => `&parent=${encodeURIComponent(v)}`).join("")}${
          ctx.test ? `&test=${encodeURIComponent(ctx.test)}` : ""
        }`
      : null;
  useEffect(() => {
    if (!url) return;
    let live = true;
    loadChoices(url).then(
      (choices) => live && setLoaded({ key, choices, failed: false }),
      () => live && setLoaded({ key, choices: null, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [url, key]);

  const choices: Choice[] | null = inline ?? (loaded.key === key ? loaded.choices : null);
  const loading = !locked && !typedAbove && !inline && choices === null && !loaded.failed;
  // Nothing under the pick above (Antarctica has no states): said, and
  // they can move on (HF-118).
  const emptyLevel =
    !locked && !typedAbove && path !== null && choices !== null && choices.length === 0;
  const setEmpty = ctx?.setEmpty;
  useEffect(() => {
    setEmpty?.(question.id, emptyLevel);
  }, [setEmpty, question.id, emptyLevel]);

  // A level with one choice is picked for them (and stays changeable).
  const only = choices?.length === 1 ? choices[0] : null;
  useEffect(() => {
    if (only && !pick && !preview) onChange({ value: only.value, label: only.label });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only?.value, !!pick]);

  // A value from the link (or a list changed since): the label from the
  // list, or dropped when this level doesn't have it.
  useEffect(() => {
    if (!choices || !pick || pick.notListed || preview) return;
    const found = choices.find((c) => c.value === pick.value);
    if (!found) onChange(null);
    else if (found.label !== pick.label)
      onChange({ value: found.value, label: found.label });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, pick?.value, pick?.label]);

  const note = ctx?.notes.get(question.id);
  useEffect(() => {
    if (pick && ctx) ctx.notes.delete(question.id);
  }, [pick, ctx, question.id]);

  const [typing, setTyping] = useState(!!pick?.notListed);
  const notListedLabel = `My ${levelWord(question)} isn't listed`;

  // Under a typed-in answer: only a typed answer (the engine hides this
  // level when it takes none).
  if (typedAbove) {
    return (
      <NotListedInput
        label={label}
        value={pick?.notListed ? pick.label : ""}
        placeholder={`Type your ${levelWord(question)}`}
        onChange={(text) => onChange(text ? notListed(text) : null)}
        autoFocus={autoFocus}
      />
    );
  }

  const parentWord = parent ? levelWord(parent) : "option";
  const placeholder = locked
    ? dep.lockedPlaceholder?.trim() || `Choose a ${parentWord} first`
    : question.settings.placeholder?.trim() || `Choose a ${levelWord(question)}`;

  return (
    <div className="flex max-w-(--st-tile-max) flex-col gap-2">
      <Picker
        label={label}
        locked={locked}
        loading={loading}
        failed={loaded.failed && loaded.key === key && !inline}
        choices={choices ?? []}
        chosen={pick && !pick.notListed ? pick : null}
        typing={typing}
        placeholder={placeholder}
        searchable={showsSearch(dep, choices?.length ?? 0)}
        notListedLabel={dep.notListed ? notListedLabel : null}
        where={parent && path ? answerLabel(answers[parent.id]) : null}
        noun={levelWord(question)}
        autoFocus={autoFocus}
        onPick={(c) => {
          setTyping(false);
          onChange({ value: c.value, label: c.label });
        }}
        onNotListed={() => {
          setTyping(true);
          onChange(null);
        }}
      />
      {typing && dep.notListed && !locked && (
        <NotListedInput
          label={notListedLabel}
          value={pick?.notListed ? pick.label : ""}
          placeholder={`Type your ${levelWord(question)}`}
          onChange={(text) => onChange(text ? notListed(text) : null)}
          autoFocus
        />
      )}
      {emptyLevel && (
        <p
          role="status"
          className="text-sm text-(--st-muted)"
          data-testid="dependent-empty"
        >
          {`There are no ${pluralNoun(levelWord(question), 2)} to choose for ${
            (parent && answerLabel(answers[parent.id])) || "this choice"
          }.`}
        </p>
      )}
      {note && !pick && (
        <p
          role="status"
          className="text-sm text-(--st-muted)"
          data-testid="dependent-cleared"
        >
          {note}
        </p>
      )}
      {/* The GeoNames licence asks for credit: on every Places question,
          white-label forms included. */}
      {places && (
        <p className="text-xs text-(--st-muted)">
          <a
            href={GEONAMES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
            data-testid="geonames-credit"
          >
            {GEONAMES_CREDIT}
          </a>
        </p>
      )}
    </div>
  );
}

const notListed = (text: string): ChoicePick => ({
  value: text.slice(0, NOT_LISTED_MAX),
  label: text.slice(0, NOT_LISTED_MAX),
  notListed: true,
});

const answerLabel = (a: unknown) => (isChoicePick(a) ? a.label : null);

function NotListedInput({
  label,
  value,
  placeholder,
  onChange,
  autoFocus,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (text: string) => void;
  autoFocus: boolean;
}) {
  return (
    <input
      type="text"
      aria-label={label}
      autoFocus={autoFocus}
      maxLength={NOT_LISTED_MAX}
      defaultValue={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.trim())}
      className="h-(--st-btn-h) w-full max-w-(--st-tile-max) rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field) px-3.5 text-(length:--st-tile) text-(--st-text) outline-none focus:border-(--st-primary)"
    />
  );
}

function Picker({
  label,
  locked,
  loading,
  failed,
  choices,
  chosen,
  typing,
  placeholder,
  searchable,
  notListedLabel,
  where,
  noun,
  autoFocus,
  onPick,
  onNotListed,
}: {
  label: string;
  locked: boolean;
  loading: boolean;
  failed: boolean;
  choices: Choice[];
  chosen: ChoicePick | null;
  typing: boolean;
  placeholder: string;
  searchable: boolean;
  notListedLabel: string | null;
  where: string | null;
  noun: string;
  autoFocus: boolean;
  onPick: (c: Choice) => void;
  onNotListed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const matching = filter
    ? choices.filter((c) => matchesSearch(c.label, filter))
    : choices;
  // Long levels draw the first 300 and the search box finds the rest
  // (with no search box, everything is drawn).
  const visible = searchable ? matching.slice(0, 300) : matching;
  const hiddenCount = matching.length - visible.length;
  const rows = notListedLabel ? visible.length + 1 : visible.length;

  function choose(i: number) {
    if (i === visible.length && notListedLabel) onNotListed();
    else if (visible[i]) onPick(visible[i]);
    setOpen(false);
    setFilter("");
    triggerRef.current?.focus();
  }

  const shown = chosen?.label ?? (typing && notListedLabel ? notListedLabel : null);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        autoFocus={autoFocus && !locked}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-disabled={locked || undefined}
        aria-controls={open ? listId : undefined}
        aria-label={shown ? `${label}: ${shown}` : `${label}: ${placeholder}`}
        data-testid="dependent-trigger"
        onClick={() => {
          if (locked) return;
          setOpen((o) => !o);
          setActive(
            Math.max(
              0,
              choices.findIndex((c) => c.value === chosen?.value),
            ),
          );
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open && !locked) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "flex h-(--st-btn-h) w-full items-center gap-2.5 rounded-(--st-tile-br) border bg-(--st-field) px-3.5 text-left text-(length:--st-tile)",
          open ? "border-(--st-primary)" : "border-(--st-line)",
          shown ? "text-(--st-text)" : "text-(--st-muted)",
          locked && "cursor-not-allowed opacity-60",
        )}
      >
        <span className="flex-1 truncate">{shown ?? placeholder}</span>
        {loading ? (
          <Loader2 aria-hidden className="size-[18px] animate-spin text-(--st-muted)" />
        ) : (
          <ChevronDown aria-hidden className="size-[18px] text-(--st-text)" />
        )}
      </button>
      {failed && (
        <p className="mt-1.5 text-sm text-(--st-muted)">
          Couldn&apos;t load the choices. Check your connection and try again.
        </p>
      )}
      {open && (
        <div className="mt-1.5 overflow-hidden rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field-solid)">
          {searchable && (
            <label className="flex items-center gap-2 border-b border-(--st-line) px-3.5 py-2.5 text-sm text-(--st-muted)">
              <Search aria-hidden className="size-[15px]" />
              <input
                autoFocus
                value={filter}
                placeholder={`Search ${choices.length.toLocaleString()} ${pluralNoun(noun, choices.length)}`}
                aria-label={`Search ${noun}`}
                aria-controls={listId}
                aria-activedescendant={active < rows ? `${listId}-${active}` : undefined}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setActive(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActive((i) => Math.min(rows - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    choose(active);
                  } else if (e.key === "Escape") {
                    e.stopPropagation();
                    setOpen(false);
                    triggerRef.current?.focus();
                  }
                }}
                className="min-w-0 flex-1 bg-transparent text-(--st-text) outline-none"
              />
            </label>
          )}
          {filter && (
            <p className="px-3.5 pt-2 text-xs text-(--st-muted)" aria-live="polite">
              {matching.length.toLocaleString()} {pluralNoun(noun, matching.length)}
              {where ? ` in ${where}` : ""}
            </p>
          )}
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            className="max-h-72 overflow-y-auto py-1"
          >
            {visible.map((c, i) => (
              <li
                key={c.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={c.value === chosen?.value}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className={cn(
                  "cursor-pointer px-3.5 py-2 text-(length:--st-tile) text-(--st-text)",
                  i === active && "bg-(--st-line)",
                )}
              >
                {c.label}
              </li>
            ))}
            {hiddenCount > 0 && (
              <li role="presentation" className="px-3.5 py-2 text-sm text-(--st-muted)">
                Type to find the other {hiddenCount.toLocaleString()}
              </li>
            )}
            {notListedLabel && (
              <li
                id={`${listId}-${visible.length}`}
                role="option"
                aria-selected={typing}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(visible.length)}
                className={cn(
                  "cursor-pointer border-t border-(--st-line) px-3.5 py-2 text-(length:--st-tile) text-(--st-muted)",
                  active === visible.length && "bg-(--st-line)",
                )}
              >
                {notListedLabel}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function pluralNoun(word: string, n: number) {
  if (n === 1) return word;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/.test(word)) return `${word}es`;
  return `${word}s`;
}
