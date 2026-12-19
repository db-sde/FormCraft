"use client";

import { useEffect, useMemo, useState } from "react";
import { Info, Loader2, Plus, RefreshCw, Search, Sparkles, X } from "lucide-react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  LANGUAGE_CODES,
  LANGUAGES,
  languageLabel,
  type LanguageCode,
} from "@/domains/forms/i18n";
import {
  charactersOf,
  creditsFor,
  currentTranslation,
  languageCounts,
  lineStatus,
  linesToFill,
  refillLabel,
  rowKey,
  translationUnits,
  type FillMode,
  type LineStatus,
  type TranslationUnit,
} from "@/domains/forms/translation-units";
import type { GlossaryEntry, Tone } from "@/domains/translation/translate";
import {
  deleteLanguageLinesAction,
  retranslateLineAction,
  saveTranslationLineAction,
} from "@/app/(form)/forms/[id]/translation-actions";
import type { TranslationRun } from "./use-translation-run";
import { Button } from "@/components/ui/button";
import { SaveBar, useLeaveGuard } from "@/components/shared/save-bar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { toast } from "@/lib/toast";
import { cn } from "cn";

const STATUS: Record<LineStatus, { label: string; tone: ChipTone }> = {
  missing: { label: "Missing", tone: "pending" },
  machine: { label: "Machine", tone: "default" },
  edited: { label: "Edited by you", tone: "progress" },
  stale: { label: "Stale", tone: "draft" },
  look: { label: "Needs a look", tone: "failed" },
};

type Filter = "all" | LineStatus;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "missing", label: "Missing" },
  { id: "stale", label: "Stale" },
  { id: "look", label: "Needs a look" },
  { id: "edited", label: "Edited by you" },
];

const GLOSSARY_MAX = 50;

/**
 * The builder's Languages view (PRD P2.21, P2 spec 10): the language the
 * form is written in and the others it offers; "Translate with AI" for
 * the lines still to do; and a review table of every line, with where it
 * came from. Lines edited here are locked, so a later AI run leaves them
 * alone. Translations go live when the form is published.
 */
export function TranslationsEditor({
  formId,
  schema,
  onChange,
  allowed,
  run,
  flush,
}: {
  formId: string;
  schema: FormSchemaV1;
  onChange: (patch: Partial<FormSchemaV1>) => void;
  /** The plan includes multiple languages on the live form. */
  allowed: boolean;
  run: TranslationRun;
  /** Saves the draft first: the server translates what's saved. */
  flush: () => Promise<boolean>;
}) {
  const base = (schema.languages?.default ?? "en") as LanguageCode;
  const others = (schema.languages?.others ?? []).filter(
    (l) => l !== base,
  ) as LanguageCode[];
  const [target, setTarget] = useState<LanguageCode | null>(others[0] ?? null);
  const [dialog, setDialog] = useState<LanguageCode[] | null>(null);
  const { load } = run;

  // Fresh statuses each time the view opens.
  useEffect(() => {
    void load();
  }, [load]);

  const units = useMemo(
    () => translationUnits(schema, run.state?.email ?? null),
    [schema, run.state?.email],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        others.map((l) => [l, languageCounts(schema, units, l, run.rows)]),
      ),
    [others, schema, units, run.rows],
  );
  const gaps = (l: string) =>
    counts[l] ? counts[l].missing + counts[l].stale + counts[l].look : 0;

  const setLanguages = (defaultLanguage: LanguageCode, nextOthers: LanguageCode[]) =>
    onChange({
      languages: {
        default: defaultLanguage,
        others: nextOthers.filter((l) => l !== defaultLanguage),
      },
    });

  // Removing a language is an unsaved change with the usual Save /
  // Discard bar (bug list HF-32): nothing is deleted until Save.
  const [removing, setRemoving] = useState<LanguageCode[]>([]);
  const linesIn = (code: LanguageCode) =>
    units.filter((u) =>
      currentTranslation(schema, code, u.key, run.rows.get(rowKey(code, u.key))).trim(),
    ).length;
  const toggleRemoving = (code: LanguageCode) =>
    setRemoving((r) => (r.includes(code) ? r.filter((l) => l !== code) : [...r, code]));
  const leaveGuard = useLeaveGuard(removing.length > 0);

  function saveRemovals() {
    const translations = { ...schema.translations };
    for (const code of removing) delete translations[code];
    onChange({
      languages: { default: base, others: others.filter((l) => !removing.includes(l)) },
      translations,
    });
    for (const code of removing) {
      run.dropLanguage(code);
      void deleteLanguageLinesAction(formId, code);
    }
    if (target && removing.includes(target)) setTarget(null);
    setRemoving([]);
  }

  const job = run.job;
  const jobOpen = job && (job.status === "queued" || job.status === "running");

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-5 px-9 pt-8 pb-16">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-[40px] leading-none font-bold tracking-[-0.015em]">
            Languages
          </h1>
          <p className="text-muted-foreground mt-2.5 max-w-[640px] text-[15px] leading-[1.55]">
            Offer the form in more than one language. People pick one at the top of the
            form (or their browser&apos;s language is used); their answers, logic and your
            reports stay in one place. Translations go live when you publish.
          </p>
          {!allowed && (
            <p className="mt-2 text-[13.5px] text-[var(--chip-draft-fg)]">
              Your plan shows the live form in its own language only. Translations you add
              here appear once your plan includes multiple languages.
            </p>
          )}
        </div>
        {run.aiReady && others.some((l) => gaps(l) > 0) && !jobOpen && (
          <Button
            variant="outline"
            onClick={() => setDialog(others.filter((l) => gaps(l) > 0))}
          >
            <Sparkles /> Translate with AI
          </Button>
        )}
      </div>

      <section aria-label="Languages" className="flex flex-col gap-2">
        <div className="border-input bg-card flex flex-wrap items-center gap-2 rounded-md border px-4 py-3">
          <span className="text-[14px] font-semibold">Written in</span>
          <Select
            value={base}
            onValueChange={(v) => setLanguages(v as LanguageCode, others)}
          >
            <SelectTrigger
              className="h-[34px] w-[200px]"
              aria-label="The form's language"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGE_CODES.map((code) => (
                <SelectItem key={code} value={code}>
                  {languageLabel(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground ms-auto text-[12.5px] font-semibold">
            Main language
          </span>
        </div>
        {others.map((code) => {
          const c = counts[code];
          if (removing.includes(code)) {
            return (
              <div
                key={code}
                className="border-input flex flex-wrap items-center gap-2 rounded-md border border-dashed px-4 py-2.5"
              >
                <span className="text-muted-foreground text-[14px] font-semibold line-through">
                  {languageLabel(code)}
                </span>
                <span className="text-muted-foreground text-[13px]">
                  Removed when you save
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ms-auto"
                  onClick={() => toggleRemoving(code)}
                >
                  Keep it
                </Button>
              </div>
            );
          }
          return (
            <div
              key={code}
              className={cn(
                "bg-card flex flex-wrap items-center gap-2 rounded-md border px-4 py-2.5",
                target === code ? "border-ink" : "border-input",
              )}
            >
              <button
                type="button"
                aria-pressed={target === code}
                onClick={() => setTarget(code)}
                className="fc-focus rounded-sm text-[14px] font-semibold"
              >
                {languageLabel(code)}
              </button>
              <span className="ms-auto flex flex-wrap items-center gap-1.5">
                {c && run.state ? (
                  <>
                    {c.missing > 0 && (
                      <StatusChip tone="draft" size="sm">
                        {c.missing} missing
                      </StatusChip>
                    )}
                    {c.stale > 0 && (
                      <StatusChip tone="changes" size="sm">
                        {c.stale} stale
                      </StatusChip>
                    )}
                    {c.look > 0 && (
                      <StatusChip tone="failed" size="sm">
                        {c.look} to check
                      </StatusChip>
                    )}
                    {gaps(code) === 0 && (
                      <StatusChip tone="live" size="sm">
                        All done
                      </StatusChip>
                    )}
                  </>
                ) : null}
                {run.aiReady && gaps(code) > 0 && !jobOpen && (
                  <Button size="sm" variant="outline" onClick={() => setDialog([code])}>
                    <Sparkles /> Translate with AI
                  </Button>
                )}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remove ${LANGUAGES[code]}`}
                  onClick={() => toggleRemoving(code)}
                >
                  <X />
                </Button>
              </span>
            </div>
          );
        })}
        <div>
          <Select
            value=""
            onValueChange={(v) => {
              setLanguages(base, [...others, v as LanguageCode]);
              setTarget(v as LanguageCode);
            }}
          >
            <SelectTrigger
              className="h-[34px] w-auto gap-1.5 text-[13px]"
              aria-label="Add a language"
              disabled={others.length >= 10}
            >
              <Plus className="size-3.5" />
              <span>Add a language</span>
            </SelectTrigger>
            {/* Popper: with nothing selected, the default placement has no
                item to line up with and lands in the window's corner. */}
            <SelectContent position="popper" align="start" className="max-h-80">
              {LANGUAGE_CODES.filter((c) => c !== base && !others.includes(c)).map(
                (code) => (
                  <SelectItem key={code} value={code}>
                    {languageLabel(code)}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>
        </div>
      </section>

      <SaveBar
        changes={removing.map((code) => {
          const n = linesIn(code);
          return n
            ? `Remove ${languageLabel(code)} and its ${n} translated line${n === 1 ? "" : "s"}`
            : `Remove ${languageLabel(code)}`;
        })}
        saving={false}
        onSave={saveRemovals}
        onDiscard={() => setRemoving([])}
      />
      {leaveGuard}

      {job && jobOpen && (
        <JobBanner run={run} onOpen={() => setDialog(job.langs as LanguageCode[])} />
      )}

      {target && others.includes(target) ? (
        <ReviewTable
          key={target}
          formId={formId}
          schema={schema}
          base={base}
          target={target}
          units={units}
          run={run}
          flush={flush}
          languages={others}
          onTarget={setTarget}
        />
      ) : (
        <p className="text-muted-foreground text-sm">
          {others.length
            ? "Pick a language to review."
            : "Add a language to start translating."}
        </p>
      )}

      {dialog && (
        <TranslateDialog
          schema={schema}
          units={units}
          languages={others}
          initial={dialog}
          run={run}
          flush={flush}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function JobBanner({ run, onOpen }: { run: TranslationRun; onOpen: () => void }) {
  const job = run.job!;
  const paused = !run.running && !job.busy;
  return (
    <div
      role="status"
      className="border-input bg-card flex flex-wrap items-center gap-3 rounded-md border px-4 py-3 text-[13.5px]"
    >
      {paused ? (
        <span>
          A translation stopped part-way when the builder closed: {job.done} of{" "}
          {job.total} lines done.
        </span>
      ) : (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span>
            Translating ·{" "}
            {job.langs
              .map(
                (l) =>
                  `${LANGUAGES[l as LanguageCode] ?? l} ${job.perLang[l]?.done ?? 0} of ${job.perLang[l]?.total ?? 0}`,
              )
              .join(" · ")}
          </span>
        </>
      )}
      <span className="ms-auto flex gap-2">
        {paused ? (
          <Button size="sm" onClick={run.resume}>
            Carry on
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={onOpen}>
            Details
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => void run.cancel()}>
          Stop
        </Button>
      </span>
    </div>
  );
}

// --- the dialog (screen tr-01) -------------------------------------------------

function TranslateDialog({
  schema,
  units,
  languages,
  initial,
  run,
  flush,
  onClose,
}: {
  schema: FormSchemaV1;
  units: TranslationUnit[];
  languages: LanguageCode[];
  initial: LanguageCode[];
  run: TranslationRun;
  flush: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set(initial));
  const [fill, setFill] = useState<FillMode>("gaps");
  const [tone, setTone] = useState<Tone>(run.state?.options.tone ?? "match");
  const [glossary, setGlossary] = useState<GlossaryEntry[]>(
    run.state?.options.glossary.length
      ? run.state.options.glossary
      : [{ term: "", say: "" }],
  );
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const job = run.job;
  const started = job && (job.status === "queued" || job.status === "running");

  const plan = languages.map((lang) => {
    const lines = linesToFill(schema, units, lang, run.rows, fill);
    const characters = charactersOf(lines);
    return { lang, lines: lines.length, characters, credits: creditsFor(characters) };
  });
  const total = plan.filter((p) => picked.has(p.lang)).reduce((s, p) => s + p.credits, 0);
  const lines = plan.filter((p) => picked.has(p.lang)).reduce((s, p) => s + p.lines, 0);
  const credits = run.state?.credits;
  const short = credits && credits.left !== null && credits.left < total;

  async function translate() {
    setError(null);
    setStarting(true);
    try {
      if (!(await flush())) {
        setError(
          "Your latest changes aren't saved yet. Fix what the builder flags, then try again.",
        );
        return;
      }
      const problem = await run.start([...picked], {
        tone,
        fill,
        glossary: glossary
          .map((g) => ({ term: g.term.trim(), say: g.say.trim() }))
          .filter((g) => g.term),
      });
      if (problem) setError(problem);
    } finally {
      setStarting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4" aria-hidden /> Translate with AI
          </DialogTitle>
        </DialogHeader>

        {started ? (
          <div className="flex flex-col gap-3">
            {job.langs.map((l) => {
              const p = job.perLang[l] ?? { done: 0, total: 0 };
              return (
                <div key={l} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[13.5px] font-semibold">
                    <span>{languageLabel(l)}</span>
                    <span className="text-muted-foreground">
                      {p.done} of {p.total} lines
                    </span>
                  </div>
                  <div className="bg-muted h-2 overflow-hidden rounded-full">
                    <div
                      className="bg-primary h-full transition-[width]"
                      style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
            <p className="text-muted-foreground text-[13px]">
              You can close this: it carries on while the builder is open, and the lines
              appear in the review as they come in.
            </p>
            <DialogFooter>
              <Button variant="ghost" onClick={() => void run.cancel()}>
                Stop
              </Button>
              <Button onClick={onClose}>Close</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-[13px] font-semibold">Languages</legend>
              {plan.map((p) => (
                <label
                  key={p.lang}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5",
                    picked.has(p.lang)
                      ? "border-ink bg-[var(--chip-progress-bg)]"
                      : "border-input",
                  )}
                >
                  <Checkbox
                    checked={picked.has(p.lang)}
                    disabled={p.lines === 0}
                    onCheckedChange={(on) =>
                      setPicked((s) => {
                        const next = new Set(s);
                        if (on) next.add(p.lang);
                        else next.delete(p.lang);
                        return next;
                      })
                    }
                    aria-label={languageLabel(p.lang)}
                  />
                  <span className="text-[14px] font-semibold">
                    {languageLabel(p.lang)}
                  </span>
                  <span className="text-muted-foreground ms-auto text-[12.5px]">
                    {p.lines
                      ? `${p.lines} line${p.lines === 1 ? "" : "s"} · ${p.characters.toLocaleString("en-IN")} characters`
                      : "Nothing to do"}
                  </span>
                  <span className="w-[72px] text-end text-[13px] font-semibold">
                    {p.credits} credit{p.credits === 1 ? "" : "s"}
                  </span>
                </label>
              ))}
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                What to fill
                <Select value={fill} onValueChange={(v) => setFill(v as FillMode)}>
                  <SelectTrigger aria-label="What to fill">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gaps">Only missing and stale lines</SelectItem>
                    <SelectItem value="all">Everything except lines I edited</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                Tone
                <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
                  <SelectTrigger aria-label="Tone">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="match">Match the original</SelectItem>
                    <SelectItem value="formal">Formal</SelectItem>
                    <SelectItem value="friendly">Friendly</SelectItem>
                  </SelectContent>
                </Select>
                {(picked.has("hi") || picked.has("mr")) && (
                  <span className="text-muted-foreground text-[12px] font-normal">
                    Formal uses आप in Hindi and आपण in Marathi
                  </span>
                )}
              </label>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-[13px] font-semibold">
                Glossary · {glossary.filter((g) => g.term.trim()).length} of{" "}
                {GLOSSARY_MAX}
              </legend>
              {glossary.map((g, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2"
                >
                  <input
                    aria-label={`Glossary term ${i + 1}`}
                    value={g.term}
                    maxLength={100}
                    placeholder="A name or term"
                    onChange={(e) =>
                      setGlossary((list) =>
                        list.map((x, j) =>
                          j === i ? { ...x, term: e.target.value } : x,
                        ),
                      )
                    }
                    className="border-input bg-field h-[34px] rounded-sm border px-2 text-[13.5px]"
                  />
                  <span aria-hidden className="text-muted-foreground">
                    ›
                  </span>
                  <input
                    aria-label={`How to say term ${i + 1}`}
                    value={g.say}
                    maxLength={100}
                    placeholder="Keep as is"
                    onChange={(e) =>
                      setGlossary((list) =>
                        list.map((x, j) => (j === i ? { ...x, say: e.target.value } : x)),
                      )
                    }
                    className="border-input bg-field h-[34px] rounded-sm border px-2 text-[13.5px]"
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove term ${i + 1}`}
                    onClick={() => setGlossary((list) => list.filter((_, j) => j !== i))}
                  >
                    <X />
                  </Button>
                </div>
              ))}
              {glossary.length < GLOSSARY_MAX && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-fit"
                  onClick={() => setGlossary((list) => [...list, { term: "", say: "" }])}
                >
                  <Plus /> Add a term
                </Button>
              )}
            </fieldset>

            <p className="bg-muted text-muted-foreground flex gap-2 rounded-md px-3 py-2.5 text-[12.5px]">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                Text like <code>{"{{name}}"}</code>, links and prices stay exactly as they
                are. Lines you edited by hand are never changed. Only the form&apos;s text
                is sent to the AI, never anyone&apos;s answers.
              </span>
            </p>

            {(error || short) && (
              <p role="alert" className="text-destructive text-[13px]">
                {error ??
                  `You need ${total} credits and have ${credits!.left}. Credits refill on ${refillLabel(credits!.refillsOn)}.`}
              </p>
            )}

            <DialogFooter className="items-center sm:justify-between">
              <span className="text-muted-foreground text-[12.5px]">
                {credits ? (
                  credits.left === null ? (
                    "No monthly limit on AI credits"
                  ) : (
                    <>
                      <strong className="text-foreground font-semibold">
                        {credits.left.toLocaleString("en-IN")} credits
                      </strong>{" "}
                      left this month · refills on {refillLabel(credits.refillsOn)}
                    </>
                  )
                ) : null}
              </span>
              <span className="flex gap-2">
                <Button variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  onClick={() => void translate()}
                  disabled={starting || lines === 0 || !!short}
                >
                  {starting ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  Translate · {total} credit{total === 1 ? "" : "s"}
                </Button>
              </span>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// --- the review table (screen tr-02) -------------------------------------------

function ReviewTable({
  formId,
  schema,
  base,
  target,
  units,
  run,
  flush,
  languages,
  onTarget,
}: {
  formId: string;
  schema: FormSchemaV1;
  base: LanguageCode;
  target: LanguageCode;
  units: TranslationUnit[];
  run: TranslationRun;
  flush: () => Promise<boolean>;
  languages: LanguageCode[];
  onTarget: (l: LanguageCode) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const lines = units.map((unit) => {
    const row = run.rows.get(rowKey(target, unit.key));
    const value = currentTranslation(schema, target, unit.key, row);
    return { unit, row, value, status: lineStatus(unit, value, row) };
  });
  const count = (f: Filter) =>
    f === "all" ? lines.length : lines.filter((l) => l.status === f).length;
  const q = query.trim().toLowerCase();
  const shown = lines.filter(
    (l) =>
      (filter === "all" || l.status === filter) &&
      (!q || l.unit.text.toLowerCase().includes(q) || l.value.toLowerCase().includes(q)),
  );

  // A line is kept against the question text as saved. If the form's
  // own changes can't be saved yet, the line would be recorded against
  // the old text and show "Stale" at once (bug list HF-32): say so.
  async function formSaved(): Promise<boolean> {
    if (await flush()) return true;
    toast.error(
      "Your form has changes that can't be saved yet. Fix them, then try again.",
    );
    return false;
  }

  async function save(key: string, text: string) {
    setBusy(key);
    try {
      if (!(await formSaved())) return;
      const result = await saveTranslationLineAction(formId, target, key, text);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (result.row) run.putRow(result.row);
      else run.dropRow(target, key);
      setEditing(null);
    } catch {
      toast.error("Couldn't save that line. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function retranslate(key: string) {
    setBusy(key);
    try {
      if (!(await formSaved())) return;
      const result = await retranslateLineAction(formId, target, key);
      if (!result.ok) toast.error(result.message);
      else if (result.row) run.putRow(result.row);
      void run.refreshCredits();
    } catch {
      toast.error("Couldn't retranslate that line. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-label={`${LANGUAGES[target]} translation`}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-heading text-[24px] font-bold">
          Review: {languageLabel(target)}
        </h2>
        {languages.length > 1 && (
          <div
            className="bg-muted ms-auto flex rounded-full p-1"
            role="group"
            aria-label="Language to review"
          >
            {languages.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === target}
                onClick={() => onTarget(l)}
                className={cn(
                  "fc-focus rounded-full px-3 py-1 text-[12.5px] font-semibold",
                  l === target ? "bg-primary text-primary-foreground" : "",
                )}
              >
                {LANGUAGES[l]}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div
          className="bg-muted flex flex-wrap rounded-full p-1"
          role="group"
          aria-label="Show"
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "fc-focus rounded-full px-3 py-1 text-[12.5px] font-semibold",
                filter === f.id ? "bg-primary text-primary-foreground" : "",
              )}
            >
              {f.label} {count(f.id)}
            </button>
          ))}
        </div>
        <label className="border-input bg-field ms-auto flex h-[34px] items-center gap-2 rounded-sm border px-2.5">
          <Search className="text-muted-foreground size-3.5" aria-hidden />
          <input
            aria-label="Search lines"
            placeholder="Search lines"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-[200px] bg-transparent text-[13.5px] outline-none"
          />
        </label>
      </div>

      <div role="table" aria-label="Lines" className="flex flex-col">
        <div
          role="row"
          className="text-muted-foreground border-input hidden grid-cols-[150px_minmax(0,1fr)_minmax(0,1.2fr)_120px_40px] gap-3 border-b px-3 pb-2 text-[11px] font-bold tracking-[0.1em] uppercase md:grid"
        >
          <span role="columnheader">Where</span>
          <span role="columnheader">{LANGUAGES[base]}</span>
          <span role="columnheader">{LANGUAGES[target]}</span>
          <span role="columnheader">Status</span>
          <span role="columnheader" className="sr-only">
            Retranslate
          </span>
        </div>
        {shown.map(({ unit, row, value, status }) => {
          const isEditing = editing?.key === unit.key;
          return (
            <div
              key={unit.key}
              role="row"
              data-key={unit.key}
              className={cn(
                "border-input grid gap-2 border-b px-3 py-3 md:grid-cols-[150px_minmax(0,1fr)_minmax(0,1.2fr)_120px_40px] md:gap-3",
                (status === "stale" || status === "look") &&
                  "bg-[var(--chip-draft-bg)]/40",
              )}
            >
              <span role="cell" className="text-muted-foreground text-[12.5px]">
                {unit.group} · {unit.label}
              </span>
              <span
                role="cell"
                className="text-[13.5px] leading-snug whitespace-pre-wrap"
              >
                {unit.text}
                {status === "stale" && row && (
                  <span className="text-muted-foreground mt-1 block text-[12px]">
                    Was: {row.source_text}
                  </span>
                )}
              </span>
              <span role="cell" className="flex flex-col gap-1.5">
                {isEditing ? (
                  <>
                    <textarea
                      aria-label={`${unit.group} ${unit.label.toLowerCase()} in ${LANGUAGES[target]}`}
                      dir="auto"
                      autoFocus
                      rows={unit.kind === "long" ? 3 : 1}
                      value={editing.text}
                      maxLength={unit.hard}
                      onChange={(e) =>
                        setEditing({ key: unit.key, text: e.target.value })
                      }
                      className="border-ink bg-field rounded-sm border px-2 py-1.5 text-[13.5px]"
                    />
                    <span className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy === unit.key}
                        onClick={() => void save(unit.key, editing.text)}
                      >
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </span>
                  </>
                ) : (
                  <button
                    type="button"
                    dir="auto"
                    aria-label={`Edit the ${LANGUAGES[target]} for ${unit.group} ${unit.label.toLowerCase()}`}
                    onClick={() =>
                      setEditing({ key: unit.key, text: value || row?.text || "" })
                    }
                    className="fc-focus hover:bg-hover-wash -mx-1 rounded-sm px-1 py-0.5 text-start text-[13.5px] leading-snug whitespace-pre-wrap"
                  >
                    {value || (
                      <span className="text-muted-foreground italic">
                        Not translated: shows in {LANGUAGES[base]}
                      </span>
                    )}
                  </button>
                )}
                {status === "look" && row?.look_reason && (
                  <span className="text-destructive text-[12px]">{row.look_reason}</span>
                )}
              </span>
              <span role="cell">
                <StatusChip tone={STATUS[status].tone} size="sm">
                  {STATUS[status].label}
                </StatusChip>
              </span>
              <span role="cell">
                {run.aiReady && (
                  <Button
                    size="icon-sm"
                    variant="outline"
                    title="Retranslate this line · 1 credit"
                    aria-label={`Retranslate ${unit.group} ${unit.label.toLowerCase()} (1 credit)`}
                    disabled={busy === unit.key}
                    onClick={() => void retranslate(unit.key)}
                  >
                    {busy === unit.key ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <RefreshCw />
                    )}
                  </Button>
                )}
              </span>
            </div>
          );
        })}
        {shown.length === 0 && (
          <p className="text-muted-foreground px-3 py-6 text-[13.5px]">No lines here.</p>
        )}
      </div>
      <p className="text-muted-foreground flex items-center gap-1.5 text-[12.5px]">
        <Info className="size-3.5" aria-hidden />
        Click a translation to edit it. Edited lines are locked, so later AI runs leave
        them alone. Retranslating one line costs 1 credit.
      </p>
    </section>
  );
}
