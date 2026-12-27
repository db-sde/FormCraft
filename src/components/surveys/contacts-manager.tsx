"use client";

import { useState, useTransition } from "react";
import { PlanLockNote } from "@/components/shared/plan-gate";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Contact, Download, Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { confirmDialog } from "@/components/ui/confirm";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ContactItem, ListSummary } from "@/domains/surveys/contacts";
import { CONTACTS_PAGE_SIZE, fieldKey } from "@/domains/surveys/model";
import { NewListDialog } from "./new-list-dialog";
import {
  deleteContactsAction,
  deleteListAction,
  editContactAction,
  removeFromListAction,
  renameListAction,
  syncListAction,
} from "@/app/(dashboard)/contacts/actions";

const SOURCE: Record<ListSummary["source"], string> = {
  csv: "CSV",
  responses: "Past responses",
  sheet: "Google Sheet",
};

const STATUS: Record<ContactItem["status"], [string, ChipTone]> = {
  active: ["Active", "live"],
  unsubscribed: ["Unsubscribed", "default"],
  bounced: ["Bounced", "failed"],
  complained: ["Marked as spam", "failed"],
};

/** The Contacts page (P3 spec 40): lists on the left, the chosen list's
 * (or every) contact on the right. */
export function ContactsManager({
  lists: allLists,
  listId,
  contacts,
  total,
  page,
  q,
  canEdit,
  locked,
  limits,
}: {
  lists: ListSummary[];
  listId: string | null;
  contacts: ContactItem[];
  total: number;
  page: number;
  q: string;
  canEdit: boolean;
  locked: string | null;
  limits: { perList: number | null; lists: number | null };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [dialog, setDialog] = useState<"new" | "add" | null>(null);
  const [editing, setEditing] = useState<ContactItem | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState(q);
  const [busy, start] = useTransition();
  // A deleted list leaves at once, not after a reload (round-two retest).
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  // A list just made, until the page has it: "No contacts yet" isn't true
  // any more (round-three retest).
  const [made, setMade] = useState<string | null>(null);
  if (made && allLists.some((l) => l.id === made)) setMade(null);
  const lists = allLists.filter((l) => !deleted.has(l.id));
  const list = lists.find((l) => l.id === listId) ?? null;

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setSelected([]);
    router.push(`${pathname}?${p.toString()}`);
  };

  if (locked)
    return (
      <EmptyState
        icon={Contact}
        title="Email surveys to your contacts"
        description={locked}
        actions={<PlanLockNote feature="survey_sends" reason="" />}
      />
    );

  const empty = !lists.length && !total;
  // The dialogs stay put when the first list turns the empty state into
  // the list view, so an import's report isn't lost.
  const dialogs = (
    <>
      {dialog === "new" && (
        <NewListDialog key="new" onCreated={setMade} onClose={() => setDialog(null)} />
      )}
      {dialog === "add" && list && (
        <NewListDialog
          key="add"
          listId={list.id}
          listName={list.name}
          onClose={() => {
            setDialog(null);
            router.refresh();
          }}
        />
      )}
      {editing && <EditContact contact={editing} onClose={() => setEditing(null)} />}
    </>
  );
  if (empty)
    return (
      <>
        {made ? (
          <p role="status" className="text-muted-foreground py-16 text-center text-sm">
            Opening your new list…
          </p>
        ) : (
          <EmptyState
            icon={Contact}
            title="No contacts yet"
            description="Upload a CSV, use people who answered a form before, or read a Google Sheet."
            actions={
              canEdit ? (
                <Button onClick={() => setDialog("new")}>
                  <Plus /> New list
                </Button>
              ) : null
            }
          />
        )}
        {dialogs}
      </>
    );

  const pages = Math.max(1, Math.ceil(total / CONTACTS_PAGE_SIZE));
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="flex flex-col gap-1.5" aria-label="Lists">
          <button
            type="button"
            onClick={() => go({ list: null, page: null })}
            className={cn(
              "rounded-md px-3 py-2 text-left text-sm",
              !listId ? "bg-muted font-semibold" : "hover:bg-muted",
            )}
          >
            All contacts
          </button>
          {lists.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => go({ list: l.id, page: null })}
              className={cn(
                "flex items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm",
                l.id === listId ? "bg-muted font-semibold" : "hover:bg-muted",
              )}
            >
              <span className="truncate">{l.name}</span>
              <span className="text-muted-foreground tabular-nums">
                {l.size.toLocaleString("en-US")}
              </span>
            </button>
          ))}
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              className="mt-2 w-fit"
              onClick={() => setDialog("new")}
              disabled={limits.lists !== null && lists.length >= limits.lists}
            >
              <Plus /> New list
            </Button>
          )}
          {limits.lists !== null && (
            <p className="text-muted-foreground mt-1 text-xs">
              {lists.length} of {limits.lists} lists on your plan
              {limits.perList !== null &&
                `, up to ${limits.perList.toLocaleString("en-US")} contacts each`}
              .
            </p>
          )}
        </aside>

        <section className="flex min-w-0 flex-col gap-4">
          {list && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold">{list.name}</h2>
                <StatusChip tone="default" dot={false} size="sm">
                  {SOURCE[list.source]}
                </StatusChip>
              </div>
              <p className="text-muted-foreground text-sm">
                {list.size.toLocaleString("en-US")}{" "}
                {list.size === 1 ? "contact" : "contacts"}
                {list.lastSyncedAt && (
                  <>
                    {" · "}read <LocalTime iso={list.lastSyncedAt} />
                  </>
                )}
                {list.source !== "csv" && " · read again before each send"}
              </p>
              {list.lastError && (
                <p role="alert" className="text-destructive text-sm">
                  The last read didn&apos;t work: {list.lastError}
                </p>
              )}
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  {list.source === "csv" && (
                    <Button variant="outline" size="sm" onClick={() => setDialog("add")}>
                      <Upload /> Add a CSV
                    </Button>
                  )}
                  {list.source !== "csv" && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        start(async () => {
                          const r = await syncListAction(list.id);
                          if (!r.ok) return void toast.error(r.message);
                          toast.success(r.message);
                          router.refresh();
                        })
                      }
                    >
                      <RefreshCw /> Read again
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const name = window.prompt("List name", list.name)?.trim();
                      if (!name || name === list.name) return;
                      const r = await renameListAction(list.id, name);
                      if (!r.ok) return void toast.error(r.message);
                      router.refresh();
                    }}
                  >
                    <Pencil /> Rename
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href={`/api/contacts/export.csv?list=${list.id}`}>
                      <Download /> Export CSV
                    </a>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: `Delete "${list.name}"?`,
                        description:
                          "The list goes; its contacts stay in the workspace and on other lists.",
                        confirmLabel: "Delete list",
                        destructive: true,
                      });
                      if (!ok) return;
                      const r = await deleteListAction(list.id);
                      if (!r.ok) return void toast.error(r.message);
                      toast.success("List deleted.");
                      setDeleted((d) => new Set(d).add(list.id));
                      go({ list: null, page: null });
                      router.refresh();
                    }}
                  >
                    <Trash2 /> Delete list
                  </Button>
                </div>
              )}
            </div>
          )}
          {!list && canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a href="/api/contacts/export.csv">
                  <Download /> Export CSV
                </a>
              </Button>
            </div>
          )}

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              go({ q: search.trim() || null, page: null });
            }}
          >
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email or name"
              className="max-w-sm"
              aria-label="Search contacts"
            />
            <Button type="submit" variant="outline">
              Search
            </Button>
          </form>

          {canEdit && selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{selected.length} selected</span>
              {list && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    start(async () => {
                      const r = await removeFromListAction(list.id, selected);
                      if (!r.ok) return void toast.error(r.message);
                      setSelected([]);
                      router.refresh();
                    })
                  }
                >
                  Remove from list
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: `Delete ${selected.length === 1 ? "this contact" : `${selected.length} contacts`}?`,
                    description:
                      "They go from every list and every send's list of people. Their responses stay.",
                    confirmLabel: "Delete",
                    destructive: true,
                  });
                  if (!ok) return;
                  start(async () => {
                    const r = await deleteContactsAction(selected);
                    if (!r.ok) return void toast.error(r.message);
                    setSelected([]);
                    router.refresh();
                  });
                }}
              >
                <Trash2 /> Delete
              </Button>
            </div>
          )}

          <div className="border-border overflow-x-auto rounded-md border">
            <table className="w-full text-sm" data-testid="contacts-table">
              <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                <tr>
                  {canEdit && (
                    <th className="w-8 px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label="Select all on this page"
                        checked={
                          contacts.length > 0 && selected.length === contacts.length
                        }
                        onChange={(e) =>
                          setSelected(e.target.checked ? contacts.map((c) => c.id) : [])
                        }
                      />
                    </th>
                  )}
                  <th className="px-3 py-2 font-medium">Email</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  {list?.fieldNames.map((f) => (
                    <th key={f} className="px-3 py-2 font-medium">
                      {f}
                    </th>
                  ))}
                  {canEdit && <th className="w-10 px-3 py-2" />}
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => {
                  const [label, tone] = STATUS[c.status];
                  return (
                    <tr key={c.id} className="border-border border-t">
                      {canEdit && (
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${c.email}`}
                            checked={selected.includes(c.id)}
                            onChange={(e) =>
                              setSelected((s) =>
                                e.target.checked
                                  ? [...s, c.id]
                                  : s.filter((x) => x !== c.id),
                              )
                            }
                          />
                        </td>
                      )}
                      <td className="px-3 py-2 break-all">{c.email}</td>
                      <td className="px-3 py-2">
                        {[c.firstName, c.lastName].filter(Boolean).join(" ")}
                      </td>
                      <td className="px-3 py-2">
                        <StatusChip tone={tone} size="sm">
                          {label}
                        </StatusChip>
                      </td>
                      {list?.fieldNames.map((f) => (
                        <td key={f} className="px-3 py-2">
                          {c.fields[fieldKey(f)] ?? ""}
                        </td>
                      ))}
                      {canEdit && (
                        <td className="px-3 py-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${c.email}`}
                            onClick={() => setEditing(c)}
                          >
                            <Pencil />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {!contacts.length && (
                  <tr>
                    <td
                      colSpan={8}
                      className="text-muted-foreground px-3 py-8 text-center"
                    >
                      {q ? "No contacts match." : "No contacts on this list yet."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                Page {page} of {pages} · {total.toLocaleString("en-US")} contacts
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => go({ page: String(page - 1) })}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pages}
                  onClick={() => go({ page: String(page + 1) })}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
      {dialogs}
    </>
  );
}

function EditContact({
  contact,
  onClose,
}: {
  contact: ContactItem;
  onClose: () => void;
}) {
  const router = useRouter();
  const [first, setFirst] = useState(contact.firstName ?? "");
  const [last, setLast] = useState(contact.lastName ?? "");
  const [busy, start] = useTransition();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{contact.email}</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">
          Names you change here are kept when the list is imported or read again.
        </p>
        <label className="flex flex-col gap-1 text-sm">
          First name
          <Input
            value={first}
            maxLength={100}
            onChange={(e) => setFirst(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Last name
          <Input value={last} maxLength={100} onChange={(e) => setLast(e.target.value)} />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              start(async () => {
                const r = await editContactAction({
                  id: contact.id,
                  firstName: first.trim() || null,
                  lastName: last.trim() || null,
                });
                if (!r.ok) return void toast.error(r.message);
                router.refresh();
                onClose();
              })
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
