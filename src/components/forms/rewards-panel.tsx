"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Download,
  Info,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "cn";
import {
  addCodesAction,
  saveRewardsAction,
  savePromoterAction,
  setLegalTickAction,
  startGameAction,
  stopGameAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/reward-actions";
import { PlanLockNote } from "@/components/shared/plan-gate";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { WheelSvg } from "@/components/runtime/reward-game";
import {
  BADGE_MILESTONES,
  MAX_BADGES,
  MILESTONE_LABEL,
  type BadgeV1,
  type PointsConfig,
} from "@/domains/gamification/points";
import {
  GAME_KIND_LABEL,
  LEGAL_NOTE,
  LEGAL_TICK,
  LIMIT_BY,
  LIMIT_BY_LABEL,
  MAX_PRIZES,
  NO_PRIZE_LABEL,
  chanceTotal,
  formatChance,
  inkOn,
  parseChance,
  sliceColors,
  type GameKind,
  type LimitBy,
  type PrizeInput,
} from "@/domains/gamification/prizes";
import type {
  PlayRow,
  PrizesOverview,
  RewardSettings,
} from "@/domains/gamification/game";
import { toast } from "@/lib/toast";

type Tab = "setup" | "prizes";

const PLAY_ONCE: Record<LimitBy, string> = {
  email: "Each email can play once.",
  browser: "Each browser can play once.",
  response: "Each response can play once.",
};

type DraftPrize = PrizeInput & { id?: string; chanceText: string; key: string };

const toDraft = (p: PrizeInput & { id?: string }, i: number): DraftPrize => ({
  ...p,
  chanceText: formatChance(p.chanceBp).replace("%", ""),
  key: p.id ?? `new-${i}`,
});

/** datetime-local value from an ISO time, in the browser's zone. */
function localInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Settings → Rewards (P3 spec 58, screens game-01 and game-02): points
 * and badges, the wheel or scratch card editor with a live preview, and
 * Prizes and plays with the legal check.
 */
export function RewardsPanel({
  formId,
  tab,
  initial,
  overview,
  plays,
  prizeFilter,
  showEmails,
  canExport,
  canTickLegal,
  canManage,
  upgrade,
  takesPayment,
  formLive,
  problems,
  primary,
  termsHref,
  termsWaiting = false,
}: {
  formId: string;
  tab: Tab;
  initial: RewardSettings;
  overview: PrizesOverview | null;
  plays: PlayRow[];
  prizeFilter: string | null;
  showEmails: boolean;
  canExport: boolean;
  canTickLegal: boolean;
  canManage: boolean;
  upgrade: { points: string | null; game: string | null };
  takesPayment: boolean;
  formLive: boolean;
  /** What stops the saved game going live, from the server. */
  problems: string[];
  primary: string;
  termsHref: string | null;
  /** A game is set up but its chances don't add up to 100% yet. */
  termsWaiting?: boolean;
}) {
  const base = `/forms/${formId}/settings?section=rewards`;
  return (
    <div className="flex flex-col gap-5" data-testid="rewards-panel">
      <div>
        <h2 className="font-heading text-2xl font-bold">Rewards</h2>
        <p className="text-muted-foreground mt-1.5 max-w-[680px] text-sm">
          Make long forms and feedback surveys more fun to finish: points for each answer,
          badges at milestones, and an optional spin-the-wheel or scratch card at the end.
          Draws happen on the server and are limited per person.
        </p>
      </div>
      <nav
        aria-label="Rewards"
        className="border-border bg-background flex gap-1 rounded-[12px] border px-2"
      >
        {(
          [
            ["setup", "Setup", base],
            ["prizes", "Prizes and plays", `${base}&tab=prizes`],
          ] as const
        ).map(([key, label, href]) => (
          <Link
            key={key}
            href={href}
            scroll={false}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-2.5 text-[13.5px] font-semibold",
              tab === key
                ? "border-ink text-foreground"
                : "text-muted-foreground border-transparent",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {tab === "setup" ? (
        <SetupTab
          formId={formId}
          initial={initial}
          overview={overview}
          canManage={canManage}
          upgrade={upgrade}
          takesPayment={takesPayment}
          formLive={formLive}
          problems={problems}
          primary={primary}
        />
      ) : (
        <PrizesTab
          formId={formId}
          initial={initial}
          overview={overview}
          plays={plays}
          prizeFilter={prizeFilter}
          showEmails={showEmails}
          canExport={canExport}
          canTickLegal={canTickLegal}
          canManage={canManage}
          takesPayment={takesPayment}
          termsHref={termsHref}
          termsWaiting={termsWaiting}
        />
      )}
    </div>
  );
}

function PlanChip({ children }: { children: string }) {
  return (
    <span className="bg-hover-wash rounded-full px-2 py-0.5 text-[11px] font-bold tracking-[0.06em]">
      {children}
    </span>
  );
}

function Note({
  tone,
  children,
}: {
  tone: "warn" | "info" | "good" | "bad";
  children: React.ReactNode;
}) {
  const Icon = tone === "good" ? Check : tone === "info" ? Info : AlertTriangle;
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]",
        tone === "warn" && "bg-[#fdf3dc] text-[#6b4a05]",
        tone === "bad" && "bg-[#fde8e4] text-[#8a2414]",
        tone === "good" && "bg-[#e3f1e8] text-[#1f5436]",
        tone === "info" && "bg-hover-wash text-muted-foreground",
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

// --- Setup -----------------------------------------------------------

function SetupTab({
  formId,
  initial,
  overview,
  canManage,
  upgrade,
  takesPayment,
  formLive,
  problems,
  primary,
}: {
  formId: string;
  initial: RewardSettings;
  overview: PrizesOverview | null;
  canManage: boolean;
  upgrade: { points: string | null; game: string | null };
  takesPayment: boolean;
  formLive: boolean;
  problems: string[];
  primary: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [points, setPoints] = useState<PointsConfig>(initial.points);
  const [kind, setKind] = useState<GameKind | null>(initial.game.kind);
  const [prizes, setPrizes] = useState<DraftPrize[]>(() =>
    initial.game.prizes.map(toDraft),
  );
  const [limitBy, setLimitBy] = useState<LimitBy>(initial.game.limitBy);
  const [endsAt, setEndsAt] = useState(localInput(initial.game.endsAt));
  const [ageCheck, setAgeCheck] = useState(initial.game.ageCheck);
  const [ownTerms, setOwnTerms] = useState(!!initial.game.termsUrl);
  const [termsUrl, setTermsUrl] = useState(initial.game.termsUrl ?? "");
  const [error, setError] = useState<string | null>(null);

  const total = chanceTotal(prizes);
  const colors = sliceColors(prizes, primary);
  const pools = useMemo(
    () => new Map((overview?.prizes ?? []).map((p) => [p.id, p])),
    [overview],
  );
  const outIds = new Set((overview?.prizes ?? []).filter((p) => p.out).map((p) => p.id));
  const wheel = prizes
    .map((p, i) => ({ p, color: colors[i] }))
    .filter(({ p }) => !p.id || !outIds.has(p.id))
    .map(({ p, color }) => ({ label: p.label || "Prize", color, ink: inkOn(color) }));

  function update(key: string, patch: Partial<DraftPrize>) {
    setPrizes((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }
  function setBadge(id: string, patch: Partial<BadgeV1>) {
    setPoints((c) => ({
      ...c,
      badges: c.badges.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  }

  function save() {
    setError(null);
    const bad = prizes.find((p) => parseChance(p.chanceText) === null);
    if (kind && bad) {
      setError(
        `Check the chance for "${bad.label || "a prize"}": a percent like 20 or 0.5.`,
      );
      return;
    }
    const input = {
      points,
      game: {
        kind,
        limitBy,
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        ageCheck,
        termsUrl: ownTerms && termsUrl.trim() ? termsUrl.trim() : null,
        prizes: prizes.map((p) => ({
          ...(p.id ? { id: p.id } : {}),
          label: p.label,
          chanceBp: parseChance(p.chanceText) ?? 0,
          isNoPrize: p.isNoPrize,
          stock: p.isNoPrize ? null : p.stock,
          codeMode: p.isNoPrize ? "none" : p.codeMode,
          fixedCode: p.codeMode === "fixed" ? p.fixedCode : null,
        })),
      },
    };
    startTransition(async () => {
      const result = await saveRewardsAction(formId, input);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      // New prizes get their ids, so the next save updates them.
      if (result.prizeIds && kind) {
        setPrizes((list) =>
          list.map((p, i) => ({ ...p, id: result.prizeIds![i] ?? p.id })),
        );
      }
      toast.success(
        initial.live && kind
          ? "Saved. Changes to chances or stock apply to new plays."
          : "Saved.",
      );
      router.refresh();
    });
  }

  function start() {
    startTransition(async () => {
      const result = await startGameAction(formId);
      if (!result.ok) setError(result.message);
      else {
        toast.success("The game is live.");
        router.refresh();
      }
    });
  }
  function stop() {
    startTransition(async () => {
      const result = await stopGameAction(formId);
      if (result.ok) {
        toast.success("The game is stopped. The form works as before.");
        router.refresh();
      }
    });
  }

  const pointsLocked = !canManage || !!upgrade.points;
  const gameLocked = !canManage || !!upgrade.game;

  return (
    <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* Points and badges */}
        <section className="border-border bg-background flex flex-col gap-3 rounded-[12px] border px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold">Points and badges</h3>
            <PlanChip>STARTER</PlanChip>
            <span className="grow" />
            <Label htmlFor="points-on" className="text-muted-foreground text-[13px]">
              Points while answering
            </Label>
            <Switch
              id="points-on"
              checked={points.on}
              disabled={pointsLocked}
              onCheckedChange={(on) => setPoints((c) => ({ ...c, on }))}
            />
          </div>
          {upgrade.points && <PlanLockNote feature="game_points" />}
          <fieldset
            disabled={pointsLocked}
            className="grid grid-cols-1 gap-3 @md:grid-cols-3"
          >
            {(
              [
                ["perAnswer", "Points per answered question", 1, 100],
                ["optionalBonus", "Extra points for optional questions", 0, 100],
                ["finish", "Points for finishing", 0, 500],
              ] as const
            ).map(([key, label, min, max]) => (
              <div key={key} className="flex flex-col gap-1.5">
                <Label htmlFor={`points-${key}`}>{label}</Label>
                <Input
                  id={`points-${key}`}
                  type="number"
                  inputMode="numeric"
                  min={min}
                  max={max}
                  value={points[key]}
                  onChange={(e) =>
                    setPoints((c) => ({
                      ...c,
                      [key]: Math.max(
                        min,
                        Math.min(max, Math.round(Number(e.target.value) || 0)),
                      ),
                    }))
                  }
                />
              </div>
            ))}
          </fieldset>
          <fieldset disabled={pointsLocked} className="grid gap-2 @2xl:grid-cols-2">
            <legend className="sr-only">Badges</legend>
            {points.badges.map((b) => (
              <div
                key={b.id}
                className="border-border flex items-center gap-2 rounded-[10px] border px-2.5 py-2"
              >
                <Input
                  aria-label="Emoji"
                  value={b.emoji}
                  maxLength={16}
                  onChange={(e) => setBadge(b.id, { emoji: e.target.value })}
                  className="h-9 w-12 px-1 text-center text-lg"
                />
                <div className="flex min-w-0 grow flex-col gap-1">
                  <Input
                    aria-label="Badge name"
                    value={b.name}
                    maxLength={30}
                    onChange={(e) => setBadge(b.id, { name: e.target.value })}
                    className="h-8 font-semibold"
                  />
                  <select
                    aria-label="Milestone"
                    value={b.milestone}
                    onChange={(e) =>
                      setBadge(b.id, {
                        milestone: e.target.value as BadgeV1["milestone"],
                      })
                    }
                    className="text-muted-foreground bg-transparent text-[12.5px]"
                  >
                    {BADGE_MILESTONES.map((m) => (
                      <option key={m} value={m}>
                        {MILESTONE_LABEL[m]}
                      </option>
                    ))}
                  </select>
                </div>
                <Switch
                  aria-label={`${b.name} badge`}
                  checked={b.on}
                  onCheckedChange={(on) => setBadge(b.id, { on })}
                />
                <button
                  type="button"
                  aria-label={`Remove ${b.name}`}
                  className="hover:bg-hover-wash rounded-full p-1"
                  onClick={() =>
                    setPoints((c) => ({
                      ...c,
                      badges: c.badges.filter((x) => x.id !== b.id),
                    }))
                  }
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </fieldset>
          {!pointsLocked && points.badges.length < MAX_BADGES && (
            <div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setPoints((c) => ({
                    ...c,
                    badges: [
                      ...c.badges,
                      {
                        id: `b${Date.now().toString(36)}`,
                        name: "New badge",
                        emoji: "⭐",
                        milestone: "three_quarters",
                        on: true,
                      },
                    ],
                  }))
                }
              >
                <Plus className="size-3.5" />
                Add a badge
              </Button>
            </div>
          )}
          <p className="text-muted-foreground text-[12.5px]">
            Points have no money value and can&apos;t be spent. The server works them out
            again from the saved answers when the form is sent.
          </p>
        </section>

        {/* Reward at the end */}
        <section className="border-border bg-background flex flex-col gap-3 rounded-[12px] border px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold">Reward at the end</h3>
            <PlanChip>PRO</PlanChip>
            {initial.live && (
              <span className="rounded-full bg-[#e3f1e8] px-2 py-0.5 text-[11px] font-bold text-[#1f5436]">
                LIVE
              </span>
            )}
            <span className="grow" />
            <div role="radiogroup" aria-label="Reward at the end" className="flex gap-1">
              {([null, "wheel", "scratch"] as const).map((k) => (
                <button
                  key={k ?? "none"}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  disabled={gameLocked || (k !== null && takesPayment)}
                  onClick={() => setKind(k)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[13px] font-semibold disabled:opacity-50",
                    kind === k ? "border-ink bg-hover-wash" : "border-border",
                  )}
                >
                  {k ? GAME_KIND_LABEL[k] : "None"}
                </button>
              ))}
            </div>
          </div>
          {upgrade.game && <PlanLockNote feature="reward_games" />}
          {takesPayment && (
            <Note tone="bad">
              Reward games can&apos;t be used on a form that takes a payment. Playing must
              be free.
            </Note>
          )}
          {kind && (
            <fieldset disabled={gameLocked} className="flex flex-col gap-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-[13.5px]">
                  <thead>
                    <tr className="text-muted-foreground text-left text-[12px]">
                      <th className="py-1.5 font-semibold">Prize</th>
                      <th className="w-[92px] py-1.5 font-semibold">Chance</th>
                      <th className="w-[104px] py-1.5 font-semibold">Stock</th>
                      <th className="py-1.5 font-semibold">Coupon code</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {prizes.map((p, i) => (
                      <tr key={p.key} className="border-border border-t align-top">
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden
                              className="size-3.5 shrink-0 rounded-[4px]"
                              style={{ background: colors[i] }}
                            />
                            <Input
                              aria-label="Prize name"
                              value={p.label}
                              maxLength={40}
                              readOnly={p.isNoPrize}
                              onChange={(e) => update(p.key, { label: e.target.value })}
                              className="h-9 font-semibold"
                            />
                          </div>
                        </td>
                        <td className="py-2 pr-2">
                          <div className="relative">
                            <Input
                              aria-label={`Chance for ${p.label}`}
                              data-testid="prize-chance"
                              inputMode="decimal"
                              value={p.chanceText}
                              onChange={(e) =>
                                update(p.key, { chanceText: e.target.value })
                              }
                              className={cn(
                                "h-9 pr-6 text-right tabular-nums",
                                parseChance(p.chanceText) === null &&
                                  "border-destructive",
                              )}
                            />
                            <span className="text-muted-foreground absolute top-2 right-2 text-[13px]">
                              %
                            </span>
                          </div>
                        </td>
                        <td className="py-2 pr-2">
                          {p.isNoPrize ? (
                            <span className="text-muted-foreground text-[12.5px]">
                              n/a
                            </span>
                          ) : (
                            <Input
                              aria-label={`Stock for ${p.label}`}
                              inputMode="numeric"
                              placeholder="No limit"
                              value={p.stock ?? ""}
                              onChange={(e) => {
                                const v = e.target.value.replace(/\D/g, "");
                                update(p.key, {
                                  stock: v ? Math.min(1_000_000, Number(v)) : null,
                                });
                              }}
                              className="h-9 tabular-nums"
                            />
                          )}
                        </td>
                        <td className="py-2 pr-2">
                          {p.isNoPrize ? (
                            <span className="text-muted-foreground text-[12.5px]">
                              n/a
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                aria-label={`Coupon code for ${p.label}`}
                                value={p.codeMode}
                                onChange={(e) =>
                                  update(p.key, {
                                    codeMode: e.target.value as PrizeInput["codeMode"],
                                  })
                                }
                                className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
                              >
                                <option value="none">None</option>
                                <option value="fixed">One code for everyone</option>
                                <option value="pool">Pool of unique codes</option>
                              </select>
                              {p.codeMode === "fixed" && (
                                <Input
                                  aria-label="Code for everyone"
                                  value={p.fixedCode ?? ""}
                                  maxLength={40}
                                  placeholder="BREW15"
                                  onChange={(e) =>
                                    update(p.key, {
                                      fixedCode: e.target.value.trim() || null,
                                    })
                                  }
                                  className="h-9 w-[130px] font-mono"
                                />
                              )}
                              {p.codeMode === "pool" && (
                                <span className="text-muted-foreground text-[12.5px]">
                                  {p.id && pools.get(p.id)
                                    ? `Pool · ${pools.get(p.id)!.codesTotal} codes`
                                    : "Add codes in Prizes and plays after saving"}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2">
                          {!p.isNoPrize && (
                            <button
                              type="button"
                              aria-label={`Remove ${p.label}`}
                              className="hover:bg-hover-wash rounded-full p-1.5"
                              onClick={() =>
                                setPrizes((list) => list.filter((x) => x.key !== p.key))
                              }
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {prizes.length < MAX_PRIZES && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setPrizes((list) => {
                        const noPrize = list.findIndex((p) => p.isNoPrize);
                        const added: DraftPrize = {
                          label: "",
                          chanceBp: 0,
                          chanceText: "0",
                          isNoPrize: false,
                          stock: null,
                          codeMode: "none",
                          fixedCode: null,
                          key: `new-${Date.now()}`,
                        };
                        const at = noPrize === -1 ? list.length : noPrize;
                        return [...list.slice(0, at), added, ...list.slice(at)];
                      })
                    }
                  >
                    <Plus className="size-3.5" />
                    Add a prize
                  </Button>
                )}
                {!prizes.some((p) => p.isNoPrize) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setPrizes((list) => [
                        ...list,
                        toDraft(
                          {
                            label: NO_PRIZE_LABEL,
                            chanceBp: 0,
                            isNoPrize: true,
                            stock: null,
                            codeMode: "none",
                            fixedCode: null,
                          },
                          list.length,
                        ),
                      ])
                    }
                  >
                    Add &quot;No prize this time&quot;
                  </Button>
                )}
                <span className="grow" />
                <span
                  data-testid="chance-total"
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-bold",
                    total.ok
                      ? "bg-[#e3f1e8] text-[#1f5436]"
                      : "bg-[#fde8e4] text-[#8a2414]",
                  )}
                >
                  {total.ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                  {parseableTotal(prizes) ?? total.text}
                </span>
              </div>
            </fieldset>
          )}
        </section>
      </div>

      {/* Right column: preview, who can play, status */}
      <div className="flex flex-col gap-4">
        {kind === "wheel" && (
          <section className="border-border bg-background flex flex-col items-center gap-2.5 rounded-[12px] border px-4 py-4">
            <div className="flex w-full items-center">
              <span className="text-muted-foreground text-[11px] font-bold tracking-[0.08em] uppercase">
                Preview
              </span>
              <span className="grow" />
              <span className="text-muted-foreground text-[12px]">
                Equal slices for every prize
              </span>
            </div>
            <div className="relative">
              <span
                aria-hidden
                className="border-t-ink absolute top-[-6px] left-1/2 z-[1] size-0 -translate-x-1/2 border-x-[10px] border-t-[16px] border-x-transparent"
              />
              <WheelSvg slices={wheel} size={220} />
            </div>
          </section>
        )}
        {kind && (
          <section className="border-border bg-background flex flex-col gap-3 rounded-[12px] border px-4 py-4">
            <fieldset disabled={gameLocked} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="reward-limit">Who can play</Label>
                <select
                  id="reward-limit"
                  value={limitBy}
                  onChange={(e) => setLimitBy(e.target.value as LimitBy)}
                  className="border-input bg-field h-10 rounded-sm border px-2 text-sm"
                >
                  {LIMIT_BY.map((l) => (
                    <option key={l} value={l}>
                      {LIMIT_BY_LABEL[l]}
                    </option>
                  ))}
                </select>
                <span className="text-muted-foreground text-[12px]">
                  {limitBy === "email"
                    ? "Needs a required email question. Always at most once per response."
                    : "Always at most once per response."}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="reward-ends">Ends on</Label>
                <Input
                  id="reward-ends"
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                />
                <span className="text-muted-foreground text-[12px]">
                  After it, the form still works but shows no game.
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <Switch
                  id="reward-age"
                  checked={ageCheck}
                  onCheckedChange={setAgeCheck}
                />
                <Label htmlFor="reward-age" className="font-normal">
                  Players must be 18 or over
                </Label>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">Terms link</span>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="reward-terms"
                    checked={!ownTerms}
                    onChange={() => setOwnTerms(false)}
                  />
                  Generated page
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="reward-terms"
                    checked={ownTerms}
                    onChange={() => setOwnTerms(true)}
                  />
                  My own page
                </label>
                {ownTerms && (
                  <Input
                    aria-label="Your terms page"
                    placeholder="https://"
                    value={termsUrl}
                    onChange={(e) => setTermsUrl(e.target.value)}
                  />
                )}
              </div>
            </fieldset>
            <Note tone="warn">
              This is a prize promotion. Before publishing, an owner or admin must tick
              the legal check and add your business name and address in Prizes and plays.
            </Note>
          </section>
        )}
        <section className="border-border bg-background flex flex-col gap-3 rounded-[12px] border px-4 py-4">
          {kind && initial.game.kind && problems.length > 0 && (
            <div className="flex flex-col gap-1.5" data-testid="reward-problems">
              <span className="text-sm font-semibold">Before the game can go live</span>
              <ul className="flex flex-col gap-1 text-[13px] text-[#8a2414]">
                {problems.map((p) => (
                  <li key={p} className="flex gap-1.5">
                    <X aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {kind && initial.game.kind && !initial.live && problems.length === 0 && (
            <Note tone="good">
              {formLive
                ? "Ready. Start the game, or publish the form to start it."
                : "Ready. The game starts when you publish the form."}
            </Note>
          )}
          {error && (
            <p role="alert" className="text-destructive text-[13px]">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={save}
              // Nothing to save when the plan has neither (HF-110).
              disabled={!canManage || pending || (!!upgrade.points && !!upgrade.game)}
            >
              {pending && <ButtonSpinner />}
              Save
            </Button>
            {initial.game.kind && kind && !initial.live && formLive && (
              <Button
                type="button"
                variant="outline"
                onClick={start}
                disabled={!canManage || pending || problems.length > 0}
              >
                Start the game
              </Button>
            )}
            {initial.live && (
              <Button
                type="button"
                variant="outline"
                onClick={stop}
                disabled={!canManage || pending}
              >
                Stop the game
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/** The total while typing, from what parses. */
function parseableTotal(prizes: DraftPrize[]): string | null {
  const bps = prizes.map((p) => parseChance(p.chanceText));
  if (bps.some((b) => b === null)) return "Check the chances";
  return chanceTotal(bps.map((chanceBp) => ({ chanceBp: chanceBp! }))).text;
}

// --- Prizes and plays ------------------------------------------------

function PrizesTab({
  formId,
  initial,
  overview,
  plays,
  prizeFilter,
  showEmails,
  canExport,
  canTickLegal,
  canManage,
  takesPayment,
  termsHref,
  termsWaiting = false,
}: {
  formId: string;
  initial: RewardSettings;
  overview: PrizesOverview | null;
  plays: PlayRow[];
  prizeFilter: string | null;
  showEmails: boolean;
  canExport: boolean;
  canTickLegal: boolean;
  canManage: boolean;
  takesPayment: boolean;
  termsHref: string | null;
  /** A game is set up but its chances don't add up to 100% yet. */
  termsWaiting?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState<string | null>(null);
  const [codes, setCodes] = useState("");
  const [name, setName] = useState(initial.promoter.name);
  const [address, setAddress] = useState(initial.promoter.address);
  const [error, setError] = useState<string | null>(null);
  const base = `/forms/${formId}/settings?section=rewards&tab=prizes`;
  const totals = overview?.totals ?? {
    plays: 0,
    prizesGiven: 0,
    noPrize: 0,
    codesLeft: 0,
  };
  const colors = sliceColors(overview?.prizes ?? [], "#C93A23");

  function tick(ticked: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await setLegalTickAction(formId, ticked);
      if (!result.ok) setError(result.message);
      else router.refresh();
    });
  }
  function savePromoter() {
    setError(null);
    startTransition(async () => {
      const result = await savePromoterAction(formId, { name, address });
      if (!result.ok) setError(result.message);
      else {
        toast.success("Saved.");
        router.refresh();
      }
    });
  }
  function submitCodes(prizeId: string) {
    startTransition(async () => {
      const result = await addCodesAction(formId, prizeId, codes);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(
        `Added ${result.added.toLocaleString("en-US")} ${result.added === 1 ? "code" : "codes"}${
          result.duplicates ? `; ${result.duplicates} duplicates dropped` : ""
        }${result.invalid ? `; ${result.invalid} skipped` : ""}.`,
      );
      setCodes("");
      setAdding(null);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="border-border bg-background flex min-w-0 flex-col gap-3 rounded-[12px] border px-5 py-4">
        <div className="grid grid-cols-2 gap-2.5 @xl:grid-cols-4">
          {(
            [
              [totals.plays, "plays"],
              [totals.prizesGiven, "prizes given"],
              [totals.noPrize, "no prize"],
              [totals.codesLeft, "codes left"],
            ] as const
          ).map(([n, label]) => (
            <div
              key={label}
              className="bg-hover-wash flex flex-col rounded-[10px] px-3 py-2.5"
            >
              <b className="text-xl tabular-nums">{n.toLocaleString("en-US")}</b>
              <span className="text-muted-foreground text-[12.5px]">{label}</span>
            </div>
          ))}
        </div>
        {overview?.warnings.map((w) => (
          <Note key={w} tone="warn">
            {w}
          </Note>
        ))}
        {!overview || !overview.prizes.length ? (
          <p className="text-muted-foreground text-sm">
            Set up a wheel or scratch card in Setup first.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-[13.5px]">
              <thead>
                <tr className="text-muted-foreground text-left text-[12px]">
                  <th className="py-1.5 font-semibold">Prize</th>
                  <th className="py-1.5 font-semibold">Chance</th>
                  <th className="py-1.5 font-semibold">Given</th>
                  <th className="py-1.5 font-semibold">Stock left</th>
                  <th className="py-1.5 font-semibold">Codes left</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {overview.prizes.map((p, i) => (
                  <tr key={p.id} className="border-border border-t align-top">
                    <td className="py-2 pr-2">
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden
                          className="size-3.5 shrink-0 rounded-[4px]"
                          style={{ background: colors[i] }}
                        />
                        <b>{p.label}</b>
                      </span>
                    </td>
                    <td className="py-2 tabular-nums">
                      {p.isNoPrize && overview.movedBp
                        ? `${formatChance(p.chanceBp)} + ${formatChance(overview.movedBp)}`
                        : formatChance(p.chanceBp)}
                    </td>
                    <td className="py-2 tabular-nums">
                      {p.given.toLocaleString("en-US")}
                    </td>
                    <td className="py-2">
                      {p.isNoPrize ? (
                        <span className="text-muted-foreground">n/a</span>
                      ) : p.out && (p.stockLeft === 0 || p.codeMode === "pool") ? (
                        <span className="rounded-full bg-[#fde8e4] px-2 py-0.5 text-[12px] font-bold text-[#8a2414]">
                          Out of stock
                        </span>
                      ) : p.stockLeft === null ? (
                        "No limit"
                      ) : (
                        p.stockLeft
                      )}
                    </td>
                    <td className="py-2">
                      {p.codeMode === "pool" ? (
                        <span>
                          <b className="tabular-nums">{p.codesLeft}</b> of {p.codesTotal}
                        </span>
                      ) : p.codeMode === "fixed" ? (
                        <span className="font-mono">{p.fixedCode}</span>
                      ) : (
                        <span className="text-muted-foreground">
                          {p.isNoPrize ? "n/a" : "None"}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      {p.codeMode === "pool" && canManage && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setAdding(adding === p.id ? null : p.id)}
                        >
                          Add codes
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {adding && (
          <div className="border-border flex flex-col gap-2 rounded-[10px] border p-3">
            <Label htmlFor="reward-codes">
              Paste codes, one per line, or upload a CSV (first column). Up to 10,000 per
              prize, 40 characters each. Duplicates are dropped.
            </Label>
            <Textarea
              id="reward-codes"
              rows={5}
              value={codes}
              onChange={(e) => setCodes(e.target.value)}
              className="font-mono"
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                aria-label="Upload a CSV of codes"
                className="text-[13px]"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setCodes(await file.text());
                }}
              />
              <span className="grow" />
              <Button type="button" variant="ghost" onClick={() => setAdding(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => submitCodes(adding)}
                disabled={pending || !codes.trim()}
              >
                {pending && <ButtonSpinner />}
                Add codes
              </Button>
            </div>
          </div>
        )}
        {overview?.prizes
          .filter((p) => p.out && p.outAt)
          .map((p) => (
            <p key={p.id} className="text-muted-foreground text-[12.5px]">
              {p.label} ran out on {when(p.outAt!)}. Its {formatChance(p.chanceBp)} now
              goes to &quot;No prize this time&quot; and it&apos;s off the wheel.
            </p>
          ))}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-[11px] font-bold tracking-[0.08em] uppercase">
            Latest plays
          </span>
          <span className="grow" />
          <select
            aria-label="Filter by prize"
            value={prizeFilter ?? ""}
            onChange={(e) =>
              router.push(e.target.value ? `${base}&prize=${e.target.value}` : base, {
                scroll: false,
              })
            }
            className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
          >
            <option value="">All prizes</option>
            {overview?.prizes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {canExport && (
            <Button asChild size="sm" variant="outline">
              <a
                href={`/api/forms/${formId}/reward-plays.csv${prizeFilter ? `?prize=${prizeFilter}` : ""}`}
              >
                <Download className="size-3.5" />
                Export CSV
              </a>
            </Button>
          )}
        </div>
        {plays.length === 0 ? (
          <p className="text-muted-foreground text-sm">No plays yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full min-w-[520px] text-[13.5px]"
              data-testid="reward-plays"
            >
              <thead>
                <tr className="text-muted-foreground text-left text-[12px]">
                  <th className="py-1.5 font-semibold">When</th>
                  {showEmails && <th className="py-1.5 font-semibold">Email</th>}
                  <th className="py-1.5 font-semibold">Prize</th>
                  <th className="py-1.5 font-semibold">Code</th>
                </tr>
              </thead>
              <tbody>
                {plays.map((p) => (
                  <tr key={p.id} className="border-border border-t">
                    <td className="py-2 tabular-nums">{when(p.at)}</td>
                    {showEmails && <td className="py-2">{p.email ?? ""}</td>}
                    <td className="py-2">{p.prize}</td>
                    <td className="py-2 font-mono">
                      {p.code ?? <span className="text-muted-foreground">n/a</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex flex-col gap-4">
        <section className="border-border bg-background flex flex-col gap-2.5 rounded-[12px] border px-4 py-4">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-md bg-[#fdf3dc] text-[#6b4a05]">
              <Scale aria-hidden className="size-4" />
            </span>
            <b>Prize promotion check</b>
          </div>
          <p className="text-muted-foreground text-[12.5px] leading-relaxed">
            {LEGAL_NOTE}
          </p>
          <label className="flex items-start gap-2.5 text-[13px]">
            <input
              type="checkbox"
              data-testid="legal-tick"
              checked={!!initial.legal}
              disabled={!canTickLegal || pending}
              onChange={(e) => tick(e.target.checked)}
              className="mt-0.5 size-4"
            />
            <span>{LEGAL_TICK}</span>
          </label>
          {initial.legal?.at ? (
            <span className="text-muted-foreground text-[12px]">
              Ticked by {initial.legal.by ?? "a member"} on {when(initial.legal.at)}
            </span>
          ) : !canTickLegal ? (
            <span className="text-muted-foreground text-[12px]">
              Only an owner or admin can tick this.
            </span>
          ) : null}
        </section>
        <section className="border-border bg-background flex flex-col gap-3 rounded-[12px] border px-4 py-4">
          <fieldset disabled={!canManage} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="promoter-name">Business name</Label>
              <Input
                id="promoter-name"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="promoter-address">Business address</Label>
              <Textarea
                id="promoter-address"
                rows={2}
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div>
              <Button type="button" size="sm" onClick={savePromoter} disabled={pending}>
                Save
              </Button>
            </div>
          </fieldset>
          {termsWaiting && (
            <p className="text-muted-foreground text-[13px]" data-testid="terms-waiting">
              The terms page goes up once the chances add up to 100%.
            </p>
          )}
          {termsHref && (
            <div className="flex items-center gap-2 text-[13px]">
              <span className="grow">Terms page lists prizes, chances and stock</span>
              <Button asChild size="sm" variant="ghost">
                <a href={termsHref} target="_blank" rel="noopener noreferrer">
                  Open
                </a>
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="text-destructive text-[13px]">
              {error}
            </p>
          )}
        </section>
        {takesPayment ? (
          <Note tone="bad">
            This form takes a payment, so it can&apos;t have a reward game. Playing must
            be free.
          </Note>
        ) : (
          <Note tone="good">
            Playing is free: this form has no payment step.{" "}
            {PLAY_ONCE[initial.game.limitBy]}
          </Note>
        )}
      </div>
    </div>
  );
}
