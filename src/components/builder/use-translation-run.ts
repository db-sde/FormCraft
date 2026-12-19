"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  pendingMachineLines,
  rowKey,
  translationUnits,
  withDraftTranslation,
  type TranslationRow,
} from "@/domains/forms/translation-units";
import { languageLabel } from "@/domains/forms/i18n";
import type {
  JobView,
  TranslationOptions,
  TranslationState,
} from "@/domains/translation/jobs";
import {
  cancelTranslationAction,
  loadTranslationStateAction,
  runTranslationBatchAction,
  startTranslationAction,
} from "@/app/(form)/forms/[id]/translation-actions";
import { toast } from "@/lib/toast";

export type TranslationRun = {
  /** Null until loaded (the Languages view asks for it). */
  state: TranslationState | null;
  aiReady: boolean;
  rows: Map<string, TranslationRow>;
  job: JobView | null;
  running: boolean;
  load: () => Promise<void>;
  start: (langs: string[], options: TranslationOptions) => Promise<string | null>;
  resume: () => void;
  cancel: () => Promise<void>;
  /** A line saved by hand or retranslated: on record, and in the draft. */
  putRow: (row: TranslationRow) => void;
  dropRow: (lang: string, key: string) => void;
  dropLanguage: (lang: string) => void;
  /** Reads the workspace's credits again, after AI work spent some. */
  refreshCredits: () => Promise<void>;
};

function stoppedMessage(job: JobView): string {
  const done = `${job.done} of ${job.total} lines done.`;
  if (job.stopReason === "credits") return `Stopped: out of credits. ${done}`;
  return `Translation stopped: the AI couldn't finish. ${done} Translate again for the rest.`;
}

/**
 * The AI translation run (P2 spec 10), kept by the builder rather than the
 * Languages view, so it carries on when the dialog closes or the owner
 * moves to another question. Lines come back batch by batch and go into
 * the draft (autosave stores them; Publish puts them live).
 */
export function useTranslationRun(
  formId: string,
  setSchema: (update: (s: FormSchemaV1) => FormSchemaV1) => void,
  /** The form offers other languages. */
  hasLanguages: boolean,
): TranslationRun {
  const [state, setState] = useState<TranslationState | null>(null);
  const [aiReady, setAiReady] = useState(false);
  const [rows, setRows] = useState<Map<string, TranslationRow>>(new Map());
  const [job, setJob] = useState<JobView | null>(null);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const emailRef = useRef<TranslationState["email"]>(null);

  /** Machine lines the draft doesn't have yet go in. */
  const applyRows = useCallback(
    (list: TranslationRow[]) => {
      if (list.length === 0) return;
      setSchema((s) => {
        const pending = pendingMachineLines(
          s,
          translationUnits(s, emailRef.current),
          list,
        );
        if (pending.length === 0) return s;
        const next = { ...s.translations } as NonNullable<FormSchemaV1["translations"]>;
        for (const line of pending) {
          const lang = line.lang as keyof typeof next;
          next[lang] = withDraftTranslation(next[lang], line.key, line.text);
        }
        return { ...s, translations: next };
      });
    },
    [setSchema],
  );

  const mergeRows = useCallback(
    (list: TranslationRow[]) => {
      if (list.length === 0) return;
      setRows((m) => {
        const next = new Map(m);
        for (const row of list) next.set(rowKey(row.lang, row.key), row);
        return next;
      });
      applyRows(list);
    },
    [applyRows],
  );

  // The balance shown drops as soon as AI work spends it (bug list
  // HF-31), not only when the Languages view next loads.
  const refreshCredits = useCallback(async () => {
    const result = await loadTranslationStateAction(formId).catch(() => null);
    if (!result?.ok) return;
    setState((s) => (s ? { ...s, credits: result.state.credits } : result.state));
  }, [formId]);

  const loop = useCallback(
    async (first: JobView) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setRunning(true);
      let current = first;
      try {
        while (current.status === "queued" || current.status === "running") {
          const result = await runTranslationBatchAction(formId, current.id).catch(
            () => null,
          );
          if (!result) {
            // A dropped connection: the run is still there; try again soon.
            await new Promise((r) => setTimeout(r, 3000));
            continue;
          }
          if (!result.ok) {
            toast.error(result.message);
            break;
          }
          mergeRows(result.rows);
          current = result.job;
          setJob(current);
          // Another tab has this batch: wait for it.
          if (result.rows.length === 0 && current.busy)
            await new Promise((r) => setTimeout(r, 3000));
        }
        if (current.status === "done") {
          const langs = current.langs
            .map((l) => languageLabel(l).split(" · ")[0])
            .join(", ");
          toast.success(`${langs} translated`, {
            description: `${current.total} lines · ${current.creditsUsed} credit${current.creditsUsed === 1 ? "" : "s"}. Check them, then publish.`,
          });
        } else if (current.status === "failed") {
          toast.error(stoppedMessage(current));
        }
      } finally {
        runningRef.current = false;
        setRunning(false);
        void refreshCredits();
      }
    },
    [formId, mergeRows, refreshCredits],
  );

  const load = useCallback(async () => {
    const result = await loadTranslationStateAction(formId).catch(() => null);
    if (!result?.ok) return;
    emailRef.current = result.state.email;
    setState(result.state);
    setAiReady(result.aiReady);
    setRows(new Map(result.state.rows.map((r) => [rowKey(r.lang, r.key), r])));
    applyRows(result.state.rows);
    setJob((j) => (runningRef.current ? j : result.state.job));
  }, [formId, applyRows]);

  // A form with other languages: lines from a run that finished while
  // the builder was closed come into the draft now.
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (!hasLanguages || loadedOnce.current) return;
    loadedOnce.current = true;
    void load();
  }, [hasLanguages, load]);

  const start = useCallback(
    async (langs: string[], options: TranslationOptions) => {
      const result = await startTranslationAction(formId, { langs, options }).catch(
        () => null,
      );
      if (!result) return "Couldn't start. Check your connection and try again.";
      if (!result.ok) return result.message;
      setJob(result.job);
      void loop(result.job);
      return null;
    },
    [formId, loop],
  );

  const resume = useCallback(() => {
    if (job && (job.status === "queued" || job.status === "running")) void loop(job);
  }, [job, loop]);

  const cancel = useCallback(async () => {
    if (!job) return;
    const stopped = await cancelTranslationAction(formId, job.id).catch(() => null);
    if (stopped) setJob(stopped);
  }, [formId, job]);

  const putRow = useCallback(
    (row: TranslationRow) => {
      setRows((m) => new Map(m).set(rowKey(row.lang, row.key), row));
      if (row.key.startsWith("email.") || !row.text) return;
      setSchema((s) => {
        const lang = row.lang as keyof NonNullable<FormSchemaV1["translations"]>;
        return {
          ...s,
          translations: {
            ...s.translations,
            [lang]: withDraftTranslation(s.translations?.[lang], row.key, row.text),
          },
        };
      });
    },
    [setSchema],
  );

  const dropRow = useCallback(
    (lang: string, key: string) => {
      setRows((m) => {
        const next = new Map(m);
        next.delete(rowKey(lang, key));
        return next;
      });
      if (key.startsWith("email.")) return;
      setSchema((s) => {
        const l = lang as keyof NonNullable<FormSchemaV1["translations"]>;
        return {
          ...s,
          translations: {
            ...s.translations,
            [l]: withDraftTranslation(s.translations?.[l], key, ""),
          },
        };
      });
    },
    [setSchema],
  );

  const dropLanguage = useCallback((lang: string) => {
    setRows((m) => new Map([...m].filter(([, r]) => r.lang !== lang)));
  }, []);

  return {
    refreshCredits,
    state,
    aiReady,
    rows,
    job,
    running,
    load,
    start,
    resume,
    cancel,
    putRow,
    dropRow,
    dropLanguage,
  };
}
