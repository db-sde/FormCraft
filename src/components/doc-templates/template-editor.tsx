"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  FileText,
  Pencil,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  checkTemplate,
  renderHtml,
  type Problem,
} from "@/domains/doc-templates/language";
import {
  replaceTagPath,
  type TagEntry,
  type TagGroup,
} from "@/domains/doc-templates/keys";
import {
  DEFAULT_BUTTON_TEXT,
  formatBytes,
  type DocPage,
  type DocTemplateSettings,
} from "@/domains/doc-templates/settings";
import { sampleScope } from "@/domains/doc-templates/sample";
import { documentHtml } from "@/domains/doc-templates/preview-html";
import { ConditionEditor } from "@/components/builder/logic/condition-editor";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";

export type EditorTemplate = {
  id: string | null;
  name: string;
  kind: "html" | "docx";
  html: string;
  docxName: string | null;
  page: DocPage;
  settings: DocTemplateSettings;
  warnings: string[];
  version: number;
  /** Tags it uses that the form no longer has. */
  missing: string[];
};

type AnswerKey = { questionId: string; key: string; label: string };

const GROUPS: TagGroup[] = [
  "Answers",
  "Response",
  "Hidden fields",
  "Scores and calculations",
  "Signing",
];

const STARTER_HTML = `<h1>{{form.title}}</h1>
<p>Dear {{answer.name}},</p>
<p>Thank you. Your reference is {{response.number}}, dated {{date response.date "D MMM YYYY"}}.</p>`;

/**
 * The document template editor (P3 spec 29, screen docs-01): tags on the
 * left, the template in the middle (written, or as HTML; or a Word file),
 * its settings and a preview on the right. The server checks everything
 * again on save; this only shows problems early.
 */
export function TemplateEditor({
  formId,
  initial,
  catalog,
  answerKeys,
  schema,
  responses,
  allowed,
  hasEmailQuestion,
  driveLinked,
  confirmationOn,
}: {
  formId: string;
  initial: EditorTemplate;
  catalog: TagEntry[];
  answerKeys: AnswerKey[];
  schema: FormSchemaV1;
  responses: { id: string; label: string }[];
  allowed: boolean;
  hasEmailQuestion: boolean;
  driveLinked: boolean;
  confirmationOn: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [html, setHtml] = useState(
    initial.id || initial.kind === "docx" ? initial.html : starter(catalog),
  );
  const [page, setPage] = useState(initial.page);
  const [settings, setSettings] = useState(initial.settings);
  const [mode, setMode] = useState<"write" | "html">("write");
  const [file, setFile] = useState<File | null>(null);
  const [warnings, setWarnings] = useState(initial.warnings);
  const [serverProblems, setServerProblems] = useState<Problem[]>([]);
  const [saving, startSaving] = useTransition();
  const [pageOpen, setPageOpen] = useState(false);
  const editorRef = useRef<HTMLIFrameElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const known = useMemo(() => catalog.map((t) => t.tag), [catalog]);
  const problems = useMemo(() => {
    if (initial.kind !== "html") return serverProblems;
    const local = checkTemplate(html, known).problems;
    const margins = checkTemplate(
      `${page.header}\n${page.footer}\n${settings.fileName}`,
      known,
    ).problems.map((p) => ({ ...p, message: p.message.replace(/ on line \d+/, "") }));
    return [...local, ...margins];
  }, [
    html,
    known,
    initial.kind,
    page.header,
    page.footer,
    settings.fileName,
    serverProblems,
  ]);

  const set = (patch: Partial<DocTemplateSettings>) =>
    setSettings((s) => ({ ...s, ...patch }));

  // --- putting a tag where the cursor is ---
  const insert = (text: string) => {
    if (initial.kind === "docx") {
      void navigator.clipboard?.writeText(text).then(
        () => toast.success(`Copied ${text}. Paste it into the Word file.`),
        () => undefined,
      );
      return;
    }
    if (mode === "write") {
      const doc = editorRef.current?.contentDocument;
      if (doc) {
        doc.body.focus();
        doc.execCommand("insertText", false, text);
        setHtml(doc.body.innerHTML);
        return;
      }
    }
    const area = textRef.current;
    const start = area?.selectionStart ?? html.length;
    const end = area?.selectionEnd ?? html.length;
    const next = html.slice(0, start) + text + html.slice(end);
    setHtml(next);
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const format = (command: FormatCommand) => {
    const doc = editorRef.current?.contentDocument;
    if (!doc) return;
    doc.body.focus();
    if (command === "h1" || command === "h2" || command === "p") {
      doc.execCommand("formatBlock", false, command);
    } else {
      doc.execCommand(command);
    }
    setHtml(doc.body.innerHTML);
  };

  const fix = (problem: Problem) => {
    if (!problem.path || !problem.suggestion) return;
    const next = replaceTagPath(html, problem.path, problem.suggestion);
    setHtml(next);
    // The Write view shows the text it was opened with: reopen it.
    if (mode === "write") setEditorKey((k) => k + 1);
  };
  const [editorKey, setEditorKey] = useState(0);

  const save = () =>
    startSaving(async () => {
      const body = new FormData();
      if (initial.id) body.set("id", initial.id);
      body.set("name", name);
      body.set("kind", initial.kind);
      if (initial.kind === "html") body.set("html", html);
      body.set("page", JSON.stringify(page));
      body.set("settings", JSON.stringify(settings));
      if (file) body.set("file", file);
      const res = await fetch(`/api/forms/${formId}/document-templates`, {
        method: "POST",
        body,
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        id?: string;
        message?: string;
        problems?: Problem[];
        warnings?: string[];
      } | null;
      if (!res.ok || !json?.ok) {
        setServerProblems(json?.problems ?? []);
        toast.error(json?.message ?? "The template couldn't be saved.");
        return;
      }
      setServerProblems([]);
      setWarnings(json.warnings ?? []);
      setFile(null);
      toast.success("Template saved.");
      if (!initial.id && json.id) {
        router.replace(`/forms/${formId}/integrations/documents/${json.id}`);
      } else {
        router.refresh();
      }
    });

  const remove = () =>
    startSaving(async () => {
      if (!initial.id) return;
      if (
        !window.confirm(
          `Delete “${name}”? Documents already made stay on their responses.`,
        )
      )
        return;
      const res = await fetch(
        `/api/forms/${formId}/document-templates?template=${initial.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        toast.error("The template couldn't be deleted.");
        return;
      }
      toast.success("Template deleted.");
      router.push(`/forms/${formId}/integrations?section=pdf`);
    });

  const triggerLabel =
    settings.trigger === "every"
      ? "Every new response"
      : settings.trigger === "matching"
        ? "Responses that match"
        : "Only by hand";

  return (
    <div className="flex flex-col gap-4" data-testid="doc-template-editor">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/forms/${formId}/integrations?section=pdf`}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-4" aria-hidden /> Integrations
        </Link>
        <Input
          aria-label="Template name"
          className="max-w-xs font-semibold"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <span className="text-muted-foreground text-xs">
          {initial.kind === "html" ? "HTML template" : "Word template"}
          {initial.id ? ` · version ${initial.version}` : ""}
        </span>
        {!allowed && <PlanBadge plan="Pro" locked />}
        <div className="ml-auto flex gap-2">
          {initial.id && (
            <Button variant="ghost" size="sm" onClick={remove} disabled={saving}>
              <Trash2 aria-hidden /> Delete
            </Button>
          )}
          <Button
            size="sm"
            onClick={save}
            disabled={
              saving || !allowed || (initial.kind === "html" && problems.length > 0)
            }
          >
            {saving && <ButtonSpinner />} Save template
          </Button>
        </div>
      </div>

      {!allowed && (
        <p className="bg-muted rounded-md px-3 py-2 text-sm">
          Documents from your own templates are on Pro and up. You can look around; saving
          needs Pro.
        </p>
      )}

      {initial.missing.length > 0 && (
        <p
          className="border-warning bg-warning/10 rounded-md border px-3 py-2 text-sm"
          role="status"
        >
          {initial.missing.map((t) => (
            <span key={t} className="block">
              Tag {`{{${t}}}`} is no longer on the form. Documents print it empty.
            </span>
          ))}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_320px]">
        <TagsPanel
          catalog={catalog}
          answerKeys={answerKeys}
          formId={formId}
          onPick={insert}
          wordFile={initial.kind === "docx"}
          onRenamed={() => router.refresh()}
        />

        <section className="flex min-w-0 flex-col gap-3">
          {problems.length > 0 && (
            <div
              role="alert"
              className="border-destructive bg-destructive/5 flex flex-col gap-2 rounded-md border px-3 py-2 text-sm"
            >
              {problems.slice(0, 5).map((p, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <span>{p.message}</span>
                  {p.path && p.suggestion && initial.kind === "html" && (
                    <Button size="sm" variant="outline" onClick={() => fix(p)}>
                      Use {p.suggestion}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {initial.kind === "html" ? (
            <div className="bg-card rounded-lg border">
              <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5">
                <div role="tablist" aria-label="Edit as" className="mr-2 flex gap-1">
                  {(["write", "html"] as const).map((m) => (
                    <button
                      key={m}
                      role="tab"
                      type="button"
                      aria-selected={mode === m}
                      onClick={() => {
                        setMode(m);
                        if (m === "write") setEditorKey((k) => k + 1);
                      }}
                      className={`rounded px-2 py-1 text-sm ${mode === m ? "bg-muted font-semibold" : "text-muted-foreground"}`}
                    >
                      {m === "write" ? "Write" : "HTML"}
                    </button>
                  ))}
                </div>
                {mode === "write" && <Toolbar onFormat={format} />}
              </div>
              {mode === "write" ? (
                <iframe
                  key={editorKey}
                  ref={editorRef}
                  title="Template"
                  // No scripts: a template's own script never runs here.
                  sandbox="allow-same-origin"
                  className="h-[560px] w-full bg-white"
                  srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;padding:24px 32px;margin:0;color:#17181c;outline:none}</style></head><body>${html}</body></html>`}
                  onLoad={(e) => {
                    const doc = e.currentTarget.contentDocument;
                    if (!doc) return;
                    doc.designMode = "on";
                    doc.addEventListener("input", () => setHtml(doc.body.innerHTML));
                  }}
                />
              ) : (
                <textarea
                  ref={textRef}
                  aria-label="Template HTML"
                  spellCheck={false}
                  className="h-[560px] w-full resize-y bg-transparent p-3 font-mono text-xs outline-none"
                  value={html}
                  onChange={(e) => setHtml(e.target.value)}
                />
              )}
              <div className="text-muted-foreground flex flex-wrap items-center gap-2 border-t px-3 py-2 text-xs">
                <span>
                  {page.size} · margins {page.marginMm} mm
                  {page.pageNumbers ? " · page numbers in footer" : ""}
                </span>
                <button
                  type="button"
                  className="text-foreground inline-flex items-center gap-1 underline-offset-2 hover:underline"
                  onClick={() => setPageOpen((o) => !o)}
                >
                  <Pencil className="size-3" aria-hidden /> Page setup
                </button>
                <span className="ml-auto">
                  {formatBytes(new TextEncoder().encode(html).byteLength)} of 200 KB
                </span>
              </div>
              {pageOpen && <PageSetup page={page} onChange={setPage} />}
            </div>
          ) : (
            <WordFile
              docxName={file?.name ?? initial.docxName}
              warnings={warnings}
              onFile={setFile}
              page={page}
              onPage={setPage}
            />
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <div className="bg-card flex flex-col gap-3 rounded-lg border p-3">
            <h2 className="text-sm font-semibold">Settings</h2>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doc-trigger">Make a document</Label>
              <Select
                value={settings.trigger}
                onValueChange={(v) =>
                  set({ trigger: v as DocTemplateSettings["trigger"] })
                }
              >
                <SelectTrigger id="doc-trigger" className="w-full">
                  <SelectValue>{triggerLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="every">Every new response</SelectItem>
                  <SelectItem value="matching">Responses that match</SelectItem>
                  <SelectItem value="manual">Only by hand</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {settings.trigger === "matching" && (
              <ConditionEditor
                schema={schema}
                value={settings.condition}
                onChange={(condition) => set({ condition })}
                label="Only when"
              />
            )}
            {initial.kind === "docx" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="doc-output">Output</Label>
                <Select
                  value={settings.output}
                  onValueChange={(v) =>
                    set({ output: v as DocTemplateSettings["output"] })
                  }
                >
                  <SelectTrigger id="doc-output" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pdf">PDF</SelectItem>
                    <SelectItem value="docx">Word (DOCX)</SelectItem>
                    <SelectItem value="both">PDF and Word</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doc-file-name">File name</Label>
              <Input
                id="doc-file-name"
                maxLength={120}
                value={settings.fileName}
                onChange={(e) => set({ fileName: e.target.value })}
              />
            </div>
            <Toggle
              label="Respondent can download it"
              hint="A button on the ending page; the link works for 24 hours."
              checked={settings.respondentDownload}
              onChange={(respondentDownload) => set({ respondentDownload })}
            />
            {settings.respondentDownload && (
              <Input
                aria-label="Button text"
                maxLength={60}
                value={settings.buttonText}
                placeholder={DEFAULT_BUTTON_TEXT}
                onChange={(e) => set({ buttonText: e.target.value })}
              />
            )}
            <Toggle
              label="Attach to the confirmation email"
              hint={
                !hasEmailQuestion
                  ? "Needs an email question on the form."
                  : !confirmationOn
                    ? "Turn on the confirmation email in Email notifications too."
                    : "Up to 10 MB attached; bigger ones go as a link."
              }
              checked={settings.attachConfirmation}
              disabled={!hasEmailQuestion}
              onChange={(attachConfirmation) => set({ attachConfirmation })}
            />
            <Toggle
              label="Attach to new-response emails"
              checked={settings.attachOwner}
              onChange={(attachOwner) => set({ attachOwner })}
            />
            <Toggle
              label="Save to Google Drive"
              hint={
                driveLinked
                  ? "In the form's Drive folder."
                  : "Link Google Drive on the Integrations page first."
              }
              checked={settings.drive}
              disabled={!driveLinked && !settings.drive}
              onChange={(drive) => set({ drive })}
            />
            {settings.drive && (
              <Toggle
                label="A folder for each day"
                checked={settings.driveByDate}
                onChange={(driveByDate) => set({ driveByDate })}
              />
            )}
            <Toggle
              label="Make it again when the response is edited"
              hint="Old versions stay on the response."
              checked={settings.remakeOnEdit}
              onChange={(remakeOnEdit) => set({ remakeOnEdit })}
            />
          </div>

          <Preview
            formId={formId}
            templateId={initial.id}
            kind={initial.kind}
            html={html}
            page={page}
            settings={settings}
            catalog={catalog}
            responses={responses}
            allowed={allowed}
            blocked={problems.length > 0}
            unsavedFile={Boolean(file)}
          />
        </aside>
      </div>
    </div>
  );
}

type FormatCommand = "bold" | "italic" | "underline" | "h1" | "h2" | "p";

const TOOLS: readonly (readonly [FormatCommand, string, string])[] = [
  ["bold", "B", "Bold"],
  ["italic", "I", "Italic"],
  ["underline", "U", "Underline"],
  ["h1", "H1", "Heading 1"],
  ["h2", "H2", "Heading 2"],
  ["p", "¶", "Paragraph"],
];

function Toolbar({ onFormat }: { onFormat: (command: FormatCommand) => void }) {
  return (
    <>
      {TOOLS.map(([cmd, label, title]) => (
        <button
          key={cmd}
          type="button"
          title={title}
          aria-label={title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onFormat(cmd)}
          className={`hover:bg-muted min-w-8 rounded px-2 py-1 text-sm ${cmd === "bold" ? "font-bold" : cmd === "italic" ? "italic" : cmd === "underline" ? "underline" : ""}`}
        >
          {label}
        </button>
      ))}
    </>
  );
}

/** A first template that uses the form's own first answer. */
function starter(catalog: TagEntry[]): string {
  const first = catalog.find((t) => t.group === "Answers");
  return first
    ? STARTER_HTML.replace("answer.name", first.tag)
    : STARTER_HTML.replace("Dear {{answer.name}},", "Hello,");
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-3 text-sm">
      <span className="flex flex-col">
        <span>{label}</span>
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

function PageSetup({
  page,
  onChange,
}: {
  page: DocPage;
  onChange: (p: DocPage) => void;
}) {
  return (
    <div className="grid gap-3 border-t p-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="doc-size">Paper</Label>
        <Select
          value={page.size}
          onValueChange={(v) => onChange({ ...page, size: v as DocPage["size"] })}
        >
          <SelectTrigger id="doc-size" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="A4">A4</SelectItem>
            <SelectItem value="Letter">US Letter</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="doc-margin">Margins (mm)</Label>
        <Input
          id="doc-margin"
          type="number"
          min={0}
          max={50}
          value={page.marginMm}
          onChange={(e) =>
            onChange({
              ...page,
              marginMm: Math.max(
                0,
                Math.min(50, Math.round(Number(e.target.value) || 0)),
              ),
            })
          }
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="doc-header">Header</Label>
        <Input
          id="doc-header"
          maxLength={200}
          value={page.header}
          placeholder="{{workspace.name}}"
          onChange={(e) => onChange({ ...page, header: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="doc-footer">Footer</Label>
        <Input
          id="doc-footer"
          maxLength={200}
          value={page.footer}
          onChange={(e) => onChange({ ...page, footer: e.target.value })}
        />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <Switch
          checked={page.pageNumbers}
          onCheckedChange={(pageNumbers) => onChange({ ...page, pageNumbers })}
        />
        Page numbers in the footer
      </label>
    </div>
  );
}

function WordFile({
  docxName,
  warnings,
  onFile,
  page,
  onPage,
}: {
  docxName: string | null;
  warnings: string[];
  onFile: (f: File | null) => void;
  page: DocPage;
  onPage: (p: DocPage) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="bg-card flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <FileText className="text-muted-foreground size-8" aria-hidden />
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{docxName ?? "No file yet"}</span>
          <span className="text-muted-foreground text-xs">
            A .docx file up to 10 MB. Put tags in it the way you&apos;d type them, like{" "}
            {"{{answer.full_name}}"}.
          </span>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          onClick={() => input.current?.click()}
        >
          <Upload aria-hidden /> {docxName ? "Replace file" : "Upload Word file"}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="sr-only"
          aria-label="Word file"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            if (f && f.size > 10 * 1024 * 1024) {
              toast.error("The file is over 10 MB.");
              return;
            }
            onFile(f);
          }}
        />
      </div>
      {warnings.length > 0 && (
        <ul
          className="border-warning bg-warning/10 rounded-md border px-3 py-2 text-sm"
          role="status"
        >
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">
        Click a tag on the left to copy it, then paste it into the file in Word. The PDF
        uses {page.size} with {page.marginMm} mm margins.
      </p>
      <PageSetup page={page} onChange={onPage} />
    </div>
  );
}

function TagsPanel({
  catalog,
  answerKeys,
  formId,
  onPick,
  wordFile,
  onRenamed,
}: {
  catalog: TagEntry[];
  answerKeys: AnswerKey[];
  formId: string;
  onPick: (text: string) => void;
  wordFile: boolean;
  onRenamed: () => void;
}) {
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newKey, setNewKey] = useState("");
  const [pending, startTransition] = useTransition();
  const q = query.trim().toLowerCase();
  const shown = catalog.filter(
    (t) => !q || t.tag.toLowerCase().includes(q) || t.label.toLowerCase().includes(q),
  );
  const keyOf = new Map(answerKeys.map((a) => [`answer.${a.key}`, a]));

  const rename = (questionId: string) =>
    startTransition(async () => {
      const res = await fetch(`/api/forms/${formId}/document-templates/keys`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ questionId, key: newKey }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        notUpdated?: string[];
      } | null;
      if (!json?.ok) {
        toast.error(json?.message ?? "The key couldn't be renamed.");
        return;
      }
      setRenaming(null);
      toast.success(
        json.notUpdated?.length
          ? `Renamed. Change it by hand in: ${json.notUpdated.join(", ")}.`
          : "Renamed, and the form's templates use the new key.",
      );
      onRenamed();
    });

  return (
    <aside className="bg-card flex max-h-[720px] flex-col gap-2 overflow-hidden rounded-lg border p-3">
      <h2 className="text-sm font-semibold">Tags</h2>
      <div className="relative">
        <Search
          className="text-muted-foreground absolute top-1/2 left-2 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          aria-label="Search tags"
          className="pl-8"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p className="text-muted-foreground text-xs">
        {wordFile
          ? "Click a tag to copy it for your Word file."
          : "Click a tag to put it where the cursor is."}{" "}
        Keys stay when titles change.
      </p>
      <div className="-mx-1 flex flex-col gap-3 overflow-y-auto px-1">
        {GROUPS.map((group) => {
          const tags = shown.filter((t) => t.group === group);
          if (!tags.length) return null;
          return (
            <div key={group} className="flex flex-col gap-1">
              <h3 className="text-muted-foreground text-xs font-semibold">{group}</h3>
              {tags.map((t) => {
                const answer = keyOf.get(t.tag);
                if (answer && renaming === answer.questionId) {
                  return (
                    <form
                      key={t.tag}
                      className="flex gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        rename(answer.questionId);
                      }}
                    >
                      <Input
                        aria-label={`New key for ${t.label}`}
                        autoFocus
                        className="h-8 font-mono text-xs"
                        value={newKey}
                        onChange={(e) => setNewKey(e.target.value)}
                      />
                      <Button size="sm" type="submit" disabled={pending}>
                        OK
                      </Button>
                    </form>
                  );
                }
                return (
                  <div key={t.tag} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onPick(`{{${t.tag}}}`)}
                      className="hover:bg-muted flex min-w-0 flex-1 flex-col rounded px-2 py-1 text-left"
                    >
                      <span className="truncate text-sm">{t.label}</span>
                      <code className="text-muted-foreground truncate text-xs">{`{{${t.tag}}}`}</code>
                    </button>
                    {answer && (
                      <button
                        type="button"
                        title="Rename key"
                        aria-label={`Rename the key for ${t.label}`}
                        className="text-muted-foreground hover:text-foreground rounded p-1 opacity-0 group-hover:opacity-100 focus:opacity-100"
                        onClick={() => {
                          setRenaming(answer.questionId);
                          setNewKey(answer.key);
                        }}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

const SAMPLE = "sample";

function Preview({
  formId,
  templateId,
  kind,
  html,
  page,
  settings,
  catalog,
  responses,
  allowed,
  blocked,
  unsavedFile,
}: {
  formId: string;
  templateId: string | null;
  kind: "html" | "docx";
  html: string;
  page: DocPage;
  settings: DocTemplateSettings;
  catalog: TagEntry[];
  responses: { id: string; label: string }[];
  allowed: boolean;
  blocked: boolean;
  unsavedFile: boolean;
}) {
  const [responseId, setResponseId] = useState<string>(responses[0]?.id ?? SAMPLE);
  const [pdf, setPdf] = useState<{ url: string; info: string; name: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (pdf) URL.revokeObjectURL(pdf.url);
    },
    [pdf],
  );

  // Until a PDF is made: the template with stand-in values, as you type.
  const live = useMemo(() => {
    if (kind !== "html") return null;
    try {
      return documentHtml(renderHtml(html, sampleScope(catalog)));
    } catch {
      return null;
    }
  }, [kind, html, catalog]);

  const make = (format: "pdf" | "docx") =>
    startTransition(async () => {
      setError(null);
      const res = await fetch(`/api/forms/${formId}/document-templates/preview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          templateId: templateId ?? undefined,
          html: kind === "html" ? html : undefined,
          page,
          settings,
          responseId: responseId === SAMPLE ? null : responseId,
          format,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(json?.message ?? "The preview couldn't be made.");
        return;
      }
      const blob = await res.blob();
      const pages = Number(res.headers.get("x-document-pages") || 0);
      const disposition = res.headers.get("content-disposition") ?? "";
      const name = decodeURIComponent(
        /filename\*=UTF-8''([^;]+)/.exec(disposition)?.[1] ?? "",
      );
      const url = URL.createObjectURL(blob);
      if (format === "docx") {
        const a = document.createElement("a");
        a.href = url;
        a.download = name || "preview.docx";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        return;
      }
      setPdf({
        url,
        name: name || "preview.pdf",
        info: `${pages ? `Page 1 of ${pages} · ` : ""}PDF · about ${formatBytes(blob.size)}`,
      });
    });

  const disabled =
    pending || !allowed || blocked || (kind === "docx" && (!templateId || unsavedFile));

  return (
    <div className="bg-card flex flex-col gap-3 rounded-lg border p-3">
      <h2 className="text-sm font-semibold">Preview</h2>
      <Select value={responseId} onValueChange={setResponseId}>
        <SelectTrigger aria-label="Preview with" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SAMPLE}>Sample values</SelectItem>
          {responses.map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {pdf ? (
        <iframe
          title="PDF preview"
          src={pdf.url}
          className="h-80 w-full rounded border"
        />
      ) : live ? (
        <iframe
          title="Preview"
          sandbox=""
          srcDoc={live}
          className="h-80 w-full rounded border bg-white"
        />
      ) : (
        <p className="text-muted-foreground text-xs">
          {kind === "docx" && (!templateId || unsavedFile)
            ? "Save the template to preview it."
            : "Make a preview to see the document."}
        </p>
      )}
      {pdf && <span className="text-muted-foreground text-xs">{pdf.info}</span>}
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => make("pdf")}
          disabled={disabled}
        >
          {pending && <ButtonSpinner />} {pdf ? "Make again" : "Make PDF preview"}
        </Button>
        {pdf && (
          <Button size="sm" variant="ghost" asChild>
            <a href={pdf.url} download={pdf.name}>
              <Download aria-hidden /> Download preview
            </a>
          </Button>
        )}
        {kind === "docx" && settings.output !== "pdf" && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => make("docx")}
            disabled={disabled}
          >
            <Download aria-hidden /> Word file
          </Button>
        )}
      </div>
    </div>
  );
}
