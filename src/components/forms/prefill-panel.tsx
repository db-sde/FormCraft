"use client";

import { PlanLockNote } from "@/components/shared/plan-gate";
import { useEffect, useState, useTransition } from "react";
import { Copy, Download, Lock, Plus, Trash2 } from "lucide-react";
import {
  airtablePickAction,
  getPrefillAction,
  removePrefillAction,
  revealPrefillSecretAction,
  savePrefillAction,
  sheetTabsAction,
  signedLinkAction,
  signedLinksCsvAction,
  sourceColumnsAction,
  sourceConnectionsAction,
  testPrefillAction,
  type PrefillView,
  type SourceConnections,
} from "@/app/(form)/forms/[id]/(sections)/integrations/source-actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { cn } from "cn";

type Question = { id: string; label: string; personal: boolean };
type Field = { column: string; questionId: string; locked: boolean };
type KeyFrom = "signed" | "param" | "hidden";

const APP = { google_sheets: "Google Sheets", airtable: "Airtable" } as const;

function Pick({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  className,
}: {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select value={value ?? undefined} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className={cn("h-[38px] w-full", className)} aria-label={label}>
        <SelectValue placeholder={placeholder ?? "Choose"} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[170px_minmax(0,1fr)] sm:items-start sm:gap-4">
      <div className="pt-2 text-[13.5px] font-semibold">{label}</div>
      <div className="flex min-w-0 flex-col gap-1.5">
        {children}
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </div>
    </div>
  );
}

/**
 * Settings → Prefill from a sheet (P2 spec 11, screen src-02): when the
 * form opens, one row is looked up by a key from the link and the mapped
 * answers are filled in. Only a signed link (pf) fills personal answers.
 */
export function PrefillPanel({
  formId,
  questions,
  hiddenFields,
}: {
  formId: string;
  questions: Question[];
  hiddenFields: string[];
}) {
  const [data, setData] = useState<PrefillView | null>(null);
  const [connections, setConnections] = useState<SourceConnections | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [spreadsheet, setSpreadsheet] = useState<{ id: string; tabs: string[] } | null>(
    null,
  );
  const [tab, setTab] = useState<string | null>(null);
  const [bases, setBases] = useState<{ id: string; name: string }[]>([]);
  const [baseId, setBaseId] = useState<string | null>(null);
  const [tables, setTables] = useState<{ id: string; name: string }[]>([]);
  const [tableId, setTableId] = useState<string | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [keyFrom, setKeyFrom] = useState<KeyFrom>("signed");
  const [keyName, setKeyName] = useState("email");
  const [keyColumn, setKeyColumn] = useState<string | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [onNoMatch, setOnNoMatch] = useState<"empty" | "stop">("empty");
  const [stopMessage, setStopMessage] = useState(
    "We couldn't find your details. Check the link in your email.",
  );
  const [editing, setEditing] = useState(false);

  const connection = connections?.connections.find((c) => c.id === connectionId) ?? null;
  const provider = connection?.provider ?? null;

  function load() {
    void Promise.all([getPrefillAction(formId), sourceConnectionsAction(formId)]).then(
      ([p, c]) => {
        if ("connections" in c) setConnections(c);
        if (!("stats" in p)) return;
        setData(p);
        const s = p.source;
        if (!s) {
          if ("connections" in c && c.connections.length === 1)
            setConnectionId(c.connections[0].id);
          return;
        }
        setConnectionId(s.connectionId);
        setKeyFrom(s.key.from);
        setKeyName(s.key.from === "signed" ? "email" : s.key.name);
        setKeyColumn(s.key.column);
        setFields(s.fields);
        setOnNoMatch(s.onNoMatch);
        if (s.stopMessage) setStopMessage(s.stopMessage);
        if (s.provider === "google_sheets") {
          setSpreadsheet({ id: s.locator.spreadsheetId, tabs: [s.locator.sheetTitle] });
          setTab(s.locator.sheetTitle);
        } else {
          setBaseId(s.locator.baseId);
          setTableId(s.locator.tableId);
        }
      },
    );
  }
  useEffect(load, [formId]);

  function locator(): Record<string, string> | null {
    if (provider === "google_sheets" && spreadsheet && tab)
      return { spreadsheetId: spreadsheet.id, sheetTitle: tab };
    if (provider === "airtable" && baseId && tableId) return { baseId, tableId };
    return null;
  }

  function loadColumns(loc: Record<string, string>, id = connectionId, p = provider) {
    if (!id || !p) return;
    start(async () => {
      const r = await sourceColumnsAction(formId, {
        provider: p,
        connectionId: id,
        locator: loc,
      });
      if (!r.ok) return void setError(r.message);
      setError(null);
      setColumns(r.columns);
      setKeyColumn((k) =>
        k && r.columns.includes(k)
          ? k
          : (r.columns.find((c) => /e-?mail|id\b/i.test(c)) ?? r.columns[0]),
      );
    });
  }

  if (!data || !connections)
    return <p className="text-muted-foreground text-sm">Loading…</p>;

  const header = (
    <div className="flex flex-col gap-1">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        Prefill from a sheet
        <span className="bg-secondary text-secondary-foreground rounded-full px-2 py-0.5 text-[11px] font-bold">
          PRO
        </span>
      </h2>
      <p className="text-muted-foreground text-sm">
        When the form opens, we look up one row and fill the answers we know. Only the
        columns you map are read.
      </p>
    </div>
  );

  if (!data.allowed)
    return (
      <div className="flex flex-col gap-4">
        {header}
        {/* Badge, reason and Upgrade (retest HF-11). */}
        <PlanLockNote
          feature="data_lookups"
          reason="Prefill from Google Sheets or Airtable isn't on your plan."
        />
      </div>
    );

  const s = data.source;
  const showSetup = editing || !s;
  const personalUnsigned =
    keyFrom !== "signed" &&
    fields.some((f) => questions.find((q) => q.id === f.questionId)?.personal);
  const returnTo = encodeURIComponent(`/forms/${formId}/settings?section=prefill`);

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      {header}
      {s?.lastError && (
        <div
          role="alert"
          className="rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3 py-2.5 text-[13.5px] text-[var(--alert-error-fg)]"
        >
          Prefill can&apos;t read the sheet: {s.lastError} Until it&apos;s fixed the form
          opens empty.
        </div>
      )}
      {s && !showSetup && (
        <div className="border-border bg-card flex flex-wrap items-center gap-3 rounded-lg border p-3.5">
          <span className="min-w-0 flex-1 text-sm">
            <b>{APP[s.provider]}</b> · looks up{" "}
            {s.key.from === "signed"
              ? "the signed link key (pf)"
              : s.key.from === "param"
                ? `?${s.key.name}=`
                : `the hidden field ${s.key.name}`}{" "}
            in <b>{s.key.column}</b> and fills {s.fields.length} answer
            {s.fields.length === 1 ? "" : "s"}.
          </span>
          {data.canManage && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditing(true);
                  const loc = locator();
                  if (loc) loadColumns(loc);
                }}
              >
                Change
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Turn off prefill"
                onClick={async () => {
                  if (
                    await confirmDialog({
                      title: "Turn off prefill from a sheet?",
                      description: "Links made for it keep opening the form, empty.",
                      confirmLabel: "Turn off",
                      destructive: true,
                    })
                  )
                    start(async () => {
                      await removePrefillAction(formId);
                      setData({ ...data, source: null });
                      setFields([]);
                    });
                }}
              >
                <Trash2 />
              </Button>
            </>
          )}
        </div>
      )}

      {showSetup && (
        <div className="flex flex-col gap-4">
          <Row label="Source">
            <Pick
              label="Source"
              value={connectionId}
              placeholder={
                connections.connections.length
                  ? "Choose an account"
                  : "Nothing connected yet"
              }
              options={connections.connections.map((c) => ({
                value: c.id,
                label: `${APP[c.provider]} · ${c.label}${c.ok ? "" : " (reconnect)"}`,
              }))}
              onChange={(v) => {
                setConnectionId(v);
                setSpreadsheet(null);
                setTab(null);
                setBaseId(null);
                setTableId(null);
                setColumns([]);
                const c = connections.connections.find((x) => x.id === v);
                if (c?.provider === "airtable")
                  start(async () => {
                    const r = await airtablePickAction(formId, v);
                    if (r.ok) setBases(r.items);
                    else setError(r.message);
                  });
              }}
            />
            {data.canManage && (
              <span className="flex flex-wrap gap-3 text-[13px]">
                {connections.connectable.map((p) => (
                  <a
                    key={p}
                    className="text-primary font-semibold hover:underline"
                    href={`/api/connectors/${p}/authorize?returnTo=${returnTo}`}
                  >
                    Connect {APP[p]}
                  </a>
                ))}
              </span>
            )}
          </Row>
          {provider === "google_sheets" && (
            <Row
              label="Spreadsheet"
              hint="Paste the sheet's link. The connected account must be able to open it."
            >
              <div className="flex gap-2">
                <Input
                  value={link}
                  placeholder="https://docs.google.com/spreadsheets/d/…"
                  onChange={(e) => setLink(e.target.value)}
                  className="h-[38px] flex-1"
                />
                <Button
                  variant="outline"
                  disabled={pending || !link.trim()}
                  onClick={() =>
                    start(async () => {
                      const r = await sheetTabsAction(formId, connectionId!, link);
                      if (!r.ok) return void setError(r.message);
                      setSpreadsheet({ id: r.spreadsheetId, tabs: r.tabs });
                      setTab(r.tabs[0]);
                      loadColumns({
                        spreadsheetId: r.spreadsheetId,
                        sheetTitle: r.tabs[0],
                      });
                    })
                  }
                >
                  Open
                </Button>
              </div>
              {spreadsheet && (
                <Pick
                  label="Tab"
                  value={tab}
                  options={spreadsheet.tabs.map((t) => ({ value: t, label: t }))}
                  onChange={(t) => {
                    setTab(t);
                    loadColumns({ spreadsheetId: spreadsheet.id, sheetTitle: t });
                  }}
                />
              )}
            </Row>
          )}
          {provider === "airtable" && (
            <Row label="Base and table">
              <div className="grid grid-cols-2 gap-2">
                <Pick
                  label="Base"
                  value={baseId}
                  options={bases.map((b) => ({ value: b.id, label: b.name }))}
                  onChange={(b) => {
                    setBaseId(b);
                    setTableId(null);
                    start(async () => {
                      const r = await airtablePickAction(formId, connectionId!, b);
                      if (r.ok) setTables(r.items);
                      else setError(r.message);
                    });
                  }}
                />
                <Pick
                  label="Table"
                  value={tableId}
                  disabled={!baseId}
                  options={tables.map((t) => ({ value: t.id, label: t.name }))}
                  onChange={(t) => {
                    setTableId(t);
                    loadColumns({ baseId: baseId!, tableId: t });
                  }}
                />
              </div>
            </Row>
          )}
          {columns.length > 0 && (
            <>
              <Row
                label="Look up by"
                hint={
                  keyFrom === "signed"
                    ? "Made by your email tool or an integration, or with the link maker below."
                    : keyFrom === "param"
                      ? `The form's link with ?${keyName || "email"}=…`
                      : "A hidden field the link or embed fills."
                }
              >
                <div className="grid grid-cols-2 gap-2">
                  <Pick
                    label="Look up by"
                    value={keyFrom}
                    options={[
                      { value: "signed", label: "Signed link key (pf)" },
                      { value: "param", label: "Link parameter" },
                      ...(hiddenFields.length
                        ? [{ value: "hidden", label: "Hidden field" }]
                        : []),
                    ]}
                    onChange={(v) => {
                      setKeyFrom(v as KeyFrom);
                      if (v === "hidden") setKeyName(hiddenFields[0]);
                    }}
                  />
                  {keyFrom === "param" && (
                    <Input
                      aria-label="Parameter name"
                      value={keyName}
                      maxLength={40}
                      onChange={(e) =>
                        setKeyName(e.target.value.replace(/[^A-Za-z0-9_-]/g, ""))
                      }
                      className="h-[38px]"
                    />
                  )}
                  {keyFrom === "hidden" && (
                    <Pick
                      label="Hidden field"
                      value={keyName}
                      options={hiddenFields.map((h) => ({ value: h, label: h }))}
                      onChange={setKeyName}
                    />
                  )}
                </div>
              </Row>
              <Row label="Match it to column" hint="Exact, ignoring case and spaces.">
                <Pick
                  label="Match it to column"
                  value={keyColumn}
                  options={columns.map((c) => ({ value: c, label: c }))}
                  onChange={setKeyColumn}
                />
              </Row>
              <Row label="Fill these answers">
                <div className="flex flex-col gap-2">
                  {fields.map((f, i) => {
                    const q = questions.find((x) => x.id === f.questionId);
                    return (
                      <div
                        key={i}
                        className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-2"
                      >
                        <Pick
                          label={`Column ${i + 1}`}
                          value={f.column}
                          options={columns.map((c) => ({ value: c, label: c }))}
                          onChange={(v) =>
                            setFields(
                              fields.map((x, j) => (j === i ? { ...x, column: v } : x)),
                            )
                          }
                        />
                        <Pick
                          label={`Question ${i + 1}`}
                          value={f.questionId}
                          options={questions.map((x) => ({
                            value: x.id,
                            label: x.personal ? `${x.label} (personal)` : x.label,
                          }))}
                          onChange={(v) =>
                            setFields(
                              fields.map((x, j) =>
                                j === i ? { ...x, questionId: v } : x,
                              ),
                            )
                          }
                          className={cn(
                            q?.personal && keyFrom !== "signed" && "border-destructive",
                          )}
                        />
                        <Pick
                          label={`Respondent can change ${i + 1}`}
                          value={f.locked ? "locked" : "change"}
                          options={[
                            { value: "change", label: "Can change" },
                            { value: "locked", label: "Locked" },
                          ]}
                          onChange={(v) =>
                            setFields(
                              fields.map((x, j) =>
                                j === i ? { ...x, locked: v === "locked" } : x,
                              ),
                            )
                          }
                          className="w-[130px]"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove mapping ${i + 1}`}
                          onClick={() => setFields(fields.filter((_, j) => j !== i))}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                  {fields.length < 20 && questions.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      onClick={() =>
                        setFields([
                          ...fields,
                          {
                            column: columns.find((c) => c !== keyColumn) ?? columns[0],
                            questionId:
                              questions.find(
                                (q) => !fields.some((f) => f.questionId === q.id),
                              )?.id ?? questions[0].id,
                            locked: false,
                          },
                        ])
                      }
                    >
                      <Plus /> Map {fields.length ? "another" : "a"} column
                    </Button>
                  )}
                </div>
              </Row>
              <Row label="If no row matches">
                <Pick
                  label="If no row matches"
                  value={onNoMatch}
                  options={[
                    { value: "empty", label: "Show the form empty" },
                    { value: "stop", label: "Show a message and stop" },
                  ]}
                  onChange={(v) => setOnNoMatch(v as "empty" | "stop")}
                />
                {onNoMatch === "stop" && (
                  <Textarea
                    aria-label="Message"
                    value={stopMessage}
                    maxLength={300}
                    onChange={(e) => setStopMessage(e.target.value)}
                  />
                )}
              </Row>
              <div
                className={cn(
                  "flex gap-2.5 rounded-sm px-3 py-2.5 text-[13px] leading-[1.45]",
                  personalUnsigned
                    ? "border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]"
                    : "bg-[var(--alert-info-bg)] text-[var(--alert-info-fg)]",
                )}
              >
                <Lock className="mt-0.5 size-4 shrink-0" />
                <span>
                  <b>Personal answers need a signed link.</b> A plain <code>?email=</code>{" "}
                  link can only fill non-personal answers like plan or city, so nobody can
                  see someone else&apos;s details by changing the email.
                </span>
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              disabled={
                pending ||
                !columns.length ||
                !keyColumn ||
                !fields.length ||
                !data.canManage
              }
              onClick={() =>
                start(async () => {
                  const loc = locator();
                  if (!loc || !provider || !connectionId || !keyColumn) return;
                  const r = await savePrefillAction(formId, {
                    provider,
                    connectionId,
                    locator: loc,
                    key: {
                      from: keyFrom,
                      name: keyFrom === "signed" ? "pf" : keyName,
                      column: keyColumn,
                    },
                    fields,
                    onNoMatch,
                    stopMessage: onNoMatch === "stop" ? stopMessage : null,
                  });
                  if (!r.ok) return void setError(r.message);
                  setError(null);
                  setEditing(false);
                  toast.success("Prefill saved. Test a lookup below.");
                  load();
                })
              }
            >
              {pending && <ButtonSpinner />}
              Save
            </Button>
            {s && (
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            )}
          </div>
        </div>
      )}

      {s && !editing && data.canManage && (
        <Tools formId={formId} signed={s.key.from === "signed"} />
      )}

      {s && (
        <p className="text-muted-foreground text-[13px]">
          Last 7 days: <b>{data.stats.lookups.toLocaleString("en-US")}</b> lookups ·{" "}
          {data.stats.noMatch} no match · {data.stats.timeouts} timeouts
        </p>
      )}
    </div>
  );
}

function Tools({ formId, signed }: { formId: string; signed: boolean }) {
  const [pending, start] = useTransition();
  const [testKey, setTestKey] = useState("");
  const [test, setTest] = useState<{
    found: { label: string; value: string }[] | null;
    ms: number;
  } | null>(null);
  const [linkKey, setLinkKey] = useState("");
  const [madeLink, setMadeLink] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <section className="border-border flex flex-col gap-2.5 rounded-lg border p-3.5">
        <h3 className="text-sm font-semibold">Test a lookup</h3>
        <div className="flex gap-2">
          <Input
            aria-label="Key to look up"
            value={testKey}
            placeholder="priya.shah@example.com"
            onChange={(e) => setTestKey(e.target.value)}
            className="h-[38px] flex-1"
          />
          <Button
            variant="outline"
            disabled={pending || !testKey.trim()}
            onClick={() =>
              start(async () => {
                const r = await testPrefillAction(formId, testKey);
                if (!r.ok) return void toast.error(r.message);
                setTest({ found: r.found, ms: r.ms });
              })
            }
          >
            Look up
          </Button>
        </div>
        {test && (
          <>
            {test.found ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13.5px]">
                {test.found.map((f) => (
                  <div key={f.label} className="contents">
                    <dt className="text-muted-foreground">{f.label}</dt>
                    <dd className="font-medium">{f.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm">No row matches that key.</p>
            )}
            <p className="text-muted-foreground text-xs">
              Found in {(test.ms / 1000).toFixed(1)} s. Lookups give up after 3 seconds
              and open the form empty.
            </p>
          </>
        )}
      </section>

      {signed && (
        <section className="border-border flex flex-col gap-2.5 rounded-lg border p-3.5">
          <h3 className="text-sm font-semibold">Signed links</h3>
          <p className="text-muted-foreground text-[13px]">
            Each person needs their own link. Make one here, or download a link for every
            row for your email tool&apos;s mail merge.
          </p>
          <div className="flex gap-2">
            <Input
              aria-label="Key for the link"
              value={linkKey}
              placeholder="Their email, or the key in your sheet"
              onChange={(e) => setLinkKey(e.target.value)}
              className="h-[38px] flex-1"
            />
            <Button
              variant="outline"
              disabled={pending || !linkKey.trim()}
              onClick={() =>
                start(async () => {
                  const r = await signedLinkAction(formId, linkKey);
                  if (!r.ok) return void toast.error(r.message);
                  setMadeLink(r.link);
                })
              }
            >
              Make link
            </Button>
          </div>
          {madeLink && (
            <div className="bg-muted flex items-center gap-2 rounded-sm px-3 py-2">
              <code className="min-w-0 flex-1 truncate text-[12.5px]">{madeLink}</code>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(madeLink);
                  toast.success("Link copied.");
                }}
              >
                <Copy /> Copy
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await signedLinksCsvAction(formId);
                  if (!r.ok) return void toast.error(r.message);
                  const url = URL.createObjectURL(
                    new Blob([r.csv], { type: "text/csv" }),
                  );
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "prefilled-links.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                  toast.success(`${r.rows.toLocaleString("en-US")} links in the CSV.`);
                })
              }
            >
              <Download /> CSV of links for every row
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  if (secret) return setSecret(null);
                  const r = await revealPrefillSecretAction(formId);
                  if (!r.ok) return void toast.error(r.message);
                  setSecret(r.secret);
                })
              }
            >
              {secret ? "Hide the link secret" : "Link secret for integrations"}
            </Button>
          </div>
          {secret && (
            <div className="flex flex-col gap-1.5 text-[12.5px]">
              <code className="bg-muted rounded-sm px-3 py-2 break-all">{secret}</code>
              <p className="text-muted-foreground">
                To make a link yourself: <code>pf</code> = base64url(key) + &quot;.&quot;
                + base64url(HMAC-SHA256(secret, &quot;{formId}:&quot; + key)), with the
                key trimmed. Keep the secret private: anyone with it can make links.
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
