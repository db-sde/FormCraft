"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronsUpDown, Search, Settings, UsersRound } from "lucide-react";
import { cn } from "cn";
import { switchWorkspaceAction } from "@/app/(dashboard)/actions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Input } from "@/components/ui/input";

export type WorkspaceChoice = {
  id: string;
  name: string;
  role: string;
  kind?: "standard" | "agency_home" | "client";
  agencyId?: string | null;
  archived?: boolean;
  viaAgency?: boolean;
};

export type AgencyChoice = {
  id: string;
  name: string;
  /** Slots, for the agency team's "Clients · 7 of 10". */
  slots?: { used: number; allowed: number } | null;
};

/** Past this many workspaces the switcher gets a search box (spec 1). */
export const SEARCH_FROM = 8;

type Row = { w: WorkspaceChoice; sub: string };
export type Group = { key: string; label: string; rows: Row[]; agencyId?: string };

const ROLE: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

/**
 * The switcher's groups (P1 spec 1): the agency's own workspace under
 * "Your agency", the clients its team can open under "Clients · N of M",
 * clients someone belongs to as a client user under "Managed by <agency>",
 * and everything else under "Workspaces".
 */
export function groupWorkspaces(
  workspaces: WorkspaceChoice[],
  agencies: AgencyChoice[],
): Group[] {
  const agencyName = (id: string | null | undefined) =>
    agencies.find((a) => a.id === id)?.name ?? "an agency";
  const homes = workspaces.filter((w) => w.kind === "agency_home");
  const teamAgencies = new Set(homes.map((h) => h.agencyId));
  const groups: Group[] = [];
  if (homes.length > 0)
    groups.push({
      key: "agency",
      label: homes.length > 1 ? "Your agencies" : "Your agency",
      rows: homes.map((w) => ({ w, sub: "Agency plan · your workspace" })),
    });
  for (const home of homes) {
    const clients = workspaces.filter(
      (w) => w.kind === "client" && w.agencyId === home.agencyId && w.viaAgency,
    );
    const a = agencies.find((x) => x.id === home.agencyId);
    groups.push({
      key: `clients-${home.agencyId}`,
      agencyId: home.agencyId ?? undefined,
      label:
        (homes.length > 1 ? `${home.name} clients` : "Clients") +
        (a?.slots ? ` · ${a.slots.used} of ${a.slots.allowed}` : ""),
      rows: clients.map((w) => ({
        w,
        sub: w.archived ? "Archived" : "Client workspace",
      })),
    });
  }
  const managed = workspaces.filter(
    (w) => w.kind === "client" && !(w.viaAgency && teamAgencies.has(w.agencyId)),
  );
  const byAgency = new Map<string, WorkspaceChoice[]>();
  for (const w of managed) {
    const list = byAgency.get(w.agencyId ?? "") ?? [];
    list.push(w);
    byAgency.set(w.agencyId ?? "", list);
  }
  for (const [id, list] of byAgency)
    groups.push({
      key: `managed-${id}`,
      label: `Managed by ${agencyName(id)}`,
      rows: list.map((w) => ({ w, sub: w.archived ? "Archived" : (ROLE[w.role] ?? "") })),
    });
  const standard = workspaces.filter((w) => !w.kind || w.kind === "standard");
  if (standard.length > 0)
    groups.push({
      key: "standard",
      label: groups.length ? "Your workspaces" : "Workspaces",
      rows: standard.map((w) => ({
        w,
        sub: w.role === "owner" ? "" : (ROLE[w.role] ?? ""),
      })),
    });
  return groups.filter((g) => g.rows.length > 0 || g.key.startsWith("clients-"));
}

function letter(name: string) {
  return (name.trim()[0] ?? "W").toUpperCase();
}

function SwitcherList({
  workspaces,
  agencies,
  currentId,
  phone,
  onDone,
}: {
  workspaces: WorkspaceChoice[];
  agencies: AgencyChoice[];
  currentId: string;
  phone?: boolean;
  onDone: () => void;
}) {
  const [query, setQuery] = useState("");
  const [switching, startSwitching] = useTransition();
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = groupWorkspaces(workspaces, agencies);
    return q
      ? all
          .map((g) => ({
            ...g,
            rows: g.rows.filter((r) => r.w.name.toLowerCase().includes(q)),
          }))
          .filter((g) => g.rows.length > 0)
      : all;
  }, [workspaces, agencies, query]);
  const onTeam = workspaces.some((w) => w.kind === "agency_home");

  return (
    <div className="flex flex-col gap-2">
      {workspaces.length > SEARCH_FROM && (
        <label className="relative">
          <span className="sr-only">Search workspaces</span>
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search workspaces"
            className={cn("pl-9", phone ? "h-12 text-base" : "h-10")}
          />
        </label>
      )}
      {groups.map((g) => (
        <div key={g.key} role="group" aria-label={g.label} className="flex flex-col">
          <span className="fc-caption px-1.5 pt-2 pb-1 text-[11px]">{g.label}</span>
          {g.rows.length === 0 && (
            <span className="text-muted-foreground px-1.5 py-1 text-[13px]">
              No clients yet.
            </span>
          )}
          {g.rows.map(({ w, sub }) => {
            const current = w.id === currentId;
            return (
              <button
                key={w.id}
                type="button"
                disabled={switching}
                aria-current={current ? "true" : undefined}
                onClick={() => {
                  if (current) return onDone();
                  startSwitching(() => switchWorkspaceAction(w.id));
                }}
                className={cn(
                  "fc-focus hover:bg-hover-wash flex items-center gap-3 rounded-[8px] px-1.5 text-left",
                  phone ? "min-h-14" : "min-h-11",
                  current && "bg-accent",
                )}
              >
                <span
                  className={cn(
                    "border-ink bg-primary font-heading text-primary-foreground grid shrink-0 place-items-center rounded-[7px] border font-bold",
                    phone ? "size-9 text-[14px]" : "size-7 text-[12px]",
                    w.archived && "opacity-50",
                  )}
                >
                  {letter(w.name)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span
                    className={cn(
                      "truncate font-semibold",
                      phone ? "text-[15px]" : "text-sm",
                    )}
                  >
                    {w.name}
                  </span>
                  {sub && (
                    <span className="text-muted-foreground truncate text-xs">{sub}</span>
                  )}
                </span>
                {current && <Check className="size-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      ))}
      {groups.length === 0 && (
        <p className="text-muted-foreground px-1.5 py-2 text-sm">No workspace matches.</p>
      )}
      {onTeam && (
        <Link
          href="/clients"
          onClick={onDone}
          className={cn(
            "fc-focus border-border hover:bg-hover-wash mt-1 flex items-center justify-center gap-2 rounded-full border font-bold",
            phone ? "min-h-12 text-[15px]" : "min-h-10 text-sm",
          )}
        >
          <UsersRound className="size-4" /> All clients
        </Link>
      )}
    </div>
  );
}

/** The sidebar's workspace menu. */
export function WorkspaceSwitcher({
  name,
  memberCount,
  workspaceId,
  workspaces,
  agencies,
}: {
  name: string;
  memberCount: number;
  workspaceId: string;
  workspaces: WorkspaceChoice[];
  agencies: AgencyChoice[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Workspace menu"
          className="fc-focus border-border bg-background aria-expanded:border-ink flex w-full items-center gap-2.5 rounded-sm border px-2.5 py-2 text-left"
        >
          <span className="border-ink bg-primary font-heading text-primary-foreground grid size-[30px] shrink-0 place-items-center rounded-[8px] border text-[13px] leading-none font-bold">
            {letter(name)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-sm font-semibold">{name}</span>
            <span className="text-muted-foreground text-xs">
              {memberCount} member{memberCount === 1 ? "" : "s"}
            </span>
          </span>
          <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex max-h-[min(560px,calc(100dvh-120px))] w-[280px] flex-col gap-1 overflow-y-auto p-2"
      >
        <SwitcherList
          workspaces={workspaces}
          agencies={agencies}
          currentId={workspaceId}
          onDone={() => setOpen(false)}
        />
        <div className="border-border mt-1 flex flex-col border-t pt-1">
          <Link
            href="/settings?tab=workspace"
            onClick={() => setOpen(false)}
            className="fc-focus hover:bg-hover-wash flex min-h-10 items-center gap-2.5 rounded-[6px] px-2 text-sm"
          >
            <Settings className="size-4" /> Workspace settings
          </Link>
          <Link
            href="/settings?tab=members"
            onClick={() => setOpen(false)}
            className="fc-focus hover:bg-hover-wash flex min-h-10 items-center gap-2.5 rounded-[6px] px-2 text-sm"
          >
            <UsersRound className="size-4" /> Members
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Phones: "Switch workspace" as a bottom sheet (screen agency-m1). */
export function PhoneWorkspaceSheet({
  open,
  onOpenChange,
  workspaceId,
  workspaces,
  agencies,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  workspaces: WorkspaceChoice[];
  agencies: AgencyChoice[];
}) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Switch workspace">
      <SwitcherList
        workspaces={workspaces}
        agencies={agencies}
        currentId={workspaceId}
        phone
        onDone={() => onOpenChange(false)}
      />
    </BottomSheet>
  );
}
