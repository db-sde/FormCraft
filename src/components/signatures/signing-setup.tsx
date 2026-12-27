"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLiveStatus } from "@/components/integrations/live-status";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";
import { readableRecall } from "@/domains/logic/recall-pattern";
import { countOf } from "@/lib/format/count";
import {
  FIELD_KINDS,
  FIELD_LABEL,
  FIELD_SIZE,
  LEGAL_NOTE,
  SOURCE_LABEL,
  SIGNER_COLORS,
  defaultNameQuestion,
  type FieldKind,
  type FieldInput,
  type SignerInput,
  type SigningSetup as Setup,
  type SourceKind,
} from "@/domains/signatures/setup";
import { PdfPages, type Rect } from "./pdf-pages";

type Question = { id: string; label: string; type: string };
type Doc = { id: string; name: string };

const color = (slot: number) => SIGNER_COLORS[(slot - 1) % SIGNER_COLORS.length];
const newId = () => `f${Math.random().toString(36).slice(2, 10)}`;

/**
 * A form's signing setup (P3 spec 28, screen sign-01): the document,
 * fields dragged onto its pages for each signer, the signers in order,
 * and when it starts, expiry, reminders, the email code, copies and
 * Drive. The legal note is always shown.
 */
export function SigningSetupEditor({
  formId,
  initial,
  questions,
  templates,
  fillablePdfs,
  allowed,
  signerLimit,
}: {
  formId: string;
  initial: Setup;
  questions: Question[];
  templates: Doc[];
  fillablePdfs: Doc[];
  allowed: boolean;
  signerLimit: number;
}) {
  const router = useRouter();
  const showStatus = useLiveStatus("signatures");
  // A new setup's respondent takes their name and email from the
  // form's contact or name question and its email question.
  const [setup, setSetup] = useState<Setup>(() => ({
    ...initial,
    signers: initial.signers.map((s) =>
      s.respondent
        ? {
            ...s,
            name:
              (s.name.kind === "fixed" && !s.name.value) ||
              // A name saved from a welcome screen (HF-105) is picked again.
              (s.name.kind === "answer" &&
                !questions.some(
                  (q) => s.name.kind === "answer" && q.id === s.name.questionId,
                ))
                ? {
                    kind: "answer",
                    questionId: defaultNameQuestion(questions),
                  }
                : s.name,
            email:
              s.email.kind === "fixed"
                ? {
                    kind: "answer",
                    questionId:
                      questions.find(
                        (q) => q.type === "email" || q.type === "contact_info",
                      )?.id ?? "",
                  }
                : s.email,
          }
        : s,
    ),
  }));
  const [kind, setKind] = useState<FieldKind>("signature");
  const [slot, setSlot] = useState(1);
  const [placing, setPlacing] = useState(false);
  const [tagFields, setTagFields] = useState<FieldInput[]>([]);
  const [pages, setPages] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const dragging = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const update = (patch: Partial<Setup>) => {
    setSetup((s) => ({ ...s, ...patch }));
    setMessage(null);
  };
  const emailQuestions = questions.filter(
    (q) => q.type === "email" || q.type === "contact_info",
  );
  const slots = setup.signers.map((s) => s.slot).sort((a, b) => a - b);

  const sampleUrl = useMemo(() => {
    const { kind: k, ref } = setup.source;
    if ((k === "generated_document" || k === "pdf_template" || k === "upload") && !ref)
      return null;
    const q = new URLSearchParams({ kind: k });
    if (ref) q.set("ref", ref);
    return `/api/forms/${formId}/signatures/sample?${q}`;
  }, [formId, setup.source]);

  function setSource(
    k: SourceKind,
    ref: string | null = null,
    name: string | null = null,
  ) {
    update({
      source: { kind: k, ref, name },
      fields: k === setup.source.kind && ref === setup.source.ref ? setup.fields : [],
    });
    setTagFields([]);
  }

  async function uploadPdf(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setMessage(null);
    const body = new FormData();
    body.set("file", file);
    const response = await fetch(`/api/forms/${formId}/signatures/upload`, {
      method: "POST",
      body,
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      ref?: string;
      name?: string;
      message?: string;
    };
    setUploading(false);
    if (!data.ok || !data.ref) {
      setMessage({ ok: false, text: data.message ?? "That upload didn't work." });
      return;
    }
    setSource("upload", data.ref, data.name ?? file.name);
  }

  function addSigner() {
    const free = Array.from({ length: 10 }, (_, i) => i + 1).find(
      (n) => !slots.includes(n),
    );
    if (!free || setup.signers.length >= signerLimit) return;
    const position = Math.max(0, ...setup.signers.map((s) => s.position)) + 1;
    update({
      signers: [
        ...setup.signers,
        {
          slot: free,
          position,
          respondent: false,
          name: { kind: "fixed", value: "" },
          email: { kind: "fixed", value: "" },
          label: "",
        },
      ],
    });
  }

  function changeSigner(i: number, patch: Partial<SignerInput>) {
    update({ signers: setup.signers.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  }

  function removeSigner(i: number) {
    const gone = setup.signers[i];
    update({
      signers: setup.signers.filter((_, j) => j !== i),
      fields: setup.fields.filter((f) => f.slot !== gone.slot),
    });
    if (slot === gone.slot) setSlot(setup.signers[0]?.slot ?? 1);
  }

  function place(page: number, at: [number, number]) {
    const [w, h] = FIELD_SIZE[kind];
    const rect: Rect = [Math.round(at[0]), Math.round(at[1] - h), w, h];
    update({
      fields: [...setup.fields, { id: newId(), slot, kind, page, rect, required: true }],
    });
    setPlacing(false);
  }

  async function save(enabled = setup.enabled) {
    setSaving(true);
    setMessage(null);
    const response = await fetch(`/api/forms/${formId}/signatures`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ setup: { ...setup, enabled } }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
    };
    setSaving(false);
    if (!data.ok) {
      setMessage({ ok: false, text: data.message ?? "That didn't save." });
      return;
    }
    setSetup((s) => ({ ...s, enabled }));
    setMessage({ ok: true, text: "Saved." });
    // The menu beside this says so at once (R4-2).
    showStatus(enabled);
    router.refresh();
  }

  const whoLabel = (s: SignerInput) =>
    s.respondent
      ? "The respondent"
      : (s.name.kind === "fixed"
          ? s.name.value
          : questions.find((q) => q.id === (s.name as { questionId: string }).questionId)
              ?.label) || `Signer ${s.slot}`;

  const fromPicker = (
    value: SignerInput["name"],
    onChange: (v: SignerInput["name"]) => void,
    what: "name" | "email",
    respondent: boolean,
  ) => (
    <div className="flex gap-2">
      {!respondent && (
        <select
          aria-label={`Where the ${what} comes from`}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
          value={value.kind}
          onChange={(e) =>
            onChange(
              e.target.value === "answer"
                ? {
                    kind: "answer",
                    questionId:
                      (what === "email" ? emailQuestions : questions)[0]?.id ?? "",
                  }
                : { kind: "fixed", value: "" },
            )
          }
        >
          <option value="fixed">Type it</option>
          <option value="answer">From an answer</option>
        </select>
      )}
      {value.kind === "fixed" && !respondent ? (
        <Input
          aria-label={what === "name" ? "Name" : "Email"}
          placeholder={what === "name" ? "Ananya Rao" : "ananya@school.edu.in"}
          value={value.value}
          type={what === "email" ? "email" : "text"}
          onChange={(e) => onChange({ kind: "fixed", value: e.target.value })}
        />
      ) : (
        <select
          aria-label={what === "name" ? "Name question" : "Email question"}
          className="border-input bg-background h-9 min-w-0 flex-1 rounded-md border px-2 text-sm"
          value={value.kind === "answer" ? value.questionId : ""}
          onChange={(e) => onChange({ kind: "answer", questionId: e.target.value })}
        >
          <option value="">Pick a question</option>
          {(what === "email" ? emailQuestions : questions).map((q) => (
            <option key={q.id} value={q.id}>
              {readableRecall(q.label, questions) || "Untitled question"}
            </option>
          ))}
        </select>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5" data-testid="signing-setup">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Switch
            checked={setup.enabled}
            disabled={!allowed || saving}
            onCheckedChange={(on) => save(on)}
            aria-label="Ask for signatures"
          />
          {setup.enabled ? "Signing is on" : "Signing is off"}
        </label>
        <Button type="button" onClick={() => save()} disabled={!allowed || saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
      {message && (
        <p
          className={cn(
            "text-sm",
            message.ok ? "text-muted-foreground" : "text-destructive",
          )}
          role="status"
        >
          {message.text}
        </p>
      )}

      {/* A plan without e-signatures can't edit the setup (HF-110). */}
      <fieldset disabled={!allowed} className="contents">
        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="sign-source">Document</Label>
                <select
                  id="sign-source"
                  className="border-input bg-background h-9 rounded-md border px-2 text-sm"
                  value={`${setup.source.kind}:${setup.source.kind === "upload" ? "" : (setup.source.ref ?? "")}`}
                  onChange={(e) => {
                    const [k, ref] = e.target.value.split(":") as [SourceKind, string];
                    const list = k === "generated_document" ? templates : fillablePdfs;
                    setSource(
                      k,
                      ref || null,
                      ref ? (list.find((d) => d.id === ref)?.name ?? null) : null,
                    );
                  }}
                >
                  <option value="response_pdf:">{SOURCE_LABEL.response_pdf}</option>
                  {templates.map((t) => (
                    <option key={t.id} value={`generated_document:${t.id}`}>
                      {t.name} (template)
                    </option>
                  ))}
                  {fillablePdfs.map((t) => (
                    <option key={t.id} value={`pdf_template:${t.id}`}>
                      {t.name} (fillable PDF)
                    </option>
                  ))}
                  <option value="upload:">
                    {setup.source.kind === "upload" && setup.source.name
                      ? `${setup.source.name} (uploaded)`
                      : SOURCE_LABEL.upload}
                  </option>
                </select>
              </div>
              {setup.source.kind === "upload" && (
                <label className="border-input hover:bg-muted inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm font-medium">
                  <Upload className="size-4" />
                  {uploading
                    ? "Uploading…"
                    : setup.source.ref
                      ? "Replace PDF"
                      : "Upload a PDF"}
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    aria-label="PDF to sign"
                    onChange={(e) => uploadPdf(e.target.files?.[0])}
                  />
                </label>
              )}
              <div className="flex min-w-[200px] flex-1 flex-col gap-1">
                <Label htmlFor="sign-title">Title</Label>
                <Input
                  id="sign-title"
                  placeholder="Offer letter"
                  value={setup.title}
                  maxLength={120}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </div>
            </div>

            <div className="bg-muted/50 flex flex-col gap-2 rounded-xl border p-3">
              <div
                className="flex flex-wrap gap-1.5"
                role="radiogroup"
                aria-label="Field"
              >
                {FIELD_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    draggable
                    onDragStart={(e) => {
                      setKind(k);
                      e.dataTransfer.setData("text/x-sign-field", k);
                    }}
                    onClick={() => {
                      setKind(k);
                      setPlacing(true);
                    }}
                    className={cn(
                      "bg-background rounded-full border px-3 py-1 text-[13px] font-medium",
                      kind === k && placing && "border-foreground ring-foreground ring-1",
                    )}
                  >
                    {FIELD_LABEL[k]}
                  </button>
                ))}
              </div>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="radiogroup"
                aria-label="For signer"
              >
                {slots.map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={slot === n}
                    onClick={() => setSlot(n)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold",
                      slot === n
                        ? "bg-background border-foreground"
                        : "border-transparent",
                    )}
                  >
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: color(n) }}
                    />
                    Signer {n}
                  </button>
                ))}
                <span className="text-muted-foreground ml-auto text-[12px]">
                  {placing
                    ? `Click the page to place ${FIELD_LABEL[kind].toLowerCase()}`
                    : "Drag a field onto the page"}
                  {pages
                    ? ` · ${pages} ${pages === 1 ? "page" : "pages"} · ${countOf(setup.fields.length + tagFields.length, "field")}`
                    : ""}
                </span>
              </div>
            </div>

            <div className="bg-muted/40 max-h-[900px] overflow-auto rounded-xl border p-3">
              {sampleUrl ? (
                <PdfPages
                  url={sampleUrl}
                  maxWidth={720}
                  onLoad={(n, response) => {
                    setPages(n);
                    try {
                      const raw = response.headers.get("x-tag-fields");
                      setTagFields(
                        raw ? (JSON.parse(decodeURIComponent(raw)) as FieldInput[]) : [],
                      );
                    } catch {
                      setTagFields([]);
                    }
                  }}
                  overlay={(page, tools) => (
                    <div
                      className={cn("absolute inset-0", placing && "cursor-crosshair")}
                      data-testid={`setup-page-${page}`}
                      onClick={(e) => {
                        if (!placing) return;
                        const r = e.currentTarget.getBoundingClientRect();
                        place(page, tools.toPdf(e.clientX - r.left, e.clientY - r.top));
                      }}
                      onDragOver={(e) => {
                        if (
                          e.dataTransfer.types.includes("text/x-sign-field") ||
                          dragging.current
                        )
                          e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const r = e.currentTarget.getBoundingClientRect();
                        const x = e.clientX - r.left;
                        const y = e.clientY - r.top;
                        if (dragging.current) {
                          const { id, dx, dy } = dragging.current;
                          dragging.current = null;
                          const [px, py] = tools.toPdf(x - dx, y - dy);
                          update({
                            fields: setup.fields.map((f) =>
                              f.id === id
                                ? {
                                    ...f,
                                    page,
                                    rect: [
                                      Math.round(px),
                                      Math.round(py - f.rect[3]),
                                      f.rect[2],
                                      f.rect[3],
                                    ],
                                  }
                                : f,
                            ),
                          });
                          return;
                        }
                        const k = e.dataTransfer.getData(
                          "text/x-sign-field",
                        ) as FieldKind;
                        if (FIELD_KINDS.includes(k)) {
                          setKind(k);
                          const [w, h] = FIELD_SIZE[k];
                          const [px, py] = tools.toPdf(x, y);
                          update({
                            fields: [
                              ...setup.fields,
                              {
                                id: newId(),
                                slot,
                                kind: k,
                                page,
                                rect: [Math.round(px), Math.round(py - h), w, h],
                                required: true,
                              },
                            ],
                          });
                        }
                      }}
                    >
                      {tagFields
                        .filter((f) => f.page === page)
                        .map((f) => {
                          const b = tools.toBox(f.rect);
                          return (
                            <div
                              key={f.id}
                              className="pointer-events-none absolute flex items-center rounded-[3px] border-2 border-dashed px-1 text-[10px] font-semibold"
                              style={{
                                ...b,
                                borderColor: color(f.slot),
                                color: color(f.slot),
                                background: `${color(f.slot)}14`,
                              }}
                            >
                              {FIELD_LABEL[f.kind]} · signer {f.slot} (tag)
                            </div>
                          );
                        })}
                      {setup.fields
                        .filter((f) => f.page === page)
                        .map((f) => {
                          const b = tools.toBox(f.rect);
                          return (
                            <div
                              key={f.id}
                              draggable
                              data-testid="placed-field"
                              onDragStart={(e) => {
                                const r = e.currentTarget.getBoundingClientRect();
                                dragging.current = {
                                  id: f.id,
                                  dx: e.clientX - r.left,
                                  dy: e.clientY - r.top,
                                };
                                e.dataTransfer.effectAllowed = "move";
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="group absolute flex cursor-move items-center justify-between rounded-[3px] border-2 px-1 text-[10px] font-semibold"
                              style={{
                                ...b,
                                borderColor: color(f.slot),
                                color: color(f.slot),
                                background: `${color(f.slot)}1f`,
                              }}
                            >
                              <span className="truncate">
                                {f.kind === "text" && f.label
                                  ? f.label
                                  : FIELD_LABEL[f.kind]}{" "}
                                · signer {f.slot}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${FIELD_LABEL[f.kind]} for signer ${f.slot}`}
                                onClick={() =>
                                  update({
                                    fields: setup.fields.filter((x) => x.id !== f.id),
                                  })
                                }
                                className="hidden shrink-0 group-hover:block"
                              >
                                <X className="size-3" />
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  )}
                />
              ) : (
                <p className="text-muted-foreground py-16 text-center text-sm">
                  {setup.source.kind === "upload"
                    ? "Upload the PDF to sign."
                    : "Pick a document."}
                </p>
              )}
            </div>
          </div>

          <div className="grid content-start gap-4 lg:grid-cols-2 2xl:grid-cols-1">
            <section className="flex flex-col gap-3 rounded-xl border p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Signers</h3>
                <span className="text-muted-foreground text-xs">
                  Same number signs at the same time
                </span>
              </div>
              {setup.signers.map((s, i) => (
                <div
                  key={s.slot}
                  className="flex flex-col gap-2 rounded-lg border p-3"
                  data-testid="signer-row"
                >
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Order"
                      className="border-input bg-background h-8 rounded-md border px-1.5 text-sm"
                      value={s.position}
                      onChange={(e) =>
                        changeSigner(i, { position: Number(e.target.value) })
                      }
                    >
                      {Array.from({ length: setup.signers.length }, (_, n) => (
                        <option key={n} value={n + 1}>
                          {n + 1}
                        </option>
                      ))}
                    </select>
                    <span
                      className="size-3 rounded-full"
                      style={{ background: color(s.slot) }}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {whoLabel(s)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove signer ${s.slot}`}
                      onClick={() => removeSigner(i)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={s.respondent}
                      onChange={(e) =>
                        changeSigner(i, {
                          respondent: e.target.checked,
                          ...(e.target.checked
                            ? {
                                email: {
                                  kind: "answer",
                                  questionId: emailQuestions[0]?.id ?? "",
                                },
                                name: s.name,
                              }
                            : {}),
                        })
                      }
                    />
                    The respondent (name and email from answers)
                  </label>
                  {fromPicker(s.name, (v) => changeSigner(i, { name: v }), "name", false)}
                  {fromPicker(
                    s.email,
                    (v) => changeSigner(i, { email: v }),
                    "email",
                    s.respondent,
                  )}
                  {!s.respondent && (
                    <Input
                      aria-label="Role"
                      placeholder="Role, like Admissions head"
                      value={s.label}
                      maxLength={80}
                      onChange={(e) => changeSigner(i, { label: e.target.value })}
                    />
                  )}
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addSigner}
                disabled={setup.signers.length >= Math.min(10, signerLimit)}
              >
                <Plus className="size-4" /> Add signer
                {allowed ? ` (your plan: up to ${signerLimit})` : ""}
              </Button>
            </section>

            <section className="flex flex-col gap-3 rounded-xl border p-4 text-sm">
              <h3 className="font-semibold">Settings</h3>
              <label className="flex items-center justify-between gap-2">
                Start
                <select
                  className="border-input bg-background h-8 rounded-md border px-2"
                  value={setup.startWhen}
                  onChange={(e) =>
                    update({ startWhen: e.target.value as Setup["startWhen"] })
                  }
                >
                  <option value="every_response">On every new response</option>
                  <option value="automation">When an automation asks</option>
                  <option value="manual">Only when I send it</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                Expires after
                <span className="flex items-center gap-1">
                  <Input
                    type="number"
                    min={1}
                    max={90}
                    className="h-8 w-16"
                    value={setup.expiryDays}
                    onChange={(e) =>
                      update({
                        expiryDays: Math.max(
                          1,
                          Math.min(90, Number(e.target.value) || 30),
                        ),
                      })
                    }
                  />
                  days
                </span>
              </label>
              <label className="flex items-center justify-between gap-2">
                Reminders, up to
                <select
                  className="border-input bg-background h-8 rounded-md border px-2"
                  value={setup.reminderMax}
                  onChange={(e) => update({ reminderMax: Number(e.target.value) })}
                >
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "None" : n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                Every
                <span className="flex items-center gap-1">
                  <select
                    className="border-input bg-background h-8 rounded-md border px-2"
                    value={setup.reminderDays}
                    onChange={(e) => update({ reminderDays: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  days
                </span>
              </label>
              <label className="flex items-center justify-between gap-2">
                Signatures
                <select
                  className="border-input bg-background h-8 rounded-md border px-2"
                  value={setup.signatureTypes}
                  onChange={(e) =>
                    update({ signatureTypes: e.target.value as Setup["signatureTypes"] })
                  }
                >
                  <option value="both">Drawn or typed</option>
                  <option value="drawn">Drawn only</option>
                  <option value="typed">Typed only</option>
                </select>
              </label>
              {(
                [
                  ["respondentOnEnding", "The respondent signs on the ending page"],
                  ["requireCode", "Ask for a code by email before signing"],
                  ["sendCopies", "Send everyone the signed PDF"],
                  ["drive", "Save the signed PDF to Google Drive"],
                ] as const
              ).map(([key, text]) => (
                <label key={key} className="flex items-center justify-between gap-3">
                  {text}
                  <Switch
                    checked={setup[key]}
                    onCheckedChange={(on) => update({ [key]: on } as Partial<Setup>)}
                    aria-label={text}
                  />
                </label>
              ))}
            </section>

            <p
              className="text-muted-foreground rounded-xl border border-dashed p-3 text-xs leading-relaxed lg:col-span-2 2xl:col-span-1"
              data-testid="legal-note"
            >
              {LEGAL_NOTE}
            </p>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
