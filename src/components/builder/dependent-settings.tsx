"use client";

import { useEffect, useState } from "react";
import { builderListsAction, levelLabelsAction } from "@/app/(dashboard)/lists/actions";
import { cn } from "@/lib/utils";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { ListSummary } from "@/domains/choice-lists/manage";
import {
  parentCandidates,
  withDependent,
  type ChainSource,
} from "@/domains/choice-lists/builder";
import { placesLevelNames, placesOptionsOf } from "@/domains/choice-lists/model";
import type {
  DependentV1,
  FormSchemaV1,
  PlacesOptionsV1,
  QuestionV1,
} from "@/domains/forms/schema/v1";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PANEL_INPUT, PanelField, PanelNote, SectionHead, SwitchRow } from "./panel-ui";
import { DependentChainDialog } from "./dependent-chain-dialog";

/**
 * The builder's side of dependent dropdowns (P3 spec 57): the
 * workspace's lists, loaded once a page, and the "Choices depend on"
 * section of a dropdown's settings.
 */

let cached: Promise<ListSummary[]> | null = null;

export function useWorkspaceLists(): ListSummary[] | null {
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  useEffect(() => {
    let live = true;
    cached ??= builderListsAction().catch(() => {
      cached = null;
      return [];
    });
    cached.then((l) => live && setLists(l));
    return () => {
      live = false;
    };
  }, []);
  return lists;
}

/** After a list is made in the builder, the next read fetches again. */
export function forgetWorkspaceLists() {
  cached = null;
}

export function ChainDialogLoader({
  sheetAllowed,
  onCreate,
  onClose,
}: {
  sheetAllowed: boolean;
  onCreate: (chain: ChainSource) => void;
  onClose: () => void;
}) {
  const lists = useWorkspaceLists();
  if (!lists) return null;
  return (
    <DependentChainDialog
      lists={lists}
      sheetAllowed={sheetAllowed}
      onCreate={(chain) => {
        forgetWorkspaceLists();
        onCreate(chain);
      }}
      onClose={onClose}
    />
  );
}

type Dropdown = Extract<QuestionV1, { type: "dropdown" }>;

type SourceRef = { source: "list" | "places"; listId?: string };
const sameSource = (d: DependentV1 | undefined, ref: SourceRef) =>
  !!d && d.source === ref.source && d.listId === ref.listId;

/** The spec's "Next free level": one below the deepest level of this
 * source on earlier questions. */
function nextFreeLevel(questions: QuestionV1[], id: string, ref: SourceRef, max: number) {
  const at = questions.findIndex((q) => q.id === id);
  const used = questions
    .slice(0, Math.max(0, at))
    .map((q) => (q.type === "dropdown" ? q.settings.dependent : undefined))
    .filter((d) => sameSource(d, ref))
    .map((d) => d!.level);
  return Math.min(max, used.length ? Math.max(...used) + 1 : 1);
}

function levelAbove(questions: QuestionV1[], id: string, ref: SourceRef, level: number) {
  const at = questions.findIndex((q) => q.id === id);
  return questions
    .slice(0, Math.max(0, at))
    .filter(
      (q) =>
        q.type === "dropdown" &&
        sameSource(q.settings.dependent, ref) &&
        q.settings.dependent!.level === level - 1,
    )
    .at(-1)?.id;
}

const select =
  "border-input bg-background h-[38px] w-full rounded-md border px-2 text-sm";

/** "Choices depend on" (P3 spec 57) for a dropdown: its own options, a
 * list's level, or a Places level, and what goes with them. */
export function DependentSettings({
  question,
  questions,
  onChange,
}: {
  question: Dropdown;
  questions: QuestionV1[];
  onChange: (next: QuestionV1) => void;
}) {
  const lists = useWorkspaceLists();
  const dep = question.settings.dependent;
  const set = (next: DependentV1 | null) => onChange(withDependent(question, next));
  const patch = (fields: Partial<DependentV1>) => dep && set({ ...dep, ...fields });
  const list =
    dep?.source === "list"
      ? lists?.find((l) => l.id === dep.listId || l.copiedFrom === dep.listId)
      : null;
  const levels =
    dep?.source === "places"
      ? placesLevelNames(placesOptionsOf({ questions }, question.id))
      : (list?.levels ?? []);
  const parents = dep ? parentCandidates({ questions }, question, dep) : [];
  const levelName = levels[(dep?.level ?? 1) - 1] ?? `level ${dep?.level ?? 1}`;
  const parentName = levels[(dep?.level ?? 2) - 2] ?? "the level above";
  const sourceKey = !dep
    ? "own"
    : dep.source === "places"
      ? "places"
      : `list:${dep.listId}`;

  return (
    <>
      <SectionHead>Choices depend on</SectionHead>
      <PanelField label="Source">
        <select
          aria-label="Choices come from"
          className={select}
          value={sourceKey}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "own") return set(null);
            if (v === "places") {
              const level = nextFreeLevel(
                questions,
                question.id,
                { source: "places" },
                3,
              );
              return set(
                level === 1
                  ? { source: "places", level: 1, places: { cities: 15000 } }
                  : {
                      source: "places",
                      level,
                      parentQuestionId: levelAbove(
                        questions,
                        question.id,
                        { source: "places" },
                        level,
                      ),
                    },
              );
            }
            const picked = { source: "list" as const, listId: v.slice(5) };
            const max = lists?.find((l) => l.id === picked.listId)?.levels.length ?? 4;
            const level = nextFreeLevel(questions, question.id, picked, max);
            set({
              ...picked,
              level,
              ...(level > 1
                ? { parentQuestionId: levelAbove(questions, question.id, picked, level) }
                : {}),
            });
          }}
        >
          <option value="own">Nothing: its own options</option>
          <option value="places">Places (country, state, city)</option>
          {(lists ?? [])
            .filter((l) => !l.copiedFrom || !lists?.some((o) => o.id === l.copiedFrom))
            .map((l) => (
              <option key={l.id} value={`list:${l.id}`}>
                {l.name}
              </option>
            ))}
          {dep?.source === "list" && !list && lists && (
            <option value={sourceKey}>A list this workspace doesn&apos;t have</option>
          )}
        </select>
      </PanelField>
      {dep && (
        <>
          <PanelField label="Level" half>
            <select
              aria-label="Level"
              className={select}
              value={dep.level}
              onChange={(e) => {
                const level = Number(e.target.value);
                const { parentQuestionId: _p, places: _pl, ...rest } = dep;
                void _p;
                void _pl;
                set({
                  ...rest,
                  level,
                  ...(level === 1 && dep.source === "places"
                    ? { places: dep.places ?? { cities: 15000 } }
                    : {}),
                });
              }}
            >
              {(levels.length ? levels : ["Level 1", "Level 2"]).map((name, i) => (
                <option key={name} value={i + 1}>
                  {i + 1} · {name}
                </option>
              ))}
            </select>
          </PanelField>
          {dep.level > 1 && (
            <PanelField label="Depends on" half>
              <select
                aria-label="Depends on"
                className={select}
                value={dep.parentQuestionId ?? ""}
                onChange={(e) => patch({ parentQuestionId: e.target.value || undefined })}
              >
                <option value="">Choose a question</option>
                {parents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {readableTitle(p.label, questions)}
                  </option>
                ))}
              </select>
            </PanelField>
          )}
          {dep.level > 1 && parents.length === 0 && (
            <PanelNote>
              Add the {parentName} question above this one first: a level can&apos;t come
              before the one it depends on.
            </PanelNote>
          )}
          {dep.level > 1 && (
            <PanelField
              label="Before they choose"
              hint="Shown while the level above is empty."
            >
              <Input
                className={PANEL_INPUT}
                maxLength={60}
                value={dep.lockedPlaceholder ?? ""}
                placeholder={`Choose a ${parentName.toLowerCase()} first`}
                onChange={(e) =>
                  patch({ lockedPlaceholder: e.target.value || undefined })
                }
              />
            </PanelField>
          )}
          <PanelField label="Search box" half>
            <select
              aria-label="Search box"
              className={select}
              value={dep.searchable ?? "auto"}
              onChange={(e) => patch({ searchable: e.target.value as "auto" })}
            >
              <option value="auto">Above 15 choices</option>
              <option value="always">Always</option>
              <option value="never">Never</option>
            </select>
          </PanelField>
          <div className="col-span-full">
            <SwitchRow
              label={`“My ${levelName.toLowerCase()} isn't listed”`}
              hint="Lets people type their own answer."
              checked={!!dep.notListed}
              onCheckedChange={(notListed) =>
                patch({ notListed: notListed || undefined })
              }
            />
          </div>
          {dep.source === "places" && dep.level === 1 && (
            <PlacesOptions dep={dep} onChange={(places) => patch({ places })} />
          )}
          {dep.source === "places" && dep.level > 1 && (
            <PanelNote>
              City size and countries are set on the Country question.
            </PanelNote>
          )}
          {dep.source === "places" ? (
            <PanelNote>
              Places data © GeoNames, CC BY 4.0. The credit shows under the question.
            </PanelNote>
          ) : list ? (
            <PanelNote>
              {list.itemCount.toLocaleString()} choices in “{list.name}”.{" "}
              <a href="/lists" target="_blank" rel="noreferrer" className="underline">
                Edit lists
              </a>
              . Anyone filling the form can see these choices.
            </PanelNote>
          ) : null}
        </>
      )}
    </>
  );
}

function PlacesOptions({
  dep,
  onChange,
}: {
  dep: DependentV1;
  onChange: (places: PlacesOptionsV1) => void;
}) {
  const places = dep.places ?? {};
  const [countries, setCountries] = useState((places.countries ?? []).join(", "));
  const [hidden, setHidden] = useState((places.hidden ?? []).join(", "));
  const [renamed, setRenamed] = useState(
    Object.entries(places.renamed ?? {})
      .map(([value, label]) => `${value} = ${label}`)
      .join("\n"),
  );
  return (
    <>
      <PanelField label="Cities" half>
        <select
          aria-label="City size"
          className={select}
          value={places.cities ?? 15000}
          onChange={(e) =>
            onChange({ ...places, cities: Number(e.target.value) as 15000 })
          }
        >
          <option value={15000}>15,000 people and up</option>
          <option value={5000}>5,000 and up</option>
          <option value={1000}>1,000 and up</option>
        </select>
      </PanelField>
      <PanelField label="Call states" half>
        <Input
          className={PANEL_INPUT}
          maxLength={40}
          value={places.regionLabel ?? ""}
          placeholder="State or region"
          onChange={(e) =>
            onChange({ ...places, regionLabel: e.target.value || undefined })
          }
        />
      </PanelField>
      <PanelField
        label="Only these countries"
        hint="Two-letter codes, such as IN, US. Empty means every country."
      >
        <Input
          className={PANEL_INPUT}
          value={countries}
          placeholder="Every country"
          onChange={(e) => setCountries(e.target.value)}
          onBlur={() => {
            const codes = [
              ...new Set(
                countries
                  .toUpperCase()
                  .split(/[\s,]+/)
                  .filter((c) => /^[A-Z]{2}$/.test(c)),
              ),
            ].slice(0, 250);
            setCountries(codes.join(", "));
            onChange({ ...places, countries: codes.length ? codes : undefined });
          }}
        />
      </PanelField>
      <PanelField
        label="Hide"
        hint="Values to leave out, such as IN.38 or 1275339, comma-separated."
      >
        <Input
          className={PANEL_INPUT}
          value={hidden}
          onChange={(e) => setHidden(e.target.value)}
          onBlur={() => {
            const values = [...new Set(hidden.split(/[\s,]+/).filter(Boolean))].slice(
              0,
              500,
            );
            setHidden(values.join(", "));
            onChange({ ...places, hidden: values.length ? values : undefined });
          }}
        />
      </PanelField>
      <PanelField
        label="Rename"
        hint="One per line: a value, “=”, then the name to show."
      >
        <Textarea
          rows={3}
          className="text-sm"
          value={renamed}
          placeholder="IN.16 = Maharashtra State"
          onChange={(e) => setRenamed(e.target.value)}
          onBlur={() => {
            const entries = renamed
              .split("\n")
              .map((line) => line.split("="))
              .filter((p) => p.length >= 2)
              .map(([v, ...rest]) => [v.trim(), rest.join("=").trim()] as const)
              .filter(([v, l]) => v && v.length <= 40 && l && l.length <= 200)
              .slice(0, 500);
            onChange({
              ...places,
              renamed: entries.length ? Object.fromEntries(entries) : undefined,
            });
          }}
        />
      </PanelField>
    </>
  );
}

/** A rule's value for a dependent level (P3 spec 57): the label, typed,
 * with suggestions, and a warning when the list no longer has it. */
export function DependentValueInput({
  schema,
  question,
  label,
  value,
  onChange,
}: {
  schema: Pick<FormSchemaV1, "questions">;
  question: Dropdown;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const dep = question.settings.dependent!;
  const [found, setFound] = useState<{
    for: string;
    labels: string[];
    exists: boolean;
  } | null>(null);
  const renamed =
    dep.source === "places"
      ? Object.values(placesOptionsOf(schema, question.id).renamed ?? {})
      : [];
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      levelLabelsAction({
        source: dep.source,
        listId: dep.listId,
        level: dep.level,
        query: value,
      }).then(
        (r) => live && setFound({ for: value, ...r }),
        () => undefined,
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [dep.source, dep.listId, dep.level, value]);
  const listId = `dep-values-${question.id}`;
  const missing =
    !!value.trim() &&
    found?.for === value &&
    !found.exists &&
    !renamed.includes(value.trim());
  return (
    <span className="flex flex-col gap-0.5">
      <Input
        aria-label={label}
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`Type a ${question.label.trim().toLowerCase() || "choice"}`}
        className={cn("h-[34px] w-44 px-2.5 text-sm", missing && "border-amber-500")}
      />
      <datalist id={listId}>
        {(found?.labels ?? []).map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      {missing && (
        <span
          className="text-[11.5px] text-amber-700"
          role="status"
          data-testid="dependent-value-missing"
        >
          “{value}” isn&apos;t in the list. This rule won&apos;t match.
        </span>
      )}
    </span>
  );
}
