"use client";

import { PlanGate, PlanLockNote } from "@/components/shared/plan-gate";
import { useBuilderCapabilities } from "./builder-capabilities";
import { useEffect, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import {
  airtablePickAction,
  getChoiceSourceAction,
  refreshChoiceSourceAction,
  removeChoiceSourceAction,
  saveChoiceSourceAction,
  sheetTabsAction,
  sourceColumnsAction,
  sourceConnectionsAction,
  type ChoiceSourceView,
  type SourceConnections,
} from "@/app/(form)/forms/[id]/(sections)/integrations/source-actions";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { NotSavedAlert, PanelField, Segmented } from "./panel-ui";

type ChoiceQuestion = Extract<
  QuestionV1,
  { type: "single_select" | "multi_select" | "dropdown" }
>;

const NONE = "__none";
const APP: Record<
  "google_sheets" | "airtable",
  { name: string; initials: string; color: string }
> = {
  google_sheets: { name: "Google Sheets", initials: "GS", color: "#0f9d58" },
  airtable: { name: "Airtable", initials: "AT", color: "#18bfff" },
};

function Pick({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
}: {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value ?? undefined} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="h-[38px] w-full" aria-label={label}>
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

function ago(iso: string | null): string {
  if (!iso) return "not yet";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/**
 * Choices from a sheet (P2 spec 11, screen src-01): "Typed by me" or
 * "From a sheet". The builder keeps the first options as its own copy
 * (logic and the canvas read it); respondents get the latest snapshot.
 */
export function SheetChoicesPanel({
  formId,
  question,
  onChange,
}: {
  formId: string;
  question: ChoiceQuestion;
  onChange: (next: QuestionV1) => void;
}) {
  const fromSheet = question.settings.fromSheet === true;
  const capabilities = useBuilderCapabilities();
  const ref = {
    questionId: question.id,
    type: question.type,
    layout: (question.settings as { layout?: string }).layout,
  };
  const [connections, setConnections] = useState<SourceConnections | null>(null);
  const [source, setSource] = useState<ChoiceSourceView | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Draft settings, before "Save and read the sheet".
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [spreadsheet, setSpreadsheet] = useState<{
    id: string;
    title: string;
    tabs: string[];
  } | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  const [bases, setBases] = useState<{ id: string; name: string }[]>([]);
  const [baseId, setBaseId] = useState<string | null>(null);
  const [tables, setTables] = useState<{ id: string; name: string }[]>([]);
  const [tableId, setTableId] = useState<string | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [labelColumn, setLabelColumn] = useState<string | null>(null);
  const [valueColumn, setValueColumn] = useState<string>(NONE);
  const [whereColumn, setWhereColumn] = useState<string>(NONE);
  const [whereOp, setWhereOp] = useState<"equals" | "not_empty">("equals");
  const [whereValue, setWhereValue] = useState("");
  const [sort, setSort] = useState<"sheet" | "az">("sheet");
  const [limit, setLimit] = useState(1000);
  const [refresh, setRefresh] = useState<"15m" | "1h" | "manual">("15m");
  const [editing, setEditing] = useState(false);

  const connection = connections?.connections.find((c) => c.id === connectionId) ?? null;
  const provider = connection?.provider ?? null;

  function adopt(s: ChoiceSourceView) {
    setConnectionId(s.connectionId);
    setLabelColumn(s.mapping.labelColumn);
    setValueColumn(s.mapping.valueColumn ?? NONE);
    setWhereColumn(s.mapping.where?.column ?? NONE);
    setWhereOp(s.mapping.where?.op ?? "equals");
    setWhereValue(s.mapping.where?.value ?? "");
    setSort(s.mapping.sort);
    setLimit(s.mapping.limit);
    setRefresh(s.refresh);
    if (s.provider === "google_sheets") {
      setSpreadsheet({
        id: s.locator.spreadsheetId,
        title: "",
        tabs: [s.locator.sheetTitle],
      });
      setTab(s.locator.sheetTitle);
    } else {
      setBaseId(s.locator.baseId);
      setTableId(s.locator.tableId);
    }
  }
  useEffect(() => {
    if (!fromSheet && source !== undefined) return;
    let live = true;
    void Promise.all([
      sourceConnectionsAction(formId),
      getChoiceSourceAction(formId, ref),
    ]).then(([c, s]) => {
      if (!live) return;
      if ("connections" in c) {
        setConnections(c);
        if (!connectionId && c.connections.length === 1)
          setConnectionId(c.connections[0].id);
      }
      if ("source" in s) {
        setSource(s.source);
        if (s.source) adopt(s.source);
      }
    });
    return () => {
      live = false;
    };
    // Loads once per question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId, question.id, fromSheet]);

  function locator(): Record<string, string> | null {
    if (provider === "google_sheets" && spreadsheet && tab)
      return { spreadsheetId: spreadsheet.id, sheetTitle: tab };
    if (provider === "airtable" && baseId && tableId) return { baseId, tableId };
    return null;
  }

  function loadColumns(loc: Record<string, string>) {
    if (!connectionId || !provider) return;
    start(async () => {
      const r = await sourceColumnsAction(formId, {
        provider,
        connectionId,
        locator: loc,
      });
      if (r.ok) {
        setColumns(r.columns);
        setLabelColumn((c) => (c && r.columns.includes(c) ? c : r.columns[0]));
        setError(null);
      } else setError(r.message);
    });
  }

  /** The builder's copy of the options, from a fresh snapshot. */
  function applyOptions(s: ChoiceSourceView) {
    if (!s.options.length) return;
    const settings = { ...question.settings, fromSheet: true, options: s.options };
    delete (settings as { optionsFrom?: unknown }).optionsFrom;
    onChange({ ...question, settings } as QuestionV1);
  }

  function save() {
    const loc = locator();
    if (!connectionId || !provider || !loc || !labelColumn) {
      setError("Choose the sheet and the label column.");
      return;
    }
    start(async () => {
      const r = await saveChoiceSourceAction(formId, ref, {
        provider,
        connectionId,
        locator: loc,
        mapping: {
          labelColumn,
          valueColumn: valueColumn === NONE ? null : valueColumn,
          where:
            whereColumn === NONE
              ? null
              : { column: whereColumn, op: whereOp, value: whereValue },
          sort,
          limit,
        },
        refresh,
      });
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setSource(r.source);
      setError(r.error ?? null);
      if (!r.error) {
        applyOptions(r.source);
        setEditing(false);
        toast.success(
          `${r.source.count.toLocaleString("en-IN")} options from the sheet.`,
        );
      }
    });
  }

  function setMode(next: "typed" | "sheet") {
    if (next === "sheet") {
      onChange({
        ...question,
        settings: { ...question.settings, fromSheet: true },
      } as QuestionV1);
      setEditing(true);
      return;
    }
    void (async () => {
      if (
        source &&
        !(await confirmDialog({
          title: "Type the options yourself?",
          description:
            "The question keeps the options it has now and stops following the sheet. Old answers keep their labels.",
          confirmLabel: "Stop following the sheet",
        }))
      )
        return;
      if (source) await removeChoiceSourceAction(formId, question.id);
      setSource(null);
      const settings = { ...question.settings };
      delete (settings as { fromSheet?: boolean }).fromSheet;
      onChange({ ...question, settings } as QuestionV1);
    })();
  }

  const modeSwitch = (
    <Segmented
      label="Choices"
      value={fromSheet ? "sheet" : "typed"}
      options={[
        { value: "typed", label: "Typed by me" },
        { value: "sheet", label: "From a sheet" },
      ]}
      onChange={setMode}
    />
  );
  // Pro and up (bug list HF-10, HF-11): locked below it, with the badge
  // and an Upgrade link. One already on can still go back to typed.
  const lockedReason = "Choices from a Google Sheet or Airtable are on Pro and up.";
  if (!fromSheet)
    return (
      <PlanGate
        feature="data_lookups"
        allowed={capabilities.entitlements?.data_lookups !== false}
        reason={lockedReason}
      >
        {modeSwitch}
      </PlanGate>
    );

  if (
    capabilities.entitlements?.data_lookups === false ||
    (connections && !connections.allowed)
  )
    return (
      <>
        {modeSwitch}
        <PlanLockNote
          feature="data_lookups"
          reason={`${lockedReason} Switch back to typed choices or upgrade to publish.`}
        />
      </>
    );

  const returnTo = encodeURIComponent(`/forms/${formId}?question=${question.id}`);
  const showSetup = editing || !source;

  return (
    <>
      {modeSwitch}
      {source && !editing && (
        <SourceSummary
          source={source}
          connectionLabel={connection?.label ?? null}
          pending={pending}
          canManage={connections?.canManage ?? false}
          onEdit={() => {
            setEditing(true);
            const loc = locator();
            if (loc) loadColumns(loc);
          }}
          onRefresh={() =>
            start(async () => {
              const r = await refreshChoiceSourceAction(formId, ref);
              if (!r.ok) return void toast.error(r.message);
              setSource(r.source);
              if (r.error) toast.error("Couldn't refresh", { description: r.error });
              else {
                applyOptions(r.source);
                toast.success("Refreshed.");
              }
            })
          }
        />
      )}
      {showSetup && connections && (
        <>
          <PanelField label="Source">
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
                label: `${APP[c.provider].name} · ${c.label}${c.ok ? "" : " (reconnect)"}`,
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
          </PanelField>
          {connections.canManage && (
            <div className="col-span-full flex flex-wrap gap-2 text-[13px]">
              {connections.connectable.map((p) => (
                <a
                  key={p}
                  className="text-primary font-semibold underline-offset-2 hover:underline"
                  href={`/api/connectors/${p}/authorize?returnTo=${returnTo}`}
                >
                  Connect{" "}
                  {connections.connections.some((c) => c.provider === p)
                    ? "another "
                    : ""}
                  {APP[p].name}
                </a>
              ))}
            </div>
          )}

          {provider === "google_sheets" && (
            <>
              <PanelField
                label="Spreadsheet link"
                hint="Paste the sheet's link from your browser. The connected account must be able to open it."
              >
                <div className="flex gap-2">
                  <Input
                    value={link}
                    placeholder="https://docs.google.com/spreadsheets/d/…"
                    onChange={(e) => setLink(e.target.value)}
                    className="h-[38px] flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending || !link.trim()}
                    onClick={() =>
                      start(async () => {
                        const r = await sheetTabsAction(formId, connectionId!, link);
                        if (!r.ok) return void setError(r.message);
                        setError(null);
                        setSpreadsheet({
                          id: r.spreadsheetId,
                          title: r.title,
                          tabs: r.tabs,
                        });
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
              </PanelField>
              {spreadsheet && (
                <PanelField
                  label={spreadsheet.title ? `Tab in ${spreadsheet.title}` : "Tab"}
                >
                  <Pick
                    label="Tab"
                    value={tab}
                    options={spreadsheet.tabs.map((t) => ({ value: t, label: t }))}
                    onChange={(t) => {
                      setTab(t);
                      loadColumns({ spreadsheetId: spreadsheet.id, sheetTitle: t });
                    }}
                  />
                </PanelField>
              )}
            </>
          )}

          {provider === "airtable" && (
            <>
              <PanelField label="Base" half>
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
              </PanelField>
              <PanelField label="Table" half>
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
              </PanelField>
            </>
          )}

          {columns.length > 0 && (
            <>
              <PanelField label="Label column" hint="What respondents see" half>
                <Pick
                  label="Label column"
                  value={labelColumn}
                  options={columns.map((c) => ({ value: c, label: c }))}
                  onChange={setLabelColumn}
                />
              </PanelField>
              <PanelField label="Value column" hint="Saved with the answer" half>
                <Pick
                  label="Value column"
                  value={valueColumn}
                  options={[
                    { value: NONE, label: "Same as the label" },
                    ...columns.map((c) => ({ value: c, label: c })),
                  ]}
                  onChange={setValueColumn}
                />
              </PanelField>
              <PanelField
                label="Only rows where"
                hint="Use an id column for values, so answers stay linked when a label changes."
              >
                <div className="grid grid-cols-[1fr_auto_1fr] gap-2">
                  <Pick
                    label="Filter column"
                    value={whereColumn}
                    options={[
                      { value: NONE, label: "Every row" },
                      ...columns.map((c) => ({ value: c, label: c })),
                    ]}
                    onChange={setWhereColumn}
                  />
                  <Pick
                    label="Filter rule"
                    value={whereOp}
                    disabled={whereColumn === NONE}
                    options={[
                      { value: "equals", label: "equals" },
                      { value: "not_empty", label: "isn't empty" },
                    ]}
                    onChange={(v) => setWhereOp(v as "equals" | "not_empty")}
                  />
                  <Input
                    aria-label="Filter value"
                    value={whereValue}
                    disabled={whereColumn === NONE || whereOp === "not_empty"}
                    placeholder="Yes"
                    onChange={(e) => setWhereValue(e.target.value)}
                    className="h-[38px]"
                  />
                </div>
              </PanelField>
              <PanelField label="Sort" half>
                <Pick
                  label="Sort"
                  value={sort}
                  options={[
                    { value: "sheet", label: "Sheet order" },
                    { value: "az", label: "A to Z" },
                  ]}
                  onChange={(v) => setSort(v as "sheet" | "az")}
                />
              </PanelField>
              <PanelField label="Refresh" half>
                <Pick
                  label="Refresh"
                  value={refresh}
                  options={[
                    { value: "15m", label: "Every 15 minutes" },
                    { value: "1h", label: "Every hour" },
                    { value: "manual", label: "Only when I press Refresh" },
                  ]}
                  onChange={(v) => setRefresh(v as "15m" | "1h" | "manual")}
                />
              </PanelField>
              <PanelField
                label="Most options"
                hint="1,000 by default, 5,000 at most."
                half
              >
                <Input
                  type="number"
                  min={1}
                  max={5000}
                  value={limit}
                  onChange={(e) =>
                    setLimit(Math.max(1, Math.min(5000, Number(e.target.value) || 1000)))
                  }
                  className="h-[38px]"
                />
              </PanelField>
            </>
          )}
          {error && (
            <div className="col-span-full">
              <NotSavedAlert>{error}</NotSavedAlert>
            </div>
          )}
          <div className="col-span-full flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={pending || !columns.length || !connections.canManage}
              onClick={save}
            >
              {pending && <ButtonSpinner />}
              Save and read the sheet
            </Button>
            {source && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
            )}
          </div>
          {!connections.canManage && (
            <p className="text-muted-foreground col-span-full text-[12.5px]">
              Ask someone who manages integrations to set this up.
            </p>
          )}
        </>
      )}
      {source === undefined && (
        <p className="text-muted-foreground col-span-full text-sm">Loading…</p>
      )}
    </>
  );
}

function SourceSummary({
  source,
  connectionLabel,
  pending,
  canManage,
  onEdit,
  onRefresh,
}: {
  source: ChoiceSourceView;
  connectionLabel: string | null;
  pending: boolean;
  canManage: boolean;
  onEdit: () => void;
  onRefresh: () => void;
}) {
  const app = APP[source.provider];
  return (
    <div className="col-span-full flex flex-col gap-3">
      <div className="border-border flex items-center gap-2.5 rounded-sm border px-3 py-2.5">
        <span
          aria-hidden
          className="grid size-7 shrink-0 place-items-center rounded-[5px] text-[10.5px] font-bold text-white"
          style={{ background: app.color }}
        >
          {app.initials}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13.5px] font-semibold">{app.name}</span>
          <span className="text-muted-foreground truncate text-xs">
            {connectionLabel ??
              (source.connectionId ? "Connected" : "Connection removed")}
            {" · "}
            {source.mapping.labelColumn}
            {source.mapping.valueColumn ? ` → ${source.mapping.valueColumn}` : ""}
          </span>
        </span>
        {canManage && (
          <Button type="button" size="sm" variant="ghost" onClick={onEdit}>
            Change
          </Button>
        )}
      </div>
      {source.paused && (
        <NotSavedAlert>
          This form was copied: press Refresh now to confirm the sheet in this workspace.
        </NotSavedAlert>
      )}
      {source.lastError && (
        <NotSavedAlert>
          Couldn&apos;t refresh: {source.lastError} The form keeps the options it had.
        </NotSavedAlert>
      )}
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-semibold">
          Preview · {source.count.toLocaleString("en-IN")} option
          {source.count === 1 ? "" : "s"}
        </span>
        <span className="text-muted-foreground">
          Last refreshed {ago(source.refreshedAt)}
        </span>
      </div>
      <ul className="border-border divide-border divide-y rounded-sm border text-[13px]">
        {source.preview.map((o) => (
          <li key={o.id} className="flex items-center gap-2 px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate">{o.label}</span>
            {o.value !== o.label && (
              <span className="text-muted-foreground shrink-0 font-mono text-[11.5px]">
                {o.value}
              </span>
            )}
          </li>
        ))}
        {source.count > source.preview.length && (
          <li className="text-muted-foreground px-3 py-1.5">
            {(source.count - source.preview.length).toLocaleString("en-IN")} more
          </li>
        )}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {canManage && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={onRefresh}
          >
            {pending ? <ButtonSpinner /> : <RefreshCw />} Refresh now
          </Button>
        )}
        {source.skipped > 0 && (
          <span className="text-muted-foreground text-[12.5px]">
            {source.skipped} duplicate value{source.skipped === 1 ? " was" : "s were"}{" "}
            skipped
          </span>
        )}
      </div>
      <p className="text-muted-foreground text-[12.5px]">
        Respondents always get this saved copy, so a slow sheet never slows the form. Over
        300 options turns this into a searchable dropdown. Up to{" "}
        {source.mapping.limit.toLocaleString("en-IN")} options are used, 5,000 at most.
      </p>
    </div>
  );
}
