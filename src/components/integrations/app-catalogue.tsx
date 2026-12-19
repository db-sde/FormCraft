"use client";

import Link, { useLinkStatus } from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  CircleAlert,
  Check,
  RotateCw,
  Search,
  TriangleAlert,
} from "lucide-react";
import {
  requestIntegrationAction,
  retryDeliveriesAction,
} from "@/app/(form)/forms/[id]/(sections)/integrations/connector-actions";
import {
  CATEGORIES,
  matchesSearch,
  sortTiles,
  type CategoryKey,
  type Tile,
} from "@/domains/connectors/directory";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PlanBadge } from "@/components/shared/plan-badge";
import { toast } from "@/lib/toast";
import { cn } from "cn";

/** A tile with where it stands for this form and workspace. */
export type CatalogueTile = Pick<
  Tile,
  "key" | "name" | "blurb" | "category" | "isNew" | "popular" | "initials" | "color"
> & {
  href: string;
  /** The plan it needs, when the workspace isn't on it. */
  lockedPlan: string | null;
  state: "on_form" | "connected" | "available" | "not_set_up";
  /** "2 failed", "all delivered", "Paused"… */
  note: string | null;
  noteTone: "ok" | "warn" | "err" | "muted";
};

/** One integration this form sends to, for the "On this form" strip. */
export type OnFormItem = {
  key: string;
  name: string;
  initials: string;
  color: string;
  href: string;
  /** The destination or what it's set to ("Leads 2026 · Sheet1"). */
  detail: string;
  /** "On", "2 failed", "Paused", "Reconnect". */
  badge: string;
  tone: "ok" | "warn" | "err" | "off";
  /** Framework apps: failures that "Retry failed" can send again. */
  provider?: string;
  failed: number;
};

/** A connection that stopped working while forms still use it. */
export type BrokenConnection = {
  provider: string;
  name: string;
  href: string;
  waiting: number;
};

function Mark({
  initials,
  color,
  size = "md",
}: {
  initials: string;
  color: string;
  size?: "sm" | "md";
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[9px] font-bold text-white",
        size === "md" ? "size-10 text-[13px]" : "size-9 text-[12px]",
      )}
      style={{ backgroundColor: color }}
    >
      {initials}
    </span>
  );
}

const TONE_CLASS = {
  ok: "bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)]",
  warn: "bg-[var(--chip-draft-bg)] text-[var(--chip-draft-fg)]",
  err: "bg-[var(--chip-failed-bg)] text-[var(--chip-failed-fg)]",
  off: "bg-muted text-muted-foreground",
  muted: "text-muted-foreground",
} as const;

export function AppCatalogue({
  formId,
  tiles,
  onForm,
  broken,
  canManage,
}: {
  formId: string;
  tiles: CatalogueTile[];
  onForm: OnFormItem[];
  broken: BrokenConnection[];
  canManage: boolean;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryKey | "all">("all");
  const [sort, setSort] = useState<"popular" | "new" | "name">("popular");
  const [asking, setAsking] = useState(false);

  const counts = useMemo(() => {
    const out: Record<string, number> = { all: tiles.length };
    for (const t of tiles) out[t.category] = (out[t.category] ?? 0) + 1;
    return out;
  }, [tiles]);
  const shown = useMemo(
    () =>
      sortTiles(
        tiles.filter(
          (t) =>
            (category === "all" || t.category === category) && matchesSearch(t, query),
        ),
        sort,
      ),
    [tiles, category, query, sort],
  );
  // Those on the form first, as the design shows them.
  const ordered = [
    ...shown.filter((t) => t.state === "on_form"),
    ...shown.filter((t) => t.state !== "on_form"),
  ];

  return (
    <div className="flex flex-col gap-5">
      {broken.map((b) => (
        <div
          key={b.provider}
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3.5 py-3 text-[13.5px] text-[var(--alert-error-fg)]"
        >
          <TriangleAlert className="size-[17px] shrink-0" />
          <span className="min-w-0 flex-1">
            <b>{b.name} needs reconnecting.</b>{" "}
            {b.waiting > 0
              ? `${b.waiting} response${b.waiting === 1 ? " is" : "s are"} waiting to be sent.`
              : "New responses will wait until it's reconnected."}
          </span>
          <Button asChild size="sm" className="max-md:w-full">
            <Link href={b.href}>Reconnect {b.name}</Link>
          </Button>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* A phone has "Apps" in its own header already. */}
        <div className="flex items-baseline gap-2.5 max-md:hidden">
          <h2 className="text-[22px] font-bold tracking-tight">Apps</h2>
          <span className="bg-muted rounded-full px-2 py-0.5 text-[11.5px] font-semibold">
            {tiles.length} apps
          </span>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            aria-label="Search apps"
            placeholder="Search apps"
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {onForm.length > 0 && (
        <section
          aria-labelledby="on-this-form"
          className="border-border flex flex-col gap-3 rounded-md border p-3.5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3
              id="on-this-form"
              className="text-muted-foreground text-[11.5px] font-bold tracking-wide"
            >
              ON THIS FORM · {onForm.length}
            </h3>
            <span className="text-muted-foreground text-xs max-md:hidden">
              Every response goes to each app below, with retries if an app is down
            </span>
          </div>
          <ul className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {onForm.map((item) => (
              <OnFormCard
                key={item.key}
                formId={formId}
                item={item}
                canManage={canManage}
              />
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-muted-foreground text-[11.5px] font-bold tracking-wide">
            ALL APPS
          </h3>
          <div role="group" aria-label="Sort" className="flex gap-1">
            {(
              [
                ["popular", "Popular"],
                ["new", "New"],
                ["name", "A to Z"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={sort === key}
                onClick={() => setSort(key)}
                className={cn(
                  "rounded-full px-3 py-1 text-[13px] font-semibold",
                  sort === key
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div
          role="group"
          aria-label="Categories"
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
        >
          {[{ key: "all" as const, label: "All" }, ...CATEGORIES]
            .filter((c) => counts[c.key])
            .map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={category === c.key}
                onClick={() => setCategory(c.key)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-[13px] font-semibold whitespace-nowrap",
                  category === c.key
                    ? "bg-foreground text-background border-foreground"
                    : "border-border hover:bg-muted",
                )}
              >
                {c.label} <span className="opacity-70">{counts[c.key]}</span>
              </button>
            ))}
        </div>

        {ordered.length === 0 ? (
          <p className="text-muted-foreground py-6 text-sm">
            No app matches &ldquo;{query}&rdquo;.{" "}
            <button
              type="button"
              className="text-foreground font-semibold underline"
              onClick={() => setAsking(true)}
            >
              Ask for it
            </button>
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {ordered.map((tile) => (
              <TileCard key={tile.key} tile={tile} />
            ))}
          </ul>
        )}
        <p className="text-muted-foreground text-[13px]">
          Missing one? Webhooks and Zapier reach the rest.{" "}
          <button
            type="button"
            className="text-foreground font-semibold underline-offset-2 hover:underline"
            onClick={() => setAsking(true)}
          >
            Ask for an integration
          </button>
        </p>
      </div>

      <AskDialog formId={formId} open={asking} onOpenChange={setAsking} initial={query} />
    </div>
  );
}

function OnFormCard({
  formId,
  item,
  canManage,
}: {
  formId: string;
  item: OnFormItem;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <li className="border-border bg-card flex flex-wrap items-center gap-3 rounded-sm border p-3">
      <Mark initials={item.initials} color={item.color} size="sm" />
      <Link href={item.href} className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold">{item.name}</span>
        <span className="text-muted-foreground block truncate text-[12.5px]">
          {item.detail}
        </span>
      </Link>
      {item.provider && item.failed > 0 && canManage && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          className="order-last w-full md:hidden"
          onClick={() =>
            start(async () => {
              const r = await retryDeliveriesAction(formId, item.provider!, null);
              if (r.ok) {
                toast.success(
                  r.retried
                    ? `Sending ${r.retried} again.`
                    : "Nothing could be sent again yet.",
                );
                router.refresh();
              } else toast.error(r.message);
            })
          }
        >
          {pending ? <ButtonSpinner /> : <RotateCw />}
          Retry failed
        </Button>
      )}
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-bold",
          TONE_CLASS[item.tone],
        )}
      >
        {item.tone === "warn" || item.tone === "err" ? (
          <CircleAlert className="size-3.5" aria-hidden />
        ) : null}
        {item.badge}
      </span>
      <ChevronRight
        className="text-muted-foreground size-4 shrink-0 md:hidden"
        aria-hidden
      />
    </li>
  );
}

function TileCard({ tile }: { tile: CatalogueTile }) {
  const active = tile.state === "on_form";
  return (
    <li
      className={cn(
        "bg-card relative flex flex-col gap-2.5 rounded-md border p-4",
        active ? "border-[1.5px] border-[var(--chip-progress-dot)]/50" : "border-border",
      )}
    >
      <div className="flex items-center gap-3">
        <Mark initials={tile.initials} color={tile.color} />
        <h4 className="min-w-0 truncate text-[15px] font-bold">
          {/* The whole tile opens the app. */}
          <Link href={tile.href} className="after:absolute after:inset-0">
            {tile.name}
            <TileOpening />
          </Link>
        </h4>
      </div>
      <p className="text-muted-foreground text-[13px] leading-snug">{tile.blurb}</p>
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <span className="flex items-center gap-1.5">
          {active && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-live-bg)] px-2 py-0.5 text-[12px] font-bold text-[var(--chip-live-fg)]">
              <Check className="size-3.5" aria-hidden /> On this form
            </span>
          )}
          {!active && tile.state === "connected" && (
            <span className="bg-muted rounded-full px-2 py-0.5 text-[12px] font-semibold">
              Connected
            </span>
          )}
          {tile.isNew && !active && (
            <span className="rounded-full bg-[#FCE9E5] px-2 py-0.5 text-[12px] font-bold text-[#A9301C]">
              New
            </span>
          )}
          {tile.lockedPlan && <PlanBadge plan={tile.lockedPlan} />}
        </span>
        {active || tile.note ? (
          <span className={cn("text-[12.5px]", TONE_CLASS[tile.noteTone])}>
            {tile.note}
          </span>
        ) : tile.state === "not_set_up" ? (
          // Its keys aren't on this server: not offered yet (HF-88).
          <span className="text-muted-foreground text-[12.5px]">Coming soon</span>
        ) : (
          <span
            aria-hidden
            className="border-border rounded-full border px-3 py-1 text-[13px] font-semibold"
          >
            {tile.state === "connected" ? "Use existing connection" : "Add"}
          </span>
        )}
      </div>
    </li>
  );
}

/** Said while an app's page loads, so a click is never silent (bug list
 * HF-88: HubSpot's first click looked like nothing happened). */
function TileOpening() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span role="status" className="text-muted-foreground ml-2 text-[12.5px] font-normal">
      Opening…
    </span>
  ) : null;
}

function AskDialog({
  formId,
  open,
  onOpenChange,
  initial,
}: {
  formId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ask for an integration</DialogTitle>
          <DialogDescription>
            Tell us which app you&apos;d like responses sent to. We read every request.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            start(async () => {
              const r = await requestIntegrationAction(formId, {
                service: String(data.get("service") ?? ""),
                details: String(data.get("details") ?? ""),
              });
              if (r.ok) {
                setError(null);
                toast.success("Thanks. We've got your request.");
                onOpenChange(false);
              } else setError(r.message);
            });
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ask-service">App</Label>
            <Input
              id="ask-service"
              name="service"
              required
              minLength={2}
              maxLength={80}
              defaultValue={initial}
              placeholder="Kit, Klaviyo, Trello…"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ask-details">What should it send? (optional)</Label>
            <Textarea id="ask-details" name="details" maxLength={500} rows={3} />
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <ButtonSpinner />}
              Send request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
