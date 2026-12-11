"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { UsersRound } from "lucide-react";
import { setTeamAccessAction } from "@/app/(dashboard)/clients/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
import type { TeamPerson } from "./clients-view";

const ROLE = { admin: "Admin", editor: "Editor", viewer: "Viewer" } as const;

/** Agency team access: the people in the agency's own workspace, and
 * which client workspaces each can open (P1 spec 1). */
export function TeamAccess({
  team,
  clients,
  agencyName,
}: {
  team: TeamPerson[];
  clients: { id: string; name: string }[];
  agencyName: string;
}) {
  const [editing, setEditing] = useState<TeamPerson | null>(null);
  return (
    <section className="border-border bg-card flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <UsersRound className="size-4" />
        <h2 className="text-[16px] font-bold">Agency team access</h2>
        <Link
          href="/settings?tab=members"
          className="fc-focus text-primary ml-auto text-[13px] font-bold"
        >
          Invite to {agencyName}
        </Link>
      </div>
      <p className="text-muted-foreground text-[13.5px]">
        Everyone in this workspace is on the agency team. The owner and admins are admins
        in every client workspace; choose what everyone else can open.
      </p>
      <ul className="divide-border flex flex-col divide-y">
        {team.map((p) => (
          <li key={p.userId} className="flex min-h-14 flex-wrap items-center gap-3 py-2">
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate text-sm">{p.name}</b>
              <span className="text-muted-foreground truncate text-[12.5px]">
                {p.email}
              </span>
            </span>
            <span className="text-[13px]">
              {p.everywhere
                ? "Admin in every client"
                : p.allClients
                  ? `${ROLE[p.role]} in every client`
                  : `${ROLE[p.role]} in ${p.clientIds.length} client${p.clientIds.length === 1 ? "" : "s"}`}
            </span>
            {!p.everywhere && (
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 md:min-h-9"
                onClick={() => setEditing(p)}
              >
                Change
              </Button>
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <AccessDialog
          person={editing}
          clients={clients}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function AccessDialog({
  person,
  clients,
  onClose,
}: {
  person: TeamPerson;
  clients: { id: string; name: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [all, setAll] = useState(person.allClients);
  const [role, setRole] = useState(person.role);
  const [ids, setIds] = useState(person.clientIds);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{person.name}&apos;s access</DialogTitle>
          <DialogDescription>
            Which client workspaces they can open, and as what.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label>Role in client workspaces</Label>
          <Select value={role} onValueChange={(v) => setRole(v as TeamPerson["role"])}>
            <SelectTrigger aria-label="Role in client workspaces" className="h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="editor">Editor</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold">
          <Checkbox checked={all} onCheckedChange={(v) => setAll(v === true)} />
          Every client, including new ones
        </label>
        {!all && (
          <div className="border-border flex max-h-56 flex-col overflow-y-auto rounded-sm border">
            {clients.length === 0 && (
              <p className="text-muted-foreground p-3 text-sm">No clients yet.</p>
            )}
            {clients.map((c) => (
              <label
                key={c.id}
                className="hover:bg-hover-wash flex min-h-11 items-center gap-2.5 px-3 text-sm"
              >
                <Checkbox
                  checked={ids.includes(c.id)}
                  onCheckedChange={(v) =>
                    setIds((list) =>
                      v === true ? [...list, c.id] : list.filter((x) => x !== c.id),
                    )
                  }
                />
                {c.name}
              </label>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await setTeamAccessAction({
                  userId: person.userId,
                  allClients: all,
                  role,
                  workspaceIds: ids,
                });
                if (!r.ok) return void toast.error(r.message);
                toast.success(r.message ?? "Saved.");
                router.refresh();
                onClose();
              })
            }
          >
            {pending && <ButtonSpinner />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
