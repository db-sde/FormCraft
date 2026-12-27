"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, ListTree, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { confirmDialog } from "@/components/ui/confirm";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import { useLiveList } from "@/components/shared/use-live-list";
import { cn } from "@/lib/utils";
import {
  csvRows,
  levelsFromHeader,
  listCounts,
  MAX_CSV_BYTES,
  MAX_LEVELS,
  MIN_LEVELS,
  parseList,
  plural,
  previewTree,
  type ListItem,
} from "@/domains/choice-lists/model";
import type { ListSummary } from "@/domains/choice-lists/manage";
import {
  deleteListAction,
  listCsvAction,
  listTextAction,
  refreshSheetListAction,
  saveSheetListAction,
  sheetListHeadersAction,
  sheetListTabsAction,
  sheetSetupAction,
  type SheetSetup,
} from "@/app/(dashboard)/lists/actions";

/**
 * The Lists page (P3 spec 57, screen dep-02): every list with how many
 * forms use it, and the editor: name, levels, then pasted rows, a CSV
 * or a Google Sheet, with a preview of what will be saved.
 */
/** What the editor saved, to show at once (HF-123). */
type SavedList = {
  id: string;
  name: string;
  levels: string[];
  items: number;
  source: "own" | "sheet";
};

export function ListsManager({
  lists: serverLists,
  canEdit,
}: {
  lists: ListSummary[];
  canEdit: boolean;
}) {
  const router = useRouter();
  // Made, changed or deleted here: shown at once, not after a reload
  // (HF-123).
  const live = useLiveList(serverLists);
  const [patches, setPatches] = useState<Record<string, Partial<ListSummary>>>({});
  const lists = live.list.map((l) => (patches[l.id] ? { ...l, ...patches[l.id] } : l));
  const patch = (id: string, changes: Partial<ListSummary>) =>
    setPatches((p) => ({ ...p, [id]: { ...p[id], ...changes } }));
  const [editing, setEditing] = useState<ListSummary | "new" | null>(null);
  const [busy, start] = useTransition();

  const download = (list: ListSummary) =>
    start(async () => {
      const r = await listCsvAction(list.id);
      if (!r.ok) return void toast.error(r.message);
      const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv" }));
      const a = Object.assign(document.createElement("a"), {
        href: url,
        download: r.filename,
      });
      a.click();
      URL.revokeObjectURL(url);
    });

  const remove = (list: ListSummary) =>
    start(async () => {
      const yes = await confirmDialog({
        title: `Delete “${list.name}”?`,
        description: "Its choices are deleted too. Responses keep what they saved.",
        destructive: true,
      });
      if (!yes) return;
      const r = await deleteListAction(list.id);
      if (!r.ok) return void toast.error(r.message);
      toast.success("List deleted.");
      live.remove(list.id);
      router.refresh();
    });

  const refresh = (list: ListSummary) =>
    start(async () => {
      const r = await refreshSheetListAction(list.id);
      if (!r.ok) return void toast.error(r.message);
      toast.success(`Refreshed: ${r.items.toLocaleString()} choices.`);
      patch(list.id, { itemCount: r.items });
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <div>
          <Button onClick={() => setEditing("new")} disabled={busy}>
            <Plus className="size-4" /> New list
          </Button>
        </div>
      )}
      {lists.length === 0 ? (
        <EmptyState
          icon={ListTree}
          title="No lists yet"
          description="Make one from pasted rows, a CSV file or a Google Sheet, then use it in a form's Dependent dropdowns."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="list-cards">
          {lists.map((list) => (
            <li
              key={list.id}
              className="border-ink bg-card flex flex-col gap-1.5 rounded-lg border p-4"
              data-testid="list-card"
            >
              <div className="flex items-start justify-between gap-2">
                <b className="font-heading text-lg">{list.name}</b>
                <span className="text-muted-foreground shrink-0 text-xs font-semibold">
                  {list.usedBy === 0
                    ? "No forms"
                    : `Used by ${list.usedBy} ${list.usedBy === 1 ? "form" : "forms"}`}
                </span>
              </div>
              <span className="text-muted-foreground text-sm">
                {list.levels.join(" › ")} · {list.itemCount.toLocaleString()}{" "}
                {list.itemCount === 1 ? "choice" : "choices"}
              </span>
              {list.source === "sheet" && (
                <span className="text-muted-foreground text-xs">
                  Google Sheet
                  {list.paused
                    ? " · paused until you confirm the sheet"
                    : list.refreshedAt && (
                        <>
                          {" "}
                          · last refreshed{" "}
                          <LocalTime iso={list.refreshedAt} variant="relative" />
                        </>
                      )}
                </span>
              )}
              {list.lastError && (
                <span className="text-destructive text-xs">{list.lastError}</span>
              )}
              <div className="mt-auto flex flex-wrap gap-1 pt-2">
                {canEdit && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditing(list)}
                    disabled={busy}
                  >
                    <Pencil className="size-3.5" /> Edit
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => download(list)}
                  disabled={busy}
                >
                  <Download className="size-3.5" /> CSV
                </Button>
                {canEdit && list.source === "sheet" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => refresh(list)}
                    disabled={busy}
                  >
                    <RefreshCw className="size-3.5" /> Refresh now
                  </Button>
                )}
                {canEdit && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${list.name}`}
                    onClick={() => remove(list)}
                    disabled={busy}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <ListEditor
          list={editing === "new" ? null : editing}
          onClose={(saved) => {
            const was = editing;
            setEditing(null);
            if (!saved) return;
            if (was === "new")
              live.add({
                id: saved.id,
                name: saved.name,
                levels: saved.levels,
                source: saved.source,
                itemCount: saved.items,
                usedBy: 0,
                updatedAt: new Date().toISOString(),
                refreshedAt: null,
                lastError: null,
                paused: false,
                copiedFrom: null,
              });
            else
              patch(saved.id, {
                name: saved.name,
                levels: saved.levels,
                itemCount: saved.items,
              });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

type Source = "paste" | "csv" | "sheet";

export function ListEditor({
  list,
  onClose,
  defaultLevels = ["Product", "Model"],
}: {
  list: ListSummary | null;
  onClose: (saved: SavedList | null) => void;
  defaultLevels?: string[];
}) {
  const [name, setName] = useState(list?.name ?? "");
  const [levels, setLevels] = useState<string[]>(list?.levels ?? defaultLevels);
  const [source, setSource] = useState<Source>(
    list?.source === "sheet" ? "sheet" : "paste",
  );
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileText, setFileText] = useState("");
  const [loadedText, setLoadedText] = useState(false);
  const [saving, start] = useTransition();

  // An existing own list: its rows, to change.
  useEffect(() => {
    if (!list || list.source !== "own" || loadedText) return;
    let live = true;
    listTextAction(list.id).then((r) => {
      if (!live) return;
      setLoadedText(true);
      if (r.ok) setText(r.text);
      else {
        setSource("csv");
        toast.message(r.message);
      }
    });
    return () => {
      live = false;
    };
  }, [list, loadedText]);

  const parsed = useMemo(() => {
    if (source === "sheet") return null;
    const body = source === "csv" ? fileText : text;
    if (!body.trim()) return null;
    return parseList(body, levels, source === "csv" ? "csv" : "paste");
  }, [source, text, fileText, levels]);

  const pickFile = async (f: File | null) => {
    setFile(f);
    if (!f) return setFileText("");
    if (f.size > MAX_CSV_BYTES) {
      toast.error("The file is over 5 MB.");
      setFile(null);
      return;
    }
    const body = await f.text();
    setFileText(body);
    // Level names from the header when they're still the defaults.
    const header = levelsFromHeader(csvRows(body.split(/\r?\n/, 1)[0] ?? "")[0] ?? []);
    if (!list && header.length >= MIN_LEVELS) setLevels(header);
  };

  const save = () =>
    start(async () => {
      const body = new FormData();
      if (list) body.set("id", list.id);
      body.set("name", name);
      body.set("levels", JSON.stringify(levels));
      body.set("format", source === "csv" ? "csv" : "paste");
      if (source === "csv" && file) body.set("file", file);
      else body.set("text", text);
      const res = await fetch("/api/lists/save", { method: "POST", body });
      const r = (await res.json().catch(() => null)) as
        { ok: true; id: string; items: number } | { ok: false; message: string } | null;
      if (!r) return void toast.error("Couldn't save the list. Try again.");
      if (!r.ok) return void toast.error(r.message);
      toast.success(`Saved: ${r.items.toLocaleString()} choices.`);
      onClose({ id: r.id, name: name.trim(), levels, items: r.items, source: "own" });
    });

  const levelsOk =
    levels.length >= MIN_LEVELS &&
    levels.every((l) => l.trim()) &&
    new Set(levels.map((l) => l.trim().toLowerCase())).size === levels.length;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose(null)}>
      <DialogContent
        className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl"
        data-testid="list-editor"
      >
        <DialogHeader>
          <DialogTitle>{list ? "Edit list" : "New list"}</DialogTitle>
          <DialogDescription>
            Anyone filling the form can see these choices.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              List name
              <Input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-semibold">Levels</legend>
              {levels.map((level, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-muted-foreground w-4 text-xs font-bold">
                    {i + 1}
                  </span>
                  <Input
                    aria-label={`Level ${i + 1} name`}
                    value={level}
                    maxLength={40}
                    onChange={(e) =>
                      setLevels(levels.map((l, j) => (j === i ? e.target.value : l)))
                    }
                  />
                  {levels.length > MIN_LEVELS && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove level ${i + 1}`}
                      onClick={() => setLevels(levels.filter((_, j) => j !== i))}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </div>
              ))}
              {levels.length < MAX_LEVELS && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="self-start"
                  onClick={() => setLevels([...levels, `Level ${levels.length + 1}`])}
                >
                  <Plus className="size-3.5" /> Add level
                </Button>
              )}
            </fieldset>
            <div
              role="tablist"
              aria-label="Where the choices come from"
              className="flex gap-1"
            >
              {(
                [
                  ["paste", "Paste"],
                  ["csv", "Upload CSV"],
                  ["sheet", "Google Sheet"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={source === key}
                  disabled={!!list && (list.source === "sheet") !== (key === "sheet")}
                  title={
                    list && (list.source === "sheet") !== (key === "sheet")
                      ? list.source === "sheet"
                        ? "This list comes from a Google Sheet. Make a new list to paste or upload."
                        : "This list was pasted or uploaded. Make a new list to use a Google Sheet."
                      : undefined
                  }
                  onClick={() => setSource(key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm font-semibold disabled:opacity-40",
                    source === key
                      ? "border-foreground bg-foreground text-background"
                      : "border-border",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {list && list.source !== "sheet" && (
              <p className="text-muted-foreground text-xs">
                To use a Google Sheet, make a new list: an existing list keeps its source.
              </p>
            )}
            {source === "paste" && (
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">
                  One row per choice, levels separated by commas or tabs:{" "}
                  <code>Bikes, Kestrel MX 7</code>
                </span>
                <Textarea
                  aria-label="Rows"
                  rows={12}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="font-mono text-xs"
                />
              </label>
            )}
            {source === "csv" && (
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">
                  A header row with a column for each level, up to 5 MB. Optional columns
                  named “{levels[1] ?? "Model"} value” save a value other than the label.
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="CSV file"
                  onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
            {source === "sheet" && (
              <SheetSource
                list={list}
                name={name}
                levels={levels}
                onSaved={(saved) => onClose(saved)}
              />
            )}
          </div>
          {source !== "sheet" && <Preview parsed={parsed} levels={levels} />}
        </div>
        {source !== "sheet" && (
          <DialogFooter>
            <Button variant="ghost" onClick={() => onClose(null)}>
              Cancel
            </Button>
            <Button
              onClick={save}
              disabled={
                saving ||
                !name.trim() ||
                !levelsOk ||
                !parsed ||
                !!parsed.error ||
                !parsed.items.length
              }
            >
              Save list
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Preview({
  parsed,
  levels,
}: {
  parsed: ReturnType<typeof parseList> | null;
  levels: string[];
}) {
  if (!parsed)
    return (
      <aside className="text-muted-foreground border-border rounded-md border p-3 text-sm">
        The preview shows here.
      </aside>
    );
  if (parsed.error)
    return (
      <aside
        className="text-destructive border-border rounded-md border p-3 text-sm"
        role="alert"
      >
        {parsed.error}
      </aside>
    );
  const tree = previewTree(parsed.items as ListItem[]);
  return (
    <aside
      className="border-border flex flex-col gap-2 rounded-md border p-3 text-sm"
      data-testid="list-preview"
    >
      <b>Preview</b>
      <span data-testid="list-counts">{listCounts(parsed.items, levels)}</span>
      <ul className="flex flex-col gap-1.5">
        {tree.slice(0, 8).map((node) => (
          <li key={node.label}>
            <span className="font-semibold">{node.label}</span>{" "}
            <span className="text-muted-foreground text-xs">
              {node.count === 0
                ? `no ${plural(levels[1] ?? "choice", 2)}`
                : `${node.count} ${plural(levels[1] ?? "choice", node.count)}`}
            </span>
            {node.first.length > 0 && (
              <div className="text-muted-foreground text-xs">
                {node.first.join(", ")}
                {node.more ? `, ${node.more} more` : ""}
              </div>
            )}
          </li>
        ))}
        {tree.length > 8 && (
          <li className="text-muted-foreground text-xs">and {tree.length - 8} more</li>
        )}
      </ul>
      {(parsed.skipped > 0 || parsed.problems.length > 0) && (
        <div className="flex flex-col gap-1" data-testid="list-problems">
          {parsed.skipped > 0 && (
            <b className="text-xs">
              {parsed.skipped} {parsed.skipped === 1 ? "row" : "rows"} skipped
            </b>
          )}
          {parsed.problems.slice(0, 20).map((p) => (
            <span key={p} className="text-xs">
              {p}
            </span>
          ))}
        </div>
      )}
    </aside>
  );
}

function SheetSource({
  list,
  name,
  levels,
  onSaved,
}: {
  list: ListSummary | null;
  name: string;
  levels: string[];
  onSaved: (saved: SavedList) => void;
}) {
  const [setup, setSetup] = useState<SheetSetup | null>(null);
  const [connectionId, setConnectionId] = useState("");
  const [link, setLink] = useState("");
  const [sheet, setSheet] = useState<{ spreadsheetId: string; tabs: string[] } | null>(
    null,
  );
  const [tab, setTab] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [columns, setColumns] = useState<{ label: string; value?: string }[]>([]);
  const [busy, start] = useTransition();

  useEffect(() => {
    let live = true;
    sheetSetupAction().then((s) => {
      if (!live) return;
      setSetup(s);
      if (s.connections[0]) setConnectionId(s.connections[0].id);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!setup) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (!setup.allowed)
    return (
      <p
        className="bg-accent rounded-sm px-3 py-2 text-sm"
        data-testid="sheet-lists-plan"
      >
        Lists from Google Sheets are on Pro and up.
      </p>
    );
  if (!setup.connections.length)
    return (
      <p className="text-sm">
        Connect a Google account first: in any form, open Integrations, then Google
        Sheets. Then come back here.
      </p>
    );

  const select = "border-border bg-background h-9 rounded-md border px-2 text-sm";
  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1">
        Google account
        <select
          className={select}
          value={connectionId}
          onChange={(e) => setConnectionId(e.target.value)}
        >
          {setup.connections.map((c) => (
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
                const r = await sheetListTabsAction(connectionId, link);
                if (!r.ok) return void toast.error(r.message);
                setSheet(r);
                setTab(r.tabs[0] ?? "");
              })
            }
          >
            Open
          </Button>
        </div>
      </label>
      {sheet && (
        <label className="flex flex-col gap-1">
          Tab
          <div className="flex gap-2">
            <select
              className={select}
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
                  const r = await sheetListHeadersAction(
                    connectionId,
                    sheet.spreadsheetId,
                    tab,
                  );
                  if (!r.ok) return void toast.error(r.message);
                  setHeaders(r.headers);
                  setColumns(
                    levels.map((l) => ({
                      label:
                        r.headers.find(
                          (h) => h.toLowerCase() === l.trim().toLowerCase(),
                        ) ?? "",
                    })),
                  );
                })
              }
            >
              Read columns
            </Button>
          </div>
        </label>
      )}
      {headers.length > 0 &&
        levels.map((level, i) => (
          <div key={i} className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              {level || `Level ${i + 1}`}
              <select
                className={select}
                value={columns[i]?.label ?? ""}
                onChange={(e) =>
                  setColumns(
                    levels.map((_, j) =>
                      j === i
                        ? { ...columns[j], label: e.target.value }
                        : (columns[j] ?? { label: "" }),
                    ),
                  )
                }
              >
                <option value="">Choose a column</option>
                {headers.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Value (optional)
              <select
                className={select}
                value={columns[i]?.value ?? ""}
                onChange={(e) =>
                  setColumns(
                    levels.map((_, j) =>
                      j === i
                        ? { ...columns[j], value: e.target.value || undefined }
                        : (columns[j] ?? { label: "" }),
                    ),
                  )
                }
              >
                <option value="">Same as the label</option>
                {headers.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </label>
          </div>
        ))}
      {headers.length > 0 && (
        <Button
          className="self-end"
          disabled={
            busy ||
            !name.trim() ||
            columns.length !== levels.length ||
            columns.some((c) => !c?.label)
          }
          onClick={() =>
            start(async () => {
              const r = await saveSheetListAction({
                id: list?.id ?? null,
                name,
                levels,
                connectionId,
                spreadsheetId: sheet!.spreadsheetId,
                tab,
                columns: { levels: columns },
              });
              if (!r.ok) return void toast.error(r.message);
              toast.success(`Saved: ${r.items.toLocaleString()} choices.`);
              onSaved({
                id: r.id,
                name: name.trim(),
                levels,
                items: r.items,
                source: "sheet",
              });
            })
          }
        >
          Save list
        </Button>
      )}
    </div>
  );
}
