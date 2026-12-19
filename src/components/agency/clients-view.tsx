"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowLeftRight,
  Copy,
  Ellipsis,
  ExternalLink,
  Info,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { cn } from "cn";
import {
  attachWorkspaceAction,
  cancelHandoverAction,
  renewHandoverAction,
  deleteClientAction,
  setClientArchivedAction,
  setExtraSlotsAction,
  setSupportEmailAction,
  startHandoverAction,
  type ClientResult,
} from "@/app/(dashboard)/clients/actions";
import { switchWorkspaceAction } from "@/app/(dashboard)/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { NewClientDialog } from "./new-client-dialog";
import { TeamAccess } from "./team-access";

export type ClientCard = {
  id: string;
  name: string;
  kind: "home" | "client";
  initials: string;
  colour: string;
  forms: number;
  responses: number;
  emails: number;
  aiCredits: number;
  storageBytes: number;
  customDomain: string | null;
  lastActivity: string | null;
  archived: boolean;
  canDelete: boolean;
  deletableOn: string | null;
  handoverTo: string | null;
};

export type TeamPerson = {
  userId: string;
  name: string;
  email: string;
  homeRole: string;
  everywhere: boolean;
  allClients: boolean;
  role: "admin" | "editor" | "viewer";
  clientIds: string[];
};

type Limits = {
  responses: number | null;
  storageMb: number | null;
  emails: number | null;
  aiCredits: number | null;
};

const n = (v: number) => v.toLocaleString("en-US");

function bytes(v: number): string {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)} GB`;
  if (v >= 1_000_000) return `${Math.round(v / 1_000_000)} MB`;
  if (v > 0) return `${Math.max(1, Math.round(v / 1000))} KB`;
  return "0 MB";
}

export function Tile({
  initials,
  colour,
  size = 28,
}: {
  initials: string;
  colour: string;
  size?: number;
}) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-[7px] font-bold text-white"
      style={{
        background: colour,
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
      }}
    >
      {initials}
    </span>
  );
}

/** A shared meter with each workspace's share in its colour. */
function SharedMeter({
  label,
  total,
  limit,
  unit,
  shares,
  note,
}: {
  label: string;
  total: string;
  limit: string | null;
  unit: number | null;
  shares: { id: string; name: string; colour: string; value: number }[];
  note?: string;
}) {
  const sum = shares.reduce((s, x) => s + x.value, 0);
  const max = unit ?? Math.max(sum, 1);
  return (
    <div className="border-border bg-card flex min-w-0 flex-col gap-2 rounded-lg border p-4">
      <span className="fc-caption text-[11px]">{label}</span>
      <b className="font-heading text-[26px] leading-none">{total}</b>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(sum, max)}
        className="bg-muted flex h-1.5 overflow-hidden rounded-full"
      >
        {shares
          .filter((s) => s.value > 0)
          .map((s) => (
            <span
              key={s.id}
              title={`${s.name}: ${n(s.value)}`}
              className="block h-full"
              style={{
                background: s.colour,
                width: `${Math.min(100, (s.value / max) * 100)}%`,
              }}
            />
          ))}
      </span>
      <span className="text-muted-foreground text-[12.5px]">
        {limit ? `of ${limit} shared` : "No limit"}
        {note ? ` · ${note}` : ""}
      </span>
    </div>
  );
}

function StatusChip({ c }: { c: ClientCard }) {
  if (c.archived)
    return (
      <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[12px] font-semibold">
        Archived
      </span>
    );
  if (c.handoverTo)
    return (
      <span className="rounded-full bg-[var(--alert-warning-bg)] px-2 py-0.5 text-[12px] font-semibold text-[var(--alert-warning-fg)]">
        Handover pending
      </span>
    );
  if (c.kind === "home")
    return (
      <span className="bg-secondary text-secondary-foreground rounded-full px-2 py-0.5 text-[12px] font-semibold">
        Your workspace
      </span>
    );
  return (
    <span className="rounded-full bg-[var(--alert-success-bg)] px-2 py-0.5 text-[12px] font-semibold text-[var(--alert-success-fg)]">
      Active
    </span>
  );
}

export function ClientsView({
  agencyName,
  supportEmail,
  isAdmin,
  slots,
  addon,
  limits,
  clients,
  themes,
  forms,
  team,
  attachable,
}: {
  agencyName: string;
  supportEmail: string | null;
  isAdmin: boolean;
  slots: { used: number; allowed: number; extra: number };
  addon: { usd: number; inr: number };
  limits: Limits;
  clients: ClientCard[];
  themes: { id: string; name: string }[];
  forms: { id: string; title: string }[];
  team: TeamPerson[];
  attachable: { id: string; name: string; planId: string }[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"active" | "archived">("active");
  const [newOpen, setNewOpen] = useState(false);
  const [handover, setHandover] = useState<ClientCard | null>(null);
  const [toDelete, setToDelete] = useState<ClientCard | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [slotsOpen, setSlotsOpen] = useState(false);
  const [busy, startBusy] = useTransition();

  const clientRows = clients.filter((c) => c.kind === "client");
  const active = clientRows.filter((c) => !c.archived);
  const archived = clientRows.filter((c) => c.archived);
  const list = view === "active" ? clients.filter((c) => !c.archived) : archived;
  const q = query.trim().toLowerCase();
  const shown = q
    ? list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.customDomain ?? "").toLowerCase().includes(q),
      )
    : list;

  const totals = {
    responses: clients.reduce((s, c) => s + c.responses, 0),
    storage: clients.reduce((s, c) => s + c.storageBytes, 0),
    emails: clients.reduce((s, c) => s + c.emails, 0),
    ai: clients.reduce((s, c) => s + c.aiCredits, 0),
  };
  const shares = (pick: (c: ClientCard) => number) =>
    clients.map((c) => ({ id: c.id, name: c.name, colour: c.colour, value: pick(c) }));
  const free = slots.allowed - slots.used;

  function run(action: () => Promise<ClientResult>) {
    startBusy(async () => {
      const result = await action();
      if (result.ok) {
        if (result.message) toast.success(result.message);
        router.refresh();
      } else toast.error(result.message);
    });
  }

  function RowMenu({ c }: { c: ClientCard }) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Actions for ${c.name}`}
            className="fc-focus border-border hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full border md:size-9"
          >
            <Ellipsis className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[230px]">
          <DropdownMenuItem
            className="min-h-11"
            onSelect={() => startBusy(() => switchWorkspaceAction(c.id))}
          >
            <ExternalLink /> Open workspace
          </DropdownMenuItem>
          {isAdmin && c.kind === "client" && (
            <>
              <DropdownMenuSeparator />
              {!c.archived &&
                (c.handoverTo ? (
                  <>
                    {/* A new link; the old one stops working (HF-23). */}
                    <DropdownMenuItem
                      className="min-h-11"
                      onSelect={() => run(() => renewHandoverAction(c.id, true))}
                    >
                      <Send /> Resend handover
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="min-h-11"
                      onSelect={() =>
                        run(async () => {
                          const r = await renewHandoverAction(c.id, false);
                          if (r.ok && r.link)
                            await navigator.clipboard.writeText(r.link).catch(() => {});
                          return r;
                        })
                      }
                    >
                      <Link2 /> Copy handover link
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="min-h-11"
                      onSelect={async () => {
                        if (
                          await confirmDialog({
                            title: `Cancel the handover of ${c.name}?`,
                            description: `The link sent to ${c.handoverTo} stops working. Nothing else changes.`,
                            confirmLabel: "Cancel handover",
                            cancelLabel: "Keep it",
                          })
                        )
                          run(() => cancelHandoverAction(c.id));
                      }}
                    >
                      <ArrowLeftRight /> Cancel handover
                    </DropdownMenuItem>
                  </>
                ) : (
                  <DropdownMenuItem className="min-h-11" onSelect={() => setHandover(c)}>
                    <ArrowLeftRight /> Hand over to client
                  </DropdownMenuItem>
                ))}
              {c.archived ? (
                <DropdownMenuItem
                  className="min-h-11"
                  disabled={free <= 0}
                  onSelect={() => run(() => setClientArchivedAction(c.id, false))}
                >
                  <RotateCcw /> {free <= 0 ? "Restore (needs a free slot)" : "Restore"}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  className="min-h-11"
                  onSelect={async () => {
                    if (
                      await confirmDialog({
                        title: `Archive ${c.name}?`,
                        description:
                          "Its forms close and say they're no longer available, and nothing in it can be changed. Its data stays, its slot is freed, and you can restore it while you have a free slot.",
                        confirmLabel: "Archive",
                      })
                    )
                      run(() => setClientArchivedAction(c.id, true));
                  }}
                >
                  <Archive /> Archive
                </DropdownMenuItem>
              )}
              {c.archived && (
                <DropdownMenuItem
                  className="min-h-11 text-[var(--alert-error-fg)]"
                  disabled={!c.canDelete}
                  onSelect={() => setToDelete(c)}
                >
                  <Trash2 />
                  {c.canDelete ? "Delete for good" : `Delete from ${c.deletableOn}`}
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.015em] sm:text-[48px]">
            Clients
          </h1>
          <p className="text-muted-foreground max-w-[640px] text-[14.5px]">
            Each client has its own forms, responses, branding, domain and payment keys.
            Limits are shared across all of them.
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2.5">
            {attachable.length > 0 && (
              <Button variant="outline" onClick={() => setAttachOpen(true)}>
                <Link2 /> Add an existing workspace
              </Button>
            )}
            <Button onClick={() => setNewOpen(true)}>
              <Plus /> New client workspace
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="border-border bg-card col-span-2 flex flex-col gap-2 rounded-lg border p-4 lg:col-span-1">
          <span className="fc-caption text-[11px]">Client workspaces</span>
          <b className="font-heading text-[26px] leading-none">
            {slots.used}{" "}
            <span className="text-muted-foreground font-sans text-[15px] font-medium">
              of {slots.allowed} used
            </span>
          </b>
          <span
            role="meter"
            aria-label="Client workspaces used"
            aria-valuemin={0}
            aria-valuemax={slots.allowed}
            aria-valuenow={Math.min(slots.used, slots.allowed)}
            className="bg-muted block h-1.5 overflow-hidden rounded-full"
          >
            <span
              className="bg-foreground block h-full"
              style={{
                width: `${slots.allowed ? Math.min(100, (slots.used / slots.allowed) * 100) : 0}%`,
              }}
            />
          </span>
          <span className="text-muted-foreground text-[12.5px]">
            Extra workspaces ${addon.usd} / ₹{n(addon.inr)} a month each
            {slots.extra > 0 ? ` · ${slots.extra} bought` : ""}
          </span>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setSlotsOpen(true)}
              className="fc-focus text-primary -my-2 self-start py-2 text-[13px] font-bold"
            >
              Change extra slots
            </button>
          )}
        </div>
        <SharedMeter
          label="Responses this month"
          total={n(totals.responses)}
          limit={limits.responses === null ? null : n(limits.responses)}
          unit={limits.responses}
          shares={shares((c) => c.responses)}
          note="fair use"
        />
        <SharedMeter
          label="File storage"
          total={bytes(totals.storage)}
          limit={limits.storageMb === null ? null : bytes(limits.storageMb * 1_000_000)}
          unit={limits.storageMb === null ? null : limits.storageMb * 1_048_576}
          shares={shares((c) => c.storageBytes)}
        />
        <SharedMeter
          label="Emails this month"
          total={n(totals.emails)}
          limit={limits.emails === null ? null : n(limits.emails)}
          unit={limits.emails}
          shares={shares((c) => c.emails)}
        />
        <SharedMeter
          label="AI credits"
          total={n(totals.ai)}
          limit={limits.aiCredits === null ? null : n(limits.aiCredits)}
          unit={limits.aiCredits}
          shares={shares((c) => c.aiCredits)}
        />
      </div>

      <section className="border-border bg-card flex flex-col rounded-lg border max-md:border-0 max-md:bg-transparent">
        <div className="flex flex-wrap items-center gap-3 p-0 pb-3 md:p-3.5">
          <label className="relative min-w-[200px] flex-1 md:max-w-[300px]">
            <span className="sr-only">Search clients</span>
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search clients"
              className="h-11 pl-9"
            />
          </label>
          <div
            role="tablist"
            aria-label="Show"
            className="bg-muted flex rounded-full p-1"
          >
            {(
              [
                ["active", `Active · ${active.length}`],
                ["archived", `Archived · ${archived.length}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                onClick={() => setView(key)}
                className={cn(
                  "fc-focus min-h-9 rounded-full px-3.5 text-[13.5px] font-semibold",
                  view === key
                    ? "bg-foreground text-background"
                    : "text-muted-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-muted-foreground ml-auto hidden text-[12.5px] lg:block">
            Usage resets on the 1st. Colours match the meters above.
          </span>
        </div>

        {/* Desktop: a table. */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-border fc-caption border-y text-left text-[11px]">
                <th className="px-3.5 py-2.5 font-semibold">Client</th>
                <th className="px-3 py-2.5 font-semibold">Forms</th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  Responses this month
                </th>
                <th className="px-3 py-2.5 text-right font-semibold">Storage</th>
                <th className="px-3 py-2.5 font-semibold">Custom domain</th>
                <th className="px-3 py-2.5 font-semibold">Last activity</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3.5 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="border-border border-b last:border-b-0">
                  <td className="px-3.5 py-2.5">
                    <span className="flex items-center gap-2.5 font-semibold">
                      <Tile initials={c.initials} colour={c.colour} />
                      {c.name}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    {c.forms} form{c.forms === 1 ? "" : "s"}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {n(c.responses)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {bytes(c.storageBytes)}
                  </td>
                  <td className="px-3 py-2.5">
                    {c.customDomain ? (
                      <code className="text-[13px]">{c.customDomain}</code>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">{c.lastActivity ?? "Not yet"}</td>
                  <td className="px-3 py-2.5">
                    <StatusChip c={c} />
                  </td>
                  <td className="px-3.5 py-2 text-right">
                    <RowMenu c={c} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phones: cards with each client's share of the responses. */}
        <div className="flex flex-col gap-3 md:hidden">
          <p className="text-muted-foreground flex items-start gap-2 text-[13px]">
            <Info className="mt-0.5 size-4 shrink-0" />
            Bars show each client&apos;s share of this month&apos;s shared responses.
          </p>
          {shown.map((c) => (
            <div
              key={c.id}
              className="border-border bg-card flex flex-col gap-3 rounded-lg border p-3.5"
            >
              <div className="flex items-center gap-3">
                <Tile initials={c.initials} colour={c.colour} size={40} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="truncate text-[15px]">{c.name}</b>
                  <span className="text-muted-foreground text-[13px]">
                    {c.forms} form{c.forms === 1 ? "" : "s"} · {n(c.responses)} responses
                  </span>
                </span>
                {(c.archived || c.handoverTo) && <StatusChip c={c} />}
                <RowMenu c={c} />
              </div>
              <span className="bg-muted block h-1.5 overflow-hidden rounded-full">
                <span
                  className="block h-full"
                  style={{
                    background: c.colour,
                    width: `${totals.responses ? (c.responses / totals.responses) * 100 : 0}%`,
                  }}
                />
              </span>
            </div>
          ))}
        </div>

        {shown.length === 0 && (
          <p className="text-muted-foreground p-6 text-center text-sm">
            {query
              ? "No client matches that search."
              : view === "archived"
                ? "No archived clients."
                : "No clients yet. Make the first one with New client workspace."}
          </p>
        )}
      </section>

      {isAdmin && (
        <TeamAccess
          team={team}
          clients={active.map((c) => ({ id: c.id, name: c.name }))}
          agencyName={agencyName}
        />
      )}
      {isAdmin && <SupportEmail initial={supportEmail} />}

      {isAdmin && (
        <NewClientDialog
          open={newOpen}
          onOpenChange={setNewOpen}
          agencyName={agencyName}
          slots={slots}
          addon={addon}
          themes={themes}
          forms={forms}
          team={team.filter((p) => !p.everywhere && !p.allClients)}
          teamSize={team.length}
          onBuySlot={() => {
            setNewOpen(false);
            setSlotsOpen(true);
          }}
        />
      )}
      {handover && (
        <HandoverDialog
          client={handover}
          agencyName={agencyName}
          onClose={() => setHandover(null)}
        />
      )}
      {toDelete && <DeleteDialog client={toDelete} onClose={() => setToDelete(null)} />}
      {attachOpen && (
        <AttachDialog
          workspaces={attachable}
          free={free}
          onClose={() => setAttachOpen(false)}
        />
      )}
      {slotsOpen && (
        <SlotsDialog slots={slots} addon={addon} onClose={() => setSlotsOpen(false)} />
      )}
      {busy && (
        <span className="sr-only" role="status">
          Working…
        </span>
      )}
    </div>
  );
}

function HandoverDialog({
  client,
  agencyName,
  onClose,
}: {
  client: ClientCard;
  agencyName: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [keep, setKeep] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <Tile initials={client.initials} colour={client.colour} />
            Hand over {client.name}
          </DialogTitle>
          <DialogDescription>
            The client picks their own plan and pays for it. Their forms, responses,
            files, domains and payment keys stay with the workspace.
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              Here&apos;s the link. It works for 14 days, for {email} only.
            </p>
            <div className="flex gap-2">
              <Input readOnly value={link} aria-label="Handover link" />
              <Button
                variant="outline"
                onClick={() => {
                  void navigator.clipboard.writeText(link);
                  toast.success("Link copied.");
                }}
              >
                <Copy /> Copy
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="handover-email">New owner&apos;s email</Label>
              <Input
                id="handover-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@client.com"
                autoComplete="off"
              />
            </div>
            <label className="flex items-start gap-2.5 text-sm">
              <Checkbox
                checked={keep}
                onCheckedChange={(v) => setKeep(v === true)}
                className="mt-0.5"
              />
              <span>
                <b>Keep {agencyName}&apos;s team in the workspace as editors</b>
                <span
                  className="text-muted-foreground block text-[13px]"
                  data-testid="handover-team-note"
                >
                  {keep
                    ? "Everyone on your team stays, as an editor. The new owner can remove you later."
                    : `When they take it over, everyone from ${agencyName} leaves the workspace: owners, editors and viewers.`}
                </span>
              </span>
            </label>
            <dl className="border-border divide-border divide-y rounded-lg border text-[13.5px]">
              {[
                ["Slot freed", "Yes, once their plan starts"],
                ["Link expires", "in 14 days"],
                ["Until then", "Nothing changes. You can cancel the handover."],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-3.5 py-2.5">
                  <dt>{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="flex gap-2 rounded-sm bg-[var(--alert-warning-bg)] px-3 py-2.5 text-[13px] text-[var(--alert-warning-fg)]">
              <Info className="mt-0.5 size-4 shrink-0" />
              {client.name} used {n(client.responses)} responses and{" "}
              {bytes(client.storageBytes)} this month. If the new plan allows less, the
              usual over-the-limit rules apply. Nothing is deleted.
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {link ? "Done" : "Cancel"}
          </Button>
          {!link && (
            <Button
              disabled={pending || !email.trim()}
              onClick={() =>
                start(async () => {
                  const r = await startHandoverAction({
                    workspaceId: client.id,
                    email,
                    keepAccess: keep,
                  });
                  if (!r.ok) return void toast.error(r.message);
                  toast.success(r.message ?? "Sent.");
                  router.refresh();
                  if (r.link) setLink(r.link);
                  else onClose();
                })
              }
            >
              {pending ? <ButtonSpinner /> : <ArrowLeftRight />} Send handover link
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ client, onClose }: { client: ClientCard; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {client.name} for good?</DialogTitle>
          <DialogDescription>
            Its forms, responses and files are deleted and can&apos;t be brought back. The
            audit log keeps a record that it was deleted.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="delete-name">Type {client.name} to confirm</Label>
          <Input
            id="delete-name"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending || typed.trim() !== client.name}
            onClick={() =>
              start(async () => {
                const r = await deleteClientAction(client.id, typed);
                if (!r.ok) return void toast.error(r.message);
                toast.success(r.message ?? "Deleted.");
                router.refresh();
                onClose();
              })
            }
          >
            {pending && <ButtonSpinner />} Delete for good
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AttachDialog({
  workspaces,
  free,
  onClose,
}: {
  workspaces: { id: string; name: string; planId: string }[];
  free: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Add an existing workspace</DialogTitle>
          <DialogDescription>
            A workspace you own becomes one of your clients and runs on the Agency plan.
            It takes a slot now. Its own subscription ends: card payments stop now with
            credit for the unused time; rupee payments stop at the end of the period
            already paid.
          </DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Workspace" className="flex flex-col gap-2">
          {workspaces.map((w) => (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={chosen === w.id}
              onClick={() => setChosen(w.id)}
              className={cn(
                "fc-focus flex min-h-12 items-center justify-between rounded-sm border px-3.5 text-left",
                chosen === w.id ? "border-foreground bg-accent" : "border-border",
              )}
            >
              <b className="text-sm">{w.name}</b>
              <span className="text-muted-foreground text-[13px] capitalize">
                {w.planId} plan
              </span>
            </button>
          ))}
        </div>
        {free <= 0 && (
          <p className="text-[13px] text-[var(--alert-error-fg)]">
            Every client slot is in use. Buy another slot first.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={pending || !chosen || free <= 0}
            onClick={() =>
              start(async () => {
                const r = await attachWorkspaceAction(chosen!);
                if (!r.ok) return void toast.error(r.message);
                toast.success(r.message ?? "Added.");
                router.refresh();
                onClose();
              })
            }
          >
            {pending && <ButtonSpinner />} Add as a client
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SlotsDialog({
  slots,
  addon,
  onClose,
}: {
  slots: { used: number; allowed: number; extra: number };
  addon: { usd: number; inr: number };
  onClose: () => void;
}) {
  const router = useRouter();
  const included = slots.allowed - slots.extra;
  const min = Math.max(0, slots.used - included);
  const [target, setTarget] = useState(slots.extra === 0 ? 1 : slots.extra);
  const [pending, start] = useTransition();
  const more = target > slots.extra;
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        // Start on Cancel, so Enter never buys (bug list HF-20).
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          cancelRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Extra client slots</DialogTitle>
          <DialogDescription>
            ${addon.usd} or ₹{n(addon.inr)} a month each (12 times that on a yearly plan).
            More are charged now for the rest of the period, and open once the payment
            goes through. Fewer take effect from the next invoice.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-center gap-4">
          <Button
            variant="outline"
            size="icon"
            aria-label="One fewer"
            disabled={target <= min}
            onClick={() => setTarget((t) => Math.max(min, t - 1))}
          >
            −
          </Button>
          <span className="flex flex-col items-center">
            <b className="font-heading text-[32px] leading-none" aria-live="polite">
              {target}
            </b>
            <span className="text-muted-foreground text-[13px]">
              extra · {included + target} slots in all
            </span>
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="One more"
            disabled={target >= 1000}
            onClick={() => setTarget((t) => Math.min(1000, t + 1))}
          >
            +
          </Button>
        </div>
        {min > 0 && (
          <p className="text-muted-foreground text-center text-[12.5px]">
            {slots.used} in use, so at least {min} extra.
          </p>
        )}
        <DialogFooter>
          <Button ref={cancelRef} variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={pending || target === slots.extra}
            onClick={() =>
              start(async () => {
                const r = await setExtraSlotsAction(target);
                if (!r.ok) return void toast.error(r.message);
                if (r.message) toast.success(r.message);
                router.refresh();
                onClose();
              })
            }
          >
            {pending && <ButtonSpinner />}
            {more
              ? `Buy ${target - slots.extra} more: $${addon.usd * (target - slots.extra)} or ₹${n(addon.inr * (target - slots.extra))} a month, charged now`
              : target < slots.extra
                ? `Remove ${slots.extra - target}`
                : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupportEmail({ initial }: { initial: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(initial ?? "");
  const [pending, start] = useTransition();
  return (
    <section className="border-border bg-card flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-2">
        <Users className="size-4" />
        <h2 className="text-[16px] font-bold">Support email for clients</h2>
      </div>
      <p className="text-muted-foreground text-[13.5px]">
        Client users see it on their Plan page, where it says the agency manages their
        workspace. Without one they see the agency owner&apos;s email.
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await setSupportEmailAction(value);
            if (!r.ok) return void toast.error(r.message);
            toast.success(r.message ?? "Saved.");
            router.refresh();
          });
        }}
      >
        <Input
          type="email"
          aria-label="Support email"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="help@youragency.com"
          className="h-11 max-w-[340px]"
        />
        <Button type="submit" variant="outline" disabled={pending}>
          {pending && <ButtonSpinner />} Save
        </Button>
      </form>
    </section>
  );
}
