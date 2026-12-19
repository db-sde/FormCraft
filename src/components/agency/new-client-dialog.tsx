"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, X } from "lucide-react";
import { cn } from "cn";
import { createClientAction } from "@/app/(dashboard)/clients/actions";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
import type { TeamPerson } from "./clients-view";

type Role = "admin" | "editor" | "viewer";
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** New client workspace (screen agency-02); a full-height sheet on a
 * phone. */
export function NewClientDialog({
  open,
  onOpenChange,
  agencyName,
  slots,
  addon,
  themes,
  forms,
  team,
  teamSize,
  onBuySlot,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agencyName: string;
  slots: { used: number; allowed: number; extra: number };
  addon: { usd: number; inr: number };
  themes: { id: string; name: string }[];
  forms: { id: string; title: string }[];
  /** Teammates limited to chosen clients (everyone else always has access). */
  team: TeamPerson[];
  teamSize: number;
  onBuySlot: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [startFrom, setStartFrom] = useState<"blank" | "theme" | "forms">(
    themes.length ? "theme" : "blank",
  );
  const [themeId, setThemeId] = useState(themes[0]?.id ?? "");
  const [formIds, setFormIds] = useState<string[]>([]);
  const [access, setAccess] = useState<"all" | "chosen">("all");
  const [chosen, setChosen] = useState<string[]>([]);
  const [invites, setInvites] = useState<{ email: string; role: Role }[]>([]);
  const [draftEmail, setDraftEmail] = useState("");
  const [draftRole, setDraftRole] = useState<Role>("admin");
  const [pending, start] = useTransition();
  const full = slots.used >= slots.allowed;

  function addInvite() {
    const email = draftEmail.trim().toLowerCase();
    if (!EMAIL.test(email)) return void toast.error("Enter a valid email address.");
    if (invites.some((i) => i.email === email)) return setDraftEmail("");
    setInvites((list) => [...list, { email, role: draftRole }].slice(0, 20));
    setDraftEmail("");
  }

  function reset() {
    setName("");
    setFormIds([]);
    setChosen([]);
    setInvites([]);
    setDraftEmail("");
    setAccess("all");
  }

  const option = (
    key: "blank" | "theme" | "forms",
    title: string,
    sub: string,
    disabled = false,
  ) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={startFrom === key}
      disabled={disabled}
      onClick={() => setStartFrom(key)}
      className={cn(
        "fc-focus flex min-h-[72px] flex-1 items-start gap-2.5 rounded-lg border p-3 text-left disabled:opacity-50",
        startFrom === key ? "border-foreground bg-accent" : "border-border",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
          startFrom === key ? "border-foreground" : "border-input",
        )}
      >
        {startFrom === key && <span className="bg-foreground size-2 rounded-full" />}
      </span>
      <span className="flex flex-col">
        <b className="text-[14px]">{title}</b>
        <span className="text-muted-foreground text-[12.5px]">{sub}</span>
      </span>
    </button>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent
        // Never open on a button that charges (bug list HF-20).
        onOpenAutoFocus={(e) => {
          if (!full) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none sm:max-w-[620px]"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-8">
            <Building2 className="size-5" /> New client workspace
            <span className="bg-muted text-muted-foreground ml-auto rounded-full px-2.5 py-0.5 text-[12px] font-semibold">
              {full
                ? `${slots.used} of ${slots.allowed} in use`
                : `${slots.used + 1} of ${slots.allowed} after this`}
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            Make a workspace for a client.
          </DialogDescription>
        </DialogHeader>

        {full ? (
          <div className="flex flex-col gap-3 rounded-lg bg-[var(--alert-warning-bg)] p-4 text-[var(--alert-warning-fg)]">
            <b>Every client slot is in use</b>
            <p className="text-[13.5px]">
              Another slot costs ${addon.usd} or ₹{addon.inr.toLocaleString("en-US")} a
              month, charged now for the rest of this period. Or archive or hand over a
              client to free one.
            </p>
            <Button className="self-start" onClick={onBuySlot}>
              Buy 1 more slot
            </Button>
          </div>
        ) : (
          <form
            id="new-client"
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await createClientAction({
                  name,
                  startFrom,
                  themeIds: startFrom === "theme" && themeId ? [themeId] : [],
                  formIds: startFrom === "forms" ? formIds : [],
                  access,
                  chosenUserIds: chosen,
                  invites,
                });
                if (!r.ok) return void toast.error(r.message);
                toast.success(r.message ?? "Ready.");
                onOpenChange(false);
                reset();
                router.refresh();
              });
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="client-name">Client name</Label>
              <Input
                id="client-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                required
                placeholder="Greenleaf Organics"
                className="h-11"
              />
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">Start from</legend>
              <div role="radiogroup" className="flex flex-col gap-2 sm:flex-row">
                {option("blank", "Blank", "No forms yet")}
                {option(
                  "theme",
                  "Your brand theme",
                  themes.length
                    ? "Copy a theme from your workspace"
                    : "No brand themes yet",
                  themes.length === 0,
                )}
                {option(
                  "forms",
                  "Chosen forms",
                  forms.length ? "Copy forms from your workspace" : "No forms yet",
                  forms.length === 0,
                )}
              </div>
              {startFrom === "theme" && themes.length > 1 && (
                <Select value={themeId} onValueChange={setThemeId}>
                  <SelectTrigger aria-label="Brand theme" className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {themes.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {startFrom === "forms" && (
                <div className="border-border flex max-h-48 flex-col overflow-y-auto rounded-sm border">
                  {forms.map((f) => (
                    <label
                      key={f.id}
                      className="hover:bg-hover-wash flex min-h-11 items-center gap-2.5 px-3 text-sm"
                    >
                      <Checkbox
                        checked={formIds.includes(f.id)}
                        onCheckedChange={(v) =>
                          setFormIds((ids) =>
                            v === true ? [...ids, f.id] : ids.filter((x) => x !== f.id),
                          )
                        }
                      />
                      <span className="truncate">{f.title}</span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">
                Who at {agencyName} can open it
              </legend>
              <div role="radiogroup" className="flex flex-wrap gap-2">
                {(
                  [
                    ["all", `Everyone on your team (${teamSize})`],
                    ["chosen", "Chosen people"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={access === key}
                    onClick={() => setAccess(key)}
                    className={cn(
                      "fc-focus flex min-h-11 items-center gap-2.5 rounded-sm border px-3.5 text-sm",
                      access === key
                        ? "border-foreground bg-accent font-semibold"
                        : "border-border",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {access === "chosen" && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-muted-foreground text-[12.5px]">
                    The owner, admins and anyone set to all clients can always open it.
                  </p>
                  {team.length === 0 ? (
                    <p className="text-muted-foreground text-[12.5px]">
                      Everyone on your team has access to all clients. Narrow
                      someone&apos;s access under Agency team access.
                    </p>
                  ) : (
                    team.map((p) => (
                      <label
                        key={p.userId}
                        className="flex min-h-11 items-center gap-2.5 text-sm"
                      >
                        <Checkbox
                          checked={chosen.includes(p.userId)}
                          onCheckedChange={(v) =>
                            setChosen((ids) =>
                              v === true
                                ? [...ids, p.userId]
                                : ids.filter((x) => x !== p.userId),
                            )
                          }
                        />
                        {p.name}
                        <span className="text-muted-foreground text-[12.5px]">
                          {p.email}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              )}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">
                Invite people from the client{" "}
                <span className="text-muted-foreground font-normal">· optional</span>
              </legend>
              {invites.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {invites.map((i) => (
                    <li
                      key={i.email}
                      className="bg-muted flex items-center gap-1 rounded-full py-1 pr-1 pl-3 text-[13px] font-semibold"
                    >
                      {i.email} · <span className="capitalize">{i.role}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${i.email}`}
                        onClick={() =>
                          setInvites((l) => l.filter((x) => x.email !== i.email))
                        }
                        className="fc-focus hover:bg-hover-wash grid size-7 place-items-center rounded-full"
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <Input
                  type="email"
                  aria-label="Client's email"
                  value={draftEmail}
                  onChange={(e) => setDraftEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addInvite();
                    }
                  }}
                  placeholder="Add email"
                  className="h-11 flex-1"
                />
                <Select value={draftRole} onValueChange={(v) => setDraftRole(v as Role)}>
                  <SelectTrigger aria-label="Their role" className="h-11 w-[110px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="editor">Editor</SelectItem>
                    <SelectItem value="viewer">Viewer</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={addInvite}
                >
                  Add
                </Button>
              </div>
              <p className="text-muted-foreground text-[12.5px]">
                They&apos;ll see only this workspace. Never your other clients or your
                billing.
              </p>
            </fieldset>
          </form>
        )}

        <DialogFooter className="items-center">
          <span className="text-muted-foreground mr-auto text-[12.5px]">
            {full
              ? ""
              : `Uses 1 of your ${slots.allowed - slots.used} free client slot${slots.allowed - slots.used === 1 ? "" : "s"}.`}
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {!full && (
            <Button type="submit" form="new-client" disabled={pending || !name.trim()}>
              {pending && <ButtonSpinner />} Create workspace
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
