"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  Lock,
  PenLine,
  Sparkles,
  SquareDashedMousePointer,
  Trash2,
  Upload,
} from "lucide-react";
import type { PDFDocumentProxy, PageViewport } from "pdfjs-dist";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  CONTACT_FIELD_LABELS,
  CONTACT_FIELDS,
  type ContactField,
  type QuestionType,
} from "@/domains/forms/schema/question-types";
import {
  autoLink,
  DRAWN_KINDS,
  fitHint,
  FONT_SIZES,
  guessReason,
  kindLabel,
  META_LABELS,
  META_SOURCES,
  questionFits,
  titleFor,
  type DrawnKind,
  type PdfField,
  type PdfLink,
  type PdfLinks,
  type PdfTemplateSettings,
  type Rect,
} from "@/domains/fillable-pdfs/fields";
import { DeliverySettings, Toggle } from "@/components/doc-templates/delivery-settings";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type MapperQuestion = {
  id: string;
  type: QuestionType;
  /** Its title as shown, with pipes in words. */
  title: string;
  /** Its title as written: what auto-link matches on. */
  writtenTitle: string;
  key: string;
  /** A choice question's options (Yes/No for yes/no). */
  options: string[];
  /** A contact question's parts, each linkable on its own (HF-104). */
  parts?: ContactField[];
};

export type MapperTemplate = {
  id: string;
  name: string;
  sourceName: string;
  pageCount: number;
  pageSizes: [number, number][];
  fields: PdfField[];
  links: PdfLinks;
  settings: PdfTemplateSettings;
  version: number;
  madeFormId: string | null;
};

const DRAWN_LABEL: Record<DrawnKind, string> = {
  text: "Text",
  checkbox: "Checkbox",
  date: "Date",
  signature: "Signature",
};

/** "Fill with" as a select value. */
function sourceValue(link: PdfLink | undefined): string {
  if (!link) return "none";
  const s = link.source;
  if (s.kind === "question") return `q:${s.questionId}${s.part ? `#${s.part}` : ""}`;
  if (s.kind === "meta") return `m:${s.key}`;
  return s.kind;
}

function newLink(value: string, field: PdfField, old?: PdfLink): PdfLink | null {
  const base = {
    fontSize: old?.fontSize ?? ("auto" as const),
    align: old?.align ?? ("left" as const),
    caps: old?.caps ?? false,
    ...(field.kind === "checkbox" ? { checkedWhen: old?.checkedWhen ?? "Yes" } : {}),
  };
  if (value === "none") return null;
  if (value === "fixed")
    return {
      ...base,
      source: {
        kind: "fixed",
        text: old?.source.kind === "fixed" ? old.source.text : "",
      },
    };
  if (value === "empty") return { ...base, source: { kind: "empty" } };
  if (value.startsWith("m:"))
    return {
      ...base,
      source: { kind: "meta", key: value.slice(2) as (typeof META_SOURCES)[number] },
    };
  const [questionId, part] = value.slice(2).split("#");
  return {
    ...base,
    source: {
      kind: "question",
      questionId,
      ...(CONTACT_FIELDS.includes(part as ContactField)
        ? { part: part as ContactField }
        : {}),
    },
  };
}

/** Loads pdf.js on first use (it's big, and only this page needs it). */
async function pdfjs() {
  const lib = await import("pdfjs-dist");
  if (!lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
  }
  return lib;
}

function newDrawnId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `d_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function PdfMapper({
  formId,
  initial,
  questions,
  schema,
  allowed,
  hasEmailQuestion,
  driveLinked,
  confirmationOn,
}: {
  formId: string;
  initial: MapperTemplate;
  questions: MapperQuestion[];
  schema: FormSchemaV1;
  allowed: boolean;
  hasEmailQuestion: boolean;
  driveLinked: boolean;
  confirmationOn: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [fields, setFields] = useState(initial.fields);
  const [links, setLinks] = useState(initial.links);
  const [settings, setSettings] = useState(initial.settings);
  const [selectedId, setSelectedId] = useState<string | null>(
    initial.fields[0]?.id ?? null,
  );
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState<"field" | "settings">("field");
  const [drawKind, setDrawKind] = useState<DrawnKind | null>(null);
  const [dirty, setDirty] = useState(false);
  const [version, setVersion] = useState(initial.version);
  const [saving, startSaving] = useTransition();
  const [making, startMaking] = useTransition();
  const [uploading, startUploading] = useTransition();
  const [previewing, setPreviewing] = useState(false);
  const [source, setSource] = useState<PDFDocumentProxy | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    doc: PDFDocumentProxy;
    url: string;
    label: string;
    log: string[];
    fileName: string;
  } | null>(null);

  const byQuestion = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const selected = fields.find((f) => f.id === selectedId) ?? null;

  /** A link that still points somewhere (a deleted question doesn't). */
  const liveLink = (id: string): PdfLink | undefined => {
    const link = links[id];
    if (link?.source.kind === "question" && !byQuestion.has(link.source.questionId))
      return undefined;
    return link;
  };
  const linked = fields.filter((f) => liveLink(f.id)).length;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const lib = await pdfjs();
        const res = await fetch(
          `/api/forms/${formId}/pdf-templates/${initial.id}/source`,
        );
        if (!res.ok) throw new Error("missing");
        const data = new Uint8Array(await res.arrayBuffer());
        const doc = await lib.getDocument({ data, enableXfa: false }).promise;
        if (!cancelled) setSource(doc);
      } catch {
        if (!cancelled)
          setLoadError("The PDF couldn't be shown. Try reloading the page.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [formId, initial.id]);

  useEffect(
    () => () => (preview ? URL.revokeObjectURL(preview.url) : undefined),
    [preview],
  );

  const change =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setter(v);
      setDirty(true);
    };
  const setLink = (fieldId: string, link: PdfLink | null) => {
    setLinks((all) => {
      const next = { ...all };
      if (link) next[fieldId] = link;
      else delete next[fieldId];
      return next;
    });
    setDirty(true);
  };
  const patchLink = (fieldId: string, patch: Partial<PdfLink>) => {
    const old = links[fieldId];
    if (old) setLink(fieldId, { ...old, ...patch });
  };

  const select = (field: PdfField) => {
    setSelectedId(field.id);
    setPage(field.page);
    setTab("field");
    setPreview(null);
  };

  const runAutoLink = () => {
    const guesses = autoLink(
      fields,
      questions.map((q) => ({
        id: q.id,
        type: q.type,
        title: q.writtenTitle,
        key: q.key,
        parts: q.parts,
      })),
      links,
    );
    const count = Object.keys(guesses).length;
    if (!count) {
      toast.info("Auto-link found nothing new to link.");
      return;
    }
    setLinks((all) => ({ ...all, ...guesses }));
    setDirty(true);
    toast.success(
      `Auto-link linked ${count} ${count === 1 ? "field" : "fields"}. Check each one.`,
    );
  };

  const addDrawn = (rect: Rect) => {
    if (!drawKind) return;
    const count = fields.filter((f) => f.drawn && f.kind === drawKind).length + 1;
    const field: PdfField = {
      id: newDrawnId(),
      pdfName: `${DRAWN_LABEL[drawKind]} ${count}`,
      kind: drawKind,
      page,
      rect,
      drawn: true,
    };
    setFields((all) => [...all, field]);
    setSelectedId(field.id);
    setTab("field");
    setDrawKind(null);
    setDirty(true);
  };

  const removeDrawn = (id: string) => {
    setFields((all) => all.filter((f) => f.id !== id));
    setLink(id, null);
    setSelectedId(null);
  };

  const save = () =>
    startSaving(async () => {
      const res = await fetch(`/api/forms/${formId}/pdf-templates/${initial.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          drawn: fields.filter((f) => f.drawn),
          links,
          settings,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
        version?: number;
      };
      if (!res.ok) {
        toast.error(body.message ?? "The PDF couldn't be saved.");
        return;
      }
      // No refresh: what's on screen is what was saved, and a refresh
      // would start the mapper again (and drop an open preview).
      setDirty(false);
      if (body.version) setVersion(body.version);
      toast.success("PDF saved.");
    });

  const runPreview = async () => {
    setPreviewing(true);
    try {
      const res = await fetch(
        `/api/forms/${formId}/pdf-templates/${initial.id}/preview`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ drawn: fields.filter((f) => f.drawn), links }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        toast.error(body.message ?? "The preview couldn't be made.");
        return;
      }
      const blob = await res.blob();
      const data = new Uint8Array(await blob.arrayBuffer());
      const lib = await pdfjs();
      const doc = await lib.getDocument({ data, enableXfa: false }).promise;
      const disposition = res.headers.get("content-disposition") ?? "";
      const fileName = decodeURIComponent(
        /filename\*=UTF-8''([^;]+)/.exec(disposition)?.[1] ?? "Preview.pdf",
      );
      setPreview({
        doc,
        url: URL.createObjectURL(blob),
        label: decodeURIComponent(res.headers.get("x-preview-with") ?? ""),
        log: decodeURIComponent(res.headers.get("x-fill-log") ?? "")
          .split("\n")
          .filter(Boolean),
        fileName,
      });
    } finally {
      setPreviewing(false);
    }
  };

  const makeForm = () =>
    startMaking(async () => {
      if (dirty) {
        toast.error("Save your changes first.");
        return;
      }
      const res = await fetch(
        `/api/forms/${formId}/pdf-templates/${initial.id}/make-form`,
        {
          method: "POST",
        },
      );
      const body = (await res.json().catch(() => ({}))) as {
        formId?: string;
        message?: string;
      };
      if (!res.ok || !body.formId) {
        toast.error(body.message ?? "The form couldn't be made.");
        return;
      }
      toast.success(
        "Made a form from this PDF. Check the question titles before you publish.",
      );
      router.push(`/forms/${body.formId}`);
    });

  const uploadVersion = (file: File) =>
    startUploading(async () => {
      const data = new FormData();
      data.set("file", file);
      data.set("id", initial.id);
      const res = await fetch(`/api/forms/${formId}/pdf-templates`, {
        method: "POST",
        body: data,
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
        added?: string[];
        removed?: string[];
      };
      if (!res.ok) {
        toast.error(body.message ?? "The PDF couldn't be uploaded.");
        return;
      }
      const parts = [
        body.added?.length ? `${body.added.length} new` : null,
        body.removed?.length ? `${body.removed.length} removed` : null,
      ].filter(Boolean);
      toast.success(
        parts.length
          ? `New version uploaded: ${parts.join(", ")} fields. Links of the others are kept.`
          : "New version uploaded. Every link is kept.",
      );
      router.refresh();
    });

  const deletePdf = () =>
    startSaving(async () => {
      if (!window.confirm(`Delete “${name}”? Documents already made stay.`)) return;
      const res = await fetch(`/api/forms/${formId}/pdf-templates/${initial.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast.error("The PDF couldn't be deleted.");
        return;
      }
      router.push(`/forms/${formId}/integrations?section=pdf`);
    });

  const pageCount = preview ? preview.doc.numPages : initial.pageCount;
  const shownDoc = preview?.doc ?? source;

  return (
    <div className="flex flex-col gap-4" data-testid="pdf-mapper">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/forms/${formId}/integrations?section=pdf`}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-4" aria-hidden /> Integrations
        </Link>
        <Input
          aria-label="PDF name"
          className="max-w-xs font-medium"
          maxLength={80}
          value={name}
          onChange={(e) => change(setName)(e.target.value)}
        />
        <span className="text-muted-foreground text-xs">
          Fillable PDF · version {version}
        </span>
        {!allowed && <PlanBadge plan="Pro" />}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={deletePdf} disabled={saving}>
            <Trash2 className="size-4" aria-hidden /> Delete
          </Button>
          <Button size="sm" onClick={save} disabled={saving || !allowed || !dirty}>
            {saving && <ButtonSpinner />} Save PDF
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_300px]">
        <FieldList
          fields={fields}
          sourceName={initial.sourceName}
          pageCount={initial.pageCount}
          selectedId={selectedId}
          onSelect={select}
          describe={(f) => describe(f, liveLink(f.id), byQuestion)}
          guessed={(f) => Boolean(liveLink(f.id)?.guessed)}
          onDraw={() => {
            setDrawKind("text");
            setPreview(null);
          }}
        />

        <section className="bg-card flex min-w-0 flex-col rounded-lg border">
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
            <span className="truncate text-sm font-medium">
              {preview ? `Preview with ${preview.label}` : initial.sourceName}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {preview ? (
                <>
                  <Button asChild variant="outline" size="sm">
                    <a href={preview.url} download={preview.fileName}>
                      <Download className="size-4" aria-hidden /> Download preview
                    </a>
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
                    Back to fields
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={runAutoLink}
                    disabled={!allowed}
                  >
                    <Sparkles className="size-4" aria-hidden /> Auto-link
                  </Button>
                  <DrawControl kind={drawKind} onKind={setDrawKind} />
                </>
              )}
            </div>
          </div>
          {preview?.log.length ? (
            <ul className="border-b bg-[var(--alert-warning-bg)] px-3 py-2 text-xs text-[var(--alert-warning-fg)]">
              {preview.log.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex items-center justify-center gap-2 border-b px-3 py-1.5 text-xs">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous page"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <span>
              Page {page + 1} of {pageCount}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next page"
              disabled={page >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
          <div className="bg-muted/40 min-h-[480px] flex-1 overflow-auto p-3">
            {loadError ? (
              <p className="text-destructive text-sm">{loadError}</p>
            ) : shownDoc ? (
              <PageView
                doc={shownDoc}
                pageIndex={Math.min(page, shownDoc.numPages - 1)}
                fields={preview ? [] : fields.filter((f) => onPage(f, page))}
                page={page}
                selectedId={selectedId}
                label={(f) => describe(f, liveLink(f.id), byQuestion)}
                state={(f) =>
                  liveLink(f.id) ? (liveLink(f.id)?.guessed ? "check" : "linked") : "none"
                }
                onSelect={select}
                drawKind={preview ? null : drawKind}
                onDraw={addDrawn}
              />
            ) : (
              <p className="text-muted-foreground text-sm">Loading the PDF…</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-sm">
              <Check className="size-4 text-[var(--success,#15803d)]" aria-hidden />
              {linked} of {fields.length} fields linked
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={runPreview}
                disabled={previewing || !allowed}
              >
                {previewing && <ButtonSpinner />} Preview with a response
              </Button>
              <Button size="sm" onClick={makeForm} disabled={making || !allowed}>
                {making ? (
                  <ButtonSpinner />
                ) : (
                  <FilePlus2 className="size-4" aria-hidden />
                )}
                Make a form from this PDF
              </Button>
            </div>
          </div>
        </section>

        <aside className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
          <div className="flex gap-1 rounded-md border p-0.5 text-sm" role="tablist">
            {(["field", "settings"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                className={cn(
                  "flex-1 rounded px-2 py-1",
                  tab === t ? "bg-muted font-medium" : "text-muted-foreground",
                )}
                onClick={() => setTab(t)}
              >
                {t === "field" ? "Field" : "Settings"}
              </button>
            ))}
          </div>
          {tab === "field" ? (
            selected ? (
              <FieldPanel
                key={selected.id}
                field={selected}
                link={liveLink(selected.id)}
                staleLink={Boolean(links[selected.id] && !liveLink(selected.id))}
                questions={questions}
                byQuestion={byQuestion}
                onLink={(value) =>
                  setLink(selected.id, newLink(value, selected, links[selected.id]))
                }
                onPatch={(patch) => patchLink(selected.id, patch)}
                onRename={(pdfName) => {
                  setFields((all) =>
                    all.map((f) => (f.id === selected.id ? { ...f, pdfName } : f)),
                  );
                  setDirty(true);
                }}
                onRemove={() => removeDrawn(selected.id)}
              />
            ) : (
              <p className="text-muted-foreground rounded-lg border p-3 text-sm">
                Pick a field in the list or on the page.
              </p>
            )
          ) : (
            <>
              <DeliverySettings
                settings={settings}
                onChange={(patch) => change(setSettings)({ ...settings, ...patch })}
                schema={schema}
                hasEmailQuestion={hasEmailQuestion}
                confirmationOn={confirmationOn}
                driveLinked={driveLinked}
                makeLabel="Fill the PDF"
              >
                <Toggle
                  label="Flatten after filling"
                  hint={
                    settings.flatten
                      ? "Fields become plain text."
                      : "The fields stay editable in the filled PDF."
                  }
                  checked={settings.flatten}
                  onChange={(flatten) => change(setSettings)({ ...settings, flatten })}
                />
              </DeliverySettings>
              <div className="bg-card flex flex-col gap-2 rounded-lg border p-3 text-sm">
                <h2 className="font-semibold">The PDF</h2>
                <p className="text-muted-foreground text-xs">
                  {initial.sourceName} · {initial.pageCount}{" "}
                  {initial.pageCount === 1 ? "page" : "pages"}. A new version keeps the
                  links of fields with the same name.
                </p>
                <label className="inline-flex">
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) uploadVersion(file);
                      e.target.value = "";
                    }}
                  />
                  <span className="hover:bg-muted inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm">
                    {uploading ? (
                      <ButtonSpinner />
                    ) : (
                      <Upload className="size-4" aria-hidden />
                    )}
                    Upload a new version
                  </span>
                </label>
                {initial.madeFormId && (
                  <Link
                    href={`/forms/${initial.madeFormId}`}
                    className="text-primary text-xs underline"
                  >
                    Open the last form made from this PDF
                  </Link>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function onPage(field: PdfField, page: number) {
  return field.page === page || Boolean(field.more?.some((b) => b.page === page));
}

/** Where a field gets its value, in a few words. */
function describe(
  field: PdfField,
  link: PdfLink | undefined,
  byQuestion: Map<string, MapperQuestion>,
): string {
  if (!link) return "Not linked";
  const s = link.source;
  if (s.kind === "question") {
    const title = byQuestion.get(s.questionId)?.title ?? "Not linked";
    return field.kind === "checkbox" && link.checkedWhen
      ? `${title} = ${link.checkedWhen}`
      : title;
  }
  if (s.kind === "meta") return META_LABELS[s.key];
  if (s.kind === "fixed") return s.text ? `“${s.text}”` : "Fixed text";
  return "Left empty";
}

function FieldList({
  fields,
  sourceName,
  pageCount,
  selectedId,
  onSelect,
  describe: label,
  guessed,
  onDraw,
}: {
  fields: PdfField[];
  sourceName: string;
  pageCount: number;
  selectedId: string | null;
  onSelect: (f: PdfField) => void;
  describe: (f: PdfField) => string;
  guessed: (f: PdfField) => boolean;
  onDraw: () => void;
}) {
  return (
    <aside className="bg-card flex max-h-[80vh] flex-col rounded-lg border">
      <div className="border-b px-3 py-2">
        <h2 className="text-sm font-semibold">Fields · {fields.length}</h2>
        <p className="text-muted-foreground truncate text-xs">{sourceName}</p>
      </div>
      <div className="flex-1 overflow-y-auto">
        {fields.length === 0 && (
          <p className="text-muted-foreground p-3 text-sm">
            No fields found. Draw boxes where the answers should go.
          </p>
        )}
        {Array.from({ length: pageCount }, (_, p) => {
          const onThis = fields.filter((f) => f.page === p);
          if (!onThis.length) return null;
          return (
            <div key={p}>
              <p className="text-muted-foreground bg-muted/50 px-3 py-1 text-xs font-medium">
                Page {p + 1} · {onThis.length} {onThis.length === 1 ? "field" : "fields"}
              </p>
              <ul>
                {onThis.map((f) => {
                  const text = label(f);
                  return (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(f)}
                        aria-current={f.id === selectedId ? "true" : undefined}
                        className={cn(
                          "hover:bg-muted/60 flex w-full flex-col items-start gap-0.5 px-3 py-1.5 text-left",
                          f.id === selectedId && "bg-muted",
                        )}
                      >
                        <span className="flex w-full items-center gap-2">
                          <span className="truncate font-mono text-xs">{f.pdfName}</span>
                          <span className="text-muted-foreground ml-auto shrink-0 text-[11px]">
                            {kindLabel(f)}
                          </span>
                        </span>
                        <span className="flex w-full items-center gap-1.5 text-xs">
                          <span
                            className={cn(
                              "truncate",
                              text === "Not linked" && "text-destructive",
                            )}
                          >
                            {text}
                          </span>
                          {guessed(f) && (
                            <span className="ml-auto rounded bg-[var(--alert-warning-bg)] px-1.5 text-[10px] text-[var(--alert-warning-fg)]">
                              Check
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="border-t p-2">
        <Button variant="ghost" size="sm" className="w-full" onClick={onDraw}>
          <SquareDashedMousePointer className="size-4" aria-hidden /> Draw a field
        </Button>
      </div>
    </aside>
  );
}

function DrawControl({
  kind,
  onKind,
}: {
  kind: DrawnKind | null;
  onKind: (k: DrawnKind | null) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        variant={kind ? "default" : "outline"}
        size="sm"
        onClick={() => onKind(kind ? null : "text")}
        aria-pressed={Boolean(kind)}
      >
        <PenLine className="size-4" aria-hidden />
        {kind ? "Drag a box on the page" : "Draw a field"}
      </Button>
      {kind && (
        <Select value={kind} onValueChange={(v) => onKind(v as DrawnKind)}>
          <SelectTrigger className="h-8 w-[120px]" aria-label="Kind of field to draw">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DRAWN_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {DRAWN_LABEL[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

type BoxState = "linked" | "check" | "none";

/** One page of the PDF with its field boxes over it. */
function PageView({
  doc,
  pageIndex,
  fields,
  page,
  selectedId,
  label,
  state,
  onSelect,
  drawKind,
  onDraw,
}: {
  doc: PDFDocumentProxy;
  pageIndex: number;
  fields: PdfField[];
  page: number;
  selectedId: string | null;
  label: (f: PdfField) => string;
  state: (f: PdfField) => BoxState;
  onSelect: (f: PdfField) => void;
  drawKind: DrawnKind | null;
  onDraw: (rect: Rect) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [viewport, setViewport] = useState<PageViewport | null>(null);
  const [drag, setDrag] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    (async () => {
      const pdfPage = await doc.getPage(pageIndex + 1);
      const base = pdfPage.getViewport({ scale: 1 });
      const vp = pdfPage.getViewport({ scale: Math.min(2.5, width / base.width) });
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(vp.width * ratio);
      canvas.height = Math.floor(vp.height * ratio);
      canvas.style.width = `${Math.floor(vp.width)}px`;
      canvas.style.height = `${Math.floor(vp.height)}px`;
      const context = canvas.getContext("2d");
      if (!context) return;
      task = pdfPage.render({
        canvas,
        canvasContext: context,
        viewport: vp,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      setViewport(vp);
      await task.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageIndex, width]);

  const box = (rect: Rect) => {
    if (!viewport) return null;
    const [x, y, w, h] = rect;
    const [ax, ay] = viewport.convertToViewportPoint(x, y) as [number, number];
    const [bx, by] = viewport.convertToViewportPoint(x + w, y + h) as [number, number];
    return {
      left: Math.min(ax, bx),
      top: Math.min(ay, by),
      width: Math.abs(bx - ax),
      height: Math.abs(by - ay),
    };
  };

  const local = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const finishDraw = () => {
    if (!drag || !viewport) return;
    const [px0, py0] = viewport.convertToPdfPoint(drag.x0, drag.y0);
    const [px1, py1] = viewport.convertToPdfPoint(drag.x1, drag.y1);
    const rect: Rect = [
      Math.round(Math.min(px0, px1) * 100) / 100,
      Math.round(Math.min(py0, py1) * 100) / 100,
      Math.round(Math.abs(px1 - px0) * 100) / 100,
      Math.round(Math.abs(py1 - py0) * 100) / 100,
    ];
    setDrag(null);
    if (rect[2] >= 6 && rect[3] >= 6) onDraw(rect);
  };

  return (
    <div ref={wrapRef} className="w-full">
      <div
        className={cn("relative mx-auto w-fit shadow-sm", drawKind && "cursor-crosshair")}
        onPointerDown={(e) => {
          if (!drawKind) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = local(e);
          setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const p = local(e);
          setDrag({ ...drag, x1: p.x, y1: p.y });
        }}
        onPointerUp={finishDraw}
        data-testid="pdf-page"
      >
        <canvas ref={canvasRef} className="block bg-white" />
        {fields.flatMap((f) => {
          const boxes = [
            ...(f.page === page ? [f.rect] : []),
            ...(f.more ?? []).filter((m) => m.page === page).map((m) => m.rect),
          ];
          const s = state(f);
          return boxes.map((rect, i) => {
            const at = box(rect);
            if (!at) return null;
            return (
              <button
                key={`${f.id}:${i}`}
                type="button"
                title={`${f.pdfName}: ${label(f)}`}
                aria-label={`${f.pdfName}: ${label(f)}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!drawKind) onSelect(f);
                }}
                style={at}
                className={cn(
                  "absolute overflow-hidden rounded-[2px] border px-0.5 text-left text-[10px] leading-tight",
                  drawKind && "pointer-events-none",
                  s === "linked" &&
                    "border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]",
                  s === "check" && "border-amber-500 bg-amber-100/50",
                  s === "none" && "border-destructive border-dashed bg-red-50/40",
                  f.id === selectedId && "ring-2 ring-[var(--primary)] ring-offset-1",
                )}
              >
                {at.height >= 12 && at.width >= 40 && i === 0 ? (
                  <span className="text-foreground/80 truncate">{label(f)}</span>
                ) : null}
              </button>
            );
          });
        })}
        {drag && (
          <div
            className="pointer-events-none absolute border-2 border-dashed border-[var(--primary)]"
            style={{
              left: Math.min(drag.x0, drag.x1),
              top: Math.min(drag.y0, drag.y1),
              width: Math.abs(drag.x1 - drag.x0),
              height: Math.abs(drag.y1 - drag.y0),
            }}
          />
        )}
      </div>
    </div>
  );
}

function FieldPanel({
  field,
  link,
  staleLink,
  questions,
  byQuestion,
  onLink,
  onPatch,
  onRename,
  onRemove,
}: {
  field: PdfField;
  link: PdfLink | undefined;
  staleLink: boolean;
  questions: MapperQuestion[];
  byQuestion: Map<string, MapperQuestion>;
  onLink: (value: string) => void;
  onPatch: (patch: Partial<PdfLink>) => void;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const fitting = questions.filter((q) => questionFits(field, q.type));
  const others = questions.filter((q) => !questionFits(field, q.type));
  const question =
    link?.source.kind === "question" ? byQuestion.get(link.source.questionId) : undefined;
  const drawsText =
    field.kind === "text" ||
    field.kind === "date" ||
    field.kind === "dropdown" ||
    field.kind === "list";
  const value = sourceValue(link);
  const valueLabel =
    value === "none"
      ? "Not linked"
      : value === "fixed"
        ? "Fixed text"
        : value === "empty"
          ? "Leave empty"
          : value.startsWith("m:")
            ? `Response: ${META_LABELS[value.slice(2) as keyof typeof META_LABELS]}`
            : `Answer: ${question?.title ?? ""}${
                link?.source.kind === "question" && link.source.part
                  ? ` · ${CONTACT_FIELD_LABELS[link.source.part]}`
                  : ""
              }`;

  return (
    <div
      className="bg-card flex flex-col gap-3 rounded-lg border p-3 text-sm"
      data-testid="pdf-field-panel"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0">
          <p className="truncate font-mono text-sm">{field.pdfName}</p>
          <p className="text-muted-foreground text-xs">
            {field.combCells ? `Comb · ${field.combCells} boxes` : kindLabel(field)} ·
            Page {field.page + 1}
            {field.drawn ? " · drawn" : ""}
          </p>
        </div>
        <span
          className={cn(
            "ml-auto shrink-0 rounded px-1.5 py-0.5 text-[11px]",
            link
              ? link.guessed
                ? "bg-[var(--alert-warning-bg)] text-[var(--alert-warning-fg)]"
                : "bg-muted"
              : "text-destructive bg-red-50",
          )}
        >
          {link ? (link.guessed ? "Check" : "Linked") : "Not linked"}
        </span>
      </div>

      {field.drawn && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="drawn-name">Box name</Label>
          <Input
            id="drawn-name"
            maxLength={80}
            value={field.pdfName}
            onChange={(e) => onRename(e.target.value || "Box")}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fill-with">Fill with</Label>
        <Select value={value} onValueChange={onLink}>
          <SelectTrigger id="fill-with" className="w-full">
            <SelectValue>{valueLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Not linked</SelectItem>
            {fitting.length > 0 && (
              <SelectGroup>
                <SelectLabel>Answers</SelectLabel>
                {fitting.flatMap((q) => [
                  <SelectItem key={q.id} value={`q:${q.id}`}>
                    {q.title}
                  </SelectItem>,
                  ...(q.parts ?? []).map((part) => (
                    <SelectItem key={`${q.id}#${part}`} value={`q:${q.id}#${part}`}>
                      {q.title} · {CONTACT_FIELD_LABELS[part]}
                    </SelectItem>
                  )),
                ])}
              </SelectGroup>
            )}
            {field.kind !== "signature" && (
              <SelectGroup>
                <SelectLabel>Response details</SelectLabel>
                {META_SOURCES.map((m) => (
                  <SelectItem key={m} value={`m:${m}`}>
                    {META_LABELS[m]}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            {field.kind !== "signature" && (
              <SelectItem value="fixed">Fixed text</SelectItem>
            )}
            <SelectItem value="empty">Leave empty</SelectItem>
          </SelectContent>
        </Select>
        {staleLink && (
          <p className="text-destructive text-xs">
            The question it was linked to is no longer on the form.
          </p>
        )}
        {others.length > 0 && (
          <p className="text-muted-foreground text-xs">{fitHint(field)}</p>
        )}
      </div>

      {link?.guessed && question && (
        <div className="flex flex-col gap-2 rounded-md bg-[var(--alert-warning-bg)] p-2 text-xs text-[var(--alert-warning-fg)]">
          <span className="inline-flex items-start gap-1.5">
            <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {guessReason(field, question)}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onPatch({ guessed: false })}
            >
              <Check className="size-3.5" aria-hidden /> Looks right
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onLink("none")}>
              Unlink
            </Button>
          </div>
        </div>
      )}

      {link?.source.kind === "fixed" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fixed-text">Text</Label>
          <Input
            id="fixed-text"
            maxLength={500}
            value={link.source.text}
            onChange={(e) => onPatch({ source: { kind: "fixed", text: e.target.value } })}
          />
        </div>
      )}

      {link && link.source.kind !== "empty" && field.kind === "checkbox" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="checked-when">Ticked when the answer is</Label>
          <Input
            id="checked-when"
            maxLength={200}
            value={link.checkedWhen ?? ""}
            placeholder="Yes"
            onChange={(e) => onPatch({ checkedWhen: e.target.value })}
          />
        </div>
      )}

      {link &&
        question &&
        (field.kind === "radio" ||
          field.kind === "dropdown" ||
          field.kind === "list") && (
          <OptionTable field={field} link={link} question={question} onPatch={onPatch} />
        )}

      {link && link.source.kind !== "empty" && drawsText && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="font-size">Font size</Label>
            <Select
              value={String(link.fontSize)}
              onValueChange={(v) =>
                onPatch({ fontSize: v === "auto" ? "auto" : Number(v) })
              }
            >
              <SelectTrigger id="font-size" className="w-full">
                <SelectValue>
                  {link.fontSize === "auto" ? "Auto" : `${link.fontSize} pt`}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto</SelectItem>
                {FONT_SIZES.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size} pt
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              Auto starts at 10 pt and shrinks to 6 pt to fit
            </p>
          </div>
          {field.combCells ? (
            <p className="text-muted-foreground text-xs">
              One character per box ({field.combCells} boxes).
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="align">Alignment</Label>
              <Select
                value={link.align}
                onValueChange={(v) => onPatch({ align: v as PdfLink["align"] })}
              >
                <SelectTrigger id="align" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="left">Left</SelectItem>
                  <SelectItem value="center">Centre</SelectItem>
                  <SelectItem value="right">Right</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <Toggle
            label="All capitals"
            checked={link.caps}
            onChange={(caps) => onPatch({ caps })}
          />
        </>
      )}

      {field.kind === "signature" && (
        <p className="text-muted-foreground inline-flex items-start gap-1.5 text-xs">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          The respondent&apos;s drawn signature is placed in the box.
        </p>
      )}

      {field.drawn && (
        <Button variant="ghost" size="sm" onClick={onRemove} className="self-start">
          <Trash2 className="size-4" aria-hidden /> Remove this box
        </Button>
      )}
      <p className="text-muted-foreground text-xs">
        Question title if you make a form: “{titleFor(field)}”
      </p>
    </div>
  );
}

/** A radio group's or list's PDF options, each picked by an answer. */
function OptionTable({
  field,
  link,
  question,
  onPatch,
}: {
  field: PdfField;
  link: PdfLink;
  question: MapperQuestion;
  onPatch: (patch: Partial<PdfLink>) => void;
}) {
  const options = field.options ?? [];
  if (!options.length) return null;
  const answers = question.options;
  const map = link.optionMap ?? {};
  return (
    <div className="flex flex-col gap-1.5">
      <Label>PDF option → answer</Label>
      <table className="w-full text-xs">
        <tbody>
          {options.map((option) => (
            <tr key={option} className="border-t">
              <td className="py-1 pr-2 font-mono">{option}</td>
              <td className="py-1">
                {answers.length ? (
                  <Select
                    value={map[option] ?? (answers.includes(option) ? option : "__none")}
                    onValueChange={(v) => {
                      const next = { ...map };
                      if (v === "__none") next[option] = "";
                      else next[option] = v;
                      onPatch({ optionMap: next });
                    }}
                  >
                    <SelectTrigger
                      className="h-7 w-full text-xs"
                      aria-label={`Answer for ${option}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">No answer</SelectItem>
                      {answers.map((a) => (
                        <SelectItem key={a} value={a}>
                          {a}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    className="h-7 text-xs"
                    aria-label={`Answer for ${option}`}
                    value={map[option] ?? option}
                    onChange={(e) =>
                      onPatch({ optionMap: { ...map, [option]: e.target.value } })
                    }
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground text-xs">
        An answer with no PDF option leaves it empty, and the document says so.
      </p>
    </div>
  );
}
