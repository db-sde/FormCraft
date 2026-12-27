"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  contactsFromTable,
  csvTable,
  decodeCsv,
  guessMapping,
  importReport,
  MAX_CSV_BYTES,
  MAX_CUSTOM_FIELDS,
  type CsvMapping,
} from "@/domains/surveys/model";
import {
  createResponsesListAction,
  createSheetListAction,
  responseSourcesAction,
  sheetHeadersAction,
  sheetSetupAction,
  sheetTabsAction,
} from "@/app/(dashboard)/contacts/actions";

type Source = "csv" | "responses" | "sheet";
const select = "border-border bg-background h-9 rounded-md border px-2 text-sm";

/**
 * A new contact list (P3 spec 40), from one of three sources: a CSV
 * (columns mapped to Email, names and up to 20 custom fields, with the
 * permission tick), past responses (forms, their email question, and
 * optionally a name and a consent question) or a connected Google Sheet.
 * With `listId`, adds a CSV to an existing list instead.
 */
export function NewListDialog({
  onClose,
  onCreated,
  listId,
  listName,
}: {
  onClose: (id: string | null) => void;
  /** A new list was made, before the page has it. */
  onCreated?: (id: string) => void;
  listId?: string;
  listName?: string;
}) {
  const [source, setSource] = useState<Source>("csv");
  const [name, setName] = useState("");
  const done = (id: string | null) => {
    if (id) onCreated?.(id);
    onClose(id);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose(null)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{listId ? `Add to ${listName}` : "New list"}</DialogTitle>
          <DialogDescription>
            {listId
              ? "Upload a CSV. People already on the list are merged, never duplicated."
              : "A contact belongs to the workspace and can be on many lists."}
          </DialogDescription>
        </DialogHeader>
        {!listId && (
          <>
            <label className="flex flex-col gap-1 text-sm">
              Name
              <Input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                placeholder="Active customers, Pune"
              />
            </label>
            <div role="tablist" className="flex flex-wrap gap-1.5">
              {(
                [
                  ["csv", "Upload a CSV"],
                  ["responses", "From past responses"],
                  ["sheet", "From a Google Sheet"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={source === key}
                  onClick={() => setSource(key)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[13px] font-medium",
                    source === key
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card hover:bg-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {source === "csv" && (
          <CsvSource name={name} listId={listId} onDone={onClose} onCreated={onCreated} />
        )}
        {source === "responses" && <ResponsesSource name={name} onDone={done} />}
        {source === "sheet" && <SheetSourcePicker name={name} onDone={done} />}
      </DialogContent>
    </Dialog>
  );
}

function CsvSource({
  name,
  listId,
  onDone,
  onCreated,
}: {
  name: string;
  listId?: string;
  onDone: (id: string | null) => void;
  onCreated?: (id: string) => void;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [table, setTable] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [permission, setPermission] = useState(false);
  const [busy, start] = useTransition();
  const [report, setReport] = useState<string | null>(null);

  const header = table?.[0] ?? [];
  const preview = useMemo(
    () => (table && mapping ? contactsFromTable(table, mapping) : null),
    [table, mapping],
  );

  async function pick(f: File | null) {
    setFile(f);
    setTable(null);
    setMapping(null);
    setReport(null);
    if (!f) return;
    if (f.size > MAX_CSV_BYTES) return void toast.error("The file is over 10 MB.");
    const t = csvTable(decodeCsv(new Uint8Array(await f.arrayBuffer())));
    if (t.length < 2) return void toast.error("The file has no rows under its header.");
    setTable(t);
    const guess = guessMapping(t[0]!);
    setMapping({
      email: guess.email ?? 0,
      firstName: guess.firstName,
      lastName: guess.lastName,
      fields: [],
    });
  }

  const columnSelect = (
    value: number | null | undefined,
    onChange: (v: number | null) => void,
    optional: boolean,
    label: string,
  ) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <select
        className={select}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      >
        {optional && <option value="">None</option>}
        {header.map((h, i) => (
          <option key={i} value={i}>
            {h || `Column ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  );

  const used = new Set(
    [mapping?.email, mapping?.firstName, mapping?.lastName].filter(
      (x): x is number => typeof x === "number",
    ),
  );

  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1">
        CSV file (UTF-8 or UTF-16, up to 10 MB and 50,000 rows)
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          data-testid="contacts-csv-file"
          onChange={(e) => void pick(e.target.files?.[0] ?? null)}
          className="text-sm"
        />
      </label>
      {table && mapping && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {columnSelect(
              mapping.email,
              (v) => setMapping({ ...mapping, email: v ?? 0 }),
              false,
              "Email",
            )}
            {columnSelect(
              mapping.firstName,
              (v) => setMapping({ ...mapping, firstName: v }),
              true,
              "First name",
            )}
            {columnSelect(
              mapping.lastName,
              (v) => setMapping({ ...mapping, lastName: v }),
              true,
              "Last name",
            )}
          </div>
          {header.some((_, i) => !used.has(i)) && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1">Custom fields (up to {MAX_CUSTOM_FIELDS})</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {header.map((h, i) =>
                  used.has(i) || !h.trim() ? null : (
                    <label key={i} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={mapping.fields.some((f) => f.column === i)}
                        disabled={
                          !mapping.fields.some((f) => f.column === i) &&
                          mapping.fields.length >= MAX_CUSTOM_FIELDS
                        }
                        onChange={(e) =>
                          setMapping({
                            ...mapping,
                            fields: e.target.checked
                              ? [
                                  ...mapping.fields,
                                  {
                                    column: i,
                                    name:
                                      h
                                        .trim()
                                        .replace(/[^A-Za-z0-9_ ]/g, "")
                                        .slice(0, 40) || `Field ${i + 1}`,
                                  },
                                ]
                              : mapping.fields.filter((f) => f.column !== i),
                          })
                        }
                      />
                      {h}
                    </label>
                  ),
                )}
              </div>
            </fieldset>
          )}
          {preview && (
            <p className="text-muted-foreground" data-testid="contacts-csv-preview">
              {importReport(preview.rows.length, preview.skipped).replace(
                " added",
                " to add",
              )}
            </p>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={permission}
              onChange={(e) => setPermission(e.target.checked)}
              className="mt-0.5"
            />
            I have permission to email these people
          </label>
        </>
      )}
      {report && (
        <p role="status" data-testid="contacts-import-report" className="font-medium">
          {report}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={() => onDone(null)}>
          {report ? "Close" : "Cancel"}
        </Button>
        {!report && (
          <Button
            disabled={
              busy || !file || !mapping || !permission || (!listId && !name.trim())
            }
            onClick={() =>
              start(async () => {
                const body = new FormData();
                body.set("file", file!);
                body.set("mapping", JSON.stringify(mapping));
                body.set("permission", permission ? "yes" : "no");
                if (listId) body.set("listId", listId);
                else body.set("name", name.trim());
                const res = await fetch("/api/contacts/import", { method: "POST", body });
                const r = (await res.json().catch(() => null)) as
                  | { ok: true; id: string; report: string }
                  | { ok: false; message: string }
                  | null;
                if (!r || !r.ok)
                  return void toast.error(r?.message ?? "The import didn't work.");
                setReport(r.report);
                toast.success(r.report);
                router.refresh();
                if (!listId) {
                  onCreated?.(r.id);
                  router.push(`/contacts?list=${r.id}`);
                }
              })
            }
          >
            {busy ? "Importing…" : "Import"}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}

type FormChoice = {
  id: string;
  title: string;
  email: { id: string; label: string }[];
  name: { id: string; label: string }[];
  consent: { id: string; label: string }[];
};

function ResponsesSource({
  name,
  onDone,
}: {
  name: string;
  onDone: (id: string | null) => void;
}) {
  const router = useRouter();
  const [forms, setForms] = useState<FormChoice[] | null>(null);
  const [picked, setPicked] = useState<
    Record<string, { email: string; name: string; consent: string }>
  >({});
  const [busy, start] = useTransition();

  useEffect(() => {
    responseSourcesAction().then((r) => {
      if (!r.ok) return void toast.error(r.message);
      setForms(r.forms);
    });
  }, []);

  if (!forms) return <p className="text-muted-foreground text-sm">Loading your forms…</p>;
  if (!forms.length)
    return (
      <p className="text-muted-foreground text-sm">
        None of your published forms asks for an email address yet.
      </p>
    );
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-muted-foreground">
        People who completed these forms. Pick a consent question to add only people who
        ticked it. New responses are read again before each send.
      </p>
      {forms.map((f) => {
        const p = picked[f.id];
        return (
          <div key={f.id} className="border-border rounded-md border p-3">
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={Boolean(p)}
                disabled={!p && Object.keys(picked).length >= 10}
                onChange={(e) =>
                  setPicked((all) => {
                    const next = { ...all };
                    if (e.target.checked)
                      next[f.id] = { email: f.email[0]!.id, name: "", consent: "" };
                    else delete next[f.id];
                    return next;
                  })
                }
              />
              {f.title}
            </label>
            {p && (
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {(
                  [
                    ["email", "Email question", f.email, false],
                    ["name", "Name question", f.name, true],
                    ["consent", "Consent question", f.consent, true],
                  ] as const
                ).map(([key, label, options, optional]) => (
                  <label key={key} className="flex flex-col gap-1">
                    {label}
                    <select
                      className={select}
                      value={p[key]}
                      onChange={(e) =>
                        setPicked((all) => ({
                          ...all,
                          [f.id]: { ...p, [key]: e.target.value },
                        }))
                      }
                    >
                      {optional && <option value="">None</option>}
                      {options.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <DialogFooter>
        <Button variant="outline" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button
          disabled={busy || !name.trim() || !Object.keys(picked).length}
          onClick={() =>
            start(async () => {
              const r = await createResponsesListAction({
                name,
                source: {
                  forms: Object.entries(picked).map(([formId, p]) => ({
                    formId,
                    email: p.email,
                    name: p.name || null,
                    consent: p.consent || null,
                  })),
                },
              });
              if (!r.ok) return void toast.error(r.message);
              toast.success(r.report);
              router.refresh();
              router.push(`/contacts?list=${r.id}`);
              onDone(r.id);
            })
          }
        >
          {busy ? "Reading responses…" : "Create list"}
        </Button>
      </DialogFooter>
    </div>
  );
}

function SheetSourcePicker({
  name,
  onDone,
}: {
  name: string;
  onDone: (id: string | null) => void;
}) {
  const router = useRouter();
  const [connections, setConnections] = useState<{ id: string; label: string }[] | null>(
    null,
  );
  const [connectionId, setConnectionId] = useState("");
  const [link, setLink] = useState("");
  const [sheet, setSheet] = useState<{ spreadsheetId: string; tabs: string[] } | null>(
    null,
  );
  const [tab, setTab] = useState("");
  const [headers, setHeaders] = useState<string[] | null>(null);
  const [cols, setCols] = useState({
    email: "",
    firstName: "",
    lastName: "",
    fields: [] as string[],
  });
  const [busy, start] = useTransition();

  useEffect(() => {
    sheetSetupAction().then((r) => {
      if (!r.ok) return void toast.error(r.message);
      setConnections(r.connections);
      if (r.connections[0]) setConnectionId(r.connections[0].id);
    });
  }, []);

  if (!connections) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (!connections.length)
    return (
      <p className="text-muted-foreground text-sm">
        Connect Google Sheets in a form&apos;s Integrations first, then come back here.
      </p>
    );
  const guess = (list: string[]) => {
    const g = guessMapping(list);
    setCols({
      email: g.email !== null ? list[g.email]! : (list[0] ?? ""),
      firstName: g.firstName !== null ? list[g.firstName]! : "",
      lastName: g.lastName !== null ? list[g.lastName]! : "",
      fields: [],
    });
  };
  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1">
        Google account
        <select
          className={select}
          value={connectionId}
          onChange={(e) => setConnectionId(e.target.value)}
        >
          {connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Sheet link
        <div className="flex gap-2">
          <Input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/…"
          />
          <Button
            variant="outline"
            disabled={busy || !link.trim()}
            onClick={() =>
              start(async () => {
                const r = await sheetTabsAction(connectionId, link);
                if (!r.ok) return void toast.error(r.message);
                setSheet(r);
                setTab(r.tabs[0] ?? "");
                setHeaders(null);
              })
            }
          >
            Open
          </Button>
        </div>
      </label>
      {sheet && (
        <label className="flex flex-col gap-1">
          Tab (its first row names the columns)
          <div className="flex gap-2">
            <select
              className={cn(select, "flex-1")}
              value={tab}
              onChange={(e) => setTab(e.target.value)}
            >
              {sheet.tabs.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <Button
              variant="outline"
              disabled={busy || !tab}
              onClick={() =>
                start(async () => {
                  const r = await sheetHeadersAction(
                    connectionId,
                    sheet.spreadsheetId,
                    tab,
                  );
                  if (!r.ok) return void toast.error(r.message);
                  setHeaders(r.headers);
                  guess(r.headers);
                })
              }
            >
              Read columns
            </Button>
          </div>
        </label>
      )}
      {headers && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["email", "Email", false],
                ["firstName", "First name", true],
                ["lastName", "Last name", true],
              ] as const
            ).map(([key, label, optional]) => (
              <label key={key} className="flex flex-col gap-1">
                {label}
                <select
                  className={select}
                  value={cols[key]}
                  onChange={(e) => setCols({ ...cols, [key]: e.target.value })}
                >
                  {optional && <option value="">None</option>}
                  {headers.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1.5">
            <legend className="mb-1">Custom fields</legend>
            {headers
              .filter((h) => ![cols.email, cols.firstName, cols.lastName].includes(h))
              .map((h) => (
                <label key={h} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={cols.fields.includes(h)}
                    onChange={(e) =>
                      setCols({
                        ...cols,
                        fields: e.target.checked
                          ? [...cols.fields, h].slice(0, MAX_CUSTOM_FIELDS)
                          : cols.fields.filter((x) => x !== h),
                      })
                    }
                  />
                  {h}
                </label>
              ))}
          </fieldset>
        </>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button
          disabled={busy || !name.trim() || !headers || !cols.email}
          onClick={() =>
            start(async () => {
              const r = await createSheetListAction({
                name,
                source: {
                  connectionId,
                  spreadsheetId: sheet!.spreadsheetId,
                  tab,
                  email: cols.email,
                  firstName: cols.firstName || null,
                  lastName: cols.lastName || null,
                  fields: cols.fields,
                },
              });
              if (!r.ok) return void toast.error(r.message);
              toast.success(r.report);
              router.refresh();
              router.push(`/contacts?list=${r.id}`);
              onDone(r.id);
            })
          }
        >
          {busy ? "Reading the Sheet…" : "Create list"}
        </Button>
      </DialogFooter>
    </div>
  );
}
