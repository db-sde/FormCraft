"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Trophy } from "lucide-react";
import { cn } from "cn";
import type { EndingReward, RewardSlice } from "@/domains/gamification/play";
import type { EndingGame } from "@/domains/gamification/points";
import {
  shortLabel,
  sliceLabel,
  slicePath,
  stopRotation,
} from "@/domains/gamification/prizes";
import { useReducedMotion } from "./question-media";

/**
 * The reward at the top of the ending (P3 spec 58, screen game-m1). The
 * server already drew the result; the wheel only turns to it and always
 * stops in the middle of the won slice. A scratch card shows the same
 * result under a layer to scratch, with a Reveal button for keyboard
 * and screen-reader users. With reduced motion the result fades in.
 */
export function RewardGameView({
  reward: initial,
  game,
}: {
  reward: EndingReward;
  game?: EndingGame | null;
}) {
  const [revealed, setRevealed] = useState(false);
  // "Too many plays from here": "Try again" plays now, the same play
  // the submit would have made.
  const [reward, setReward] = useState(initial);
  if (reward.status !== "played") {
    return (
      <div className="flex w-full max-w-[420px] flex-col items-center gap-3">
        <p
          role="status"
          data-testid="reward-message"
          className="rounded-[10px] border border-(--st-line) px-4 py-3 text-[15px] font-semibold text-(--st-text)"
        >
          {reward.message}
        </p>
        {reward.status === "try_later" && (
          <TryAgain retry={reward.retry} onReward={setReward} />
        )}
        {game && <GameEarned game={game} />}
      </div>
    );
  }
  return (
    <div
      data-testid="reward-game"
      className="flex w-full max-w-[420px] flex-col items-center gap-3"
    >
      {reward.test && (
        <p className="rounded-full border border-(--st-line) px-3 py-0.5 text-[12px] font-semibold text-(--st-muted)">
          Test draw: no stock used
        </p>
      )}
      {reward.kind === "wheel" ? (
        <Wheel reward={reward} revealed={revealed} onDone={() => setRevealed(true)} />
      ) : (
        <ScratchCard
          reward={reward}
          revealed={revealed}
          onDone={() => setRevealed(true)}
        />
      )}
      <div aria-live="polite" className="flex w-full flex-col items-center gap-3">
        {revealed && <RewardResult reward={reward} />}
      </div>
      {revealed && game && <GameEarned game={game} />}
      <a
        href={reward.termsHref}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[13px] text-(--st-muted) underline underline-offset-2"
      >
        Prize terms and chances
      </a>
    </div>
  );
}

type Played = Extract<EndingReward, { status: "played" }>;
type Retry = Extract<EndingReward, { status: "try_later" }>["retry"];

function TryAgain({
  retry,
  onReward,
}: {
  retry: Retry;
  onReward: (reward: EndingReward) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function again() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/responses/${retry.responseId}/reward`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ageOk: retry.ageOk }),
      });
      const data = res.ok
        ? ((await res.json()) as { reward: EndingReward | null })
        : null;
      if (data?.reward && typeof data.reward.status === "string") {
        onReward(data.reward);
        // Still too many: say so again below the button.
        if (data.reward.status === "try_later") setNote(data.reward.message);
      } else {
        setNote(
          res.ok ? "The game has ended." : "Something went wrong. Please try again.",
        );
      }
    } catch {
      setNote("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        data-testid="reward-retry"
        disabled={busy}
        onClick={again}
        className="h-11 rounded-[10px] bg-(--st-primary) px-6 text-[15px] font-semibold text-(--st-primary-ink) disabled:opacity-60"
      >
        {busy ? "Trying…" : "Try again"}
      </button>
      {note && (
        <p aria-live="polite" className="text-[13px] text-(--st-muted)">
          {note}
        </p>
      )}
    </>
  );
}

function Wheel({
  reward,
  revealed,
  onDone,
}: {
  reward: Played;
  revealed: boolean;
  onDone: () => void;
}) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<"idle" | "spinning" | "done">(
    revealed ? "done" : "idle",
  );
  const target = stopRotation(reward.index, reward.slices.length);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (phase !== "spinning") return;
    const timer = setTimeout(
      () => {
        setPhase("done");
        done.current();
      },
      reduced ? 350 : 4200,
    );
    return () => clearTimeout(timer);
  }, [phase, reduced]);
  const turned = phase !== "idle";
  return (
    <div className="flex flex-col items-center gap-3">
      {phase === "idle" && (
        <p className="text-[16px] font-semibold text-(--st-text)">
          Spin to see what you won
        </p>
      )}
      <div className="relative">
        <span
          aria-hidden
          className="absolute top-[-6px] left-1/2 z-[1] size-0 -translate-x-1/2 border-x-[11px] border-t-[18px] border-x-transparent border-t-(--st-text)"
        />
        <WheelSvg
          slices={reward.slices}
          size={220}
          rotation={turned ? (reduced ? target % 360 : target) : 0}
          animate={!reduced && phase === "spinning"}
          // Reduced motion: no turning, the wheel fades to the result.
          dim={reduced && phase === "spinning"}
        />
      </div>
      {phase === "idle" && (
        <button
          type="button"
          data-testid="reward-spin"
          onClick={() => setPhase("spinning")}
          className="h-11 rounded-[10px] bg-(--st-primary) px-6 text-[15px] font-semibold text-(--st-primary-ink)"
        >
          Spin
        </button>
      )}
    </div>
  );
}

/** Equal slices for every prize: the picture never suggests odds. */
export function WheelSvg({
  slices,
  size,
  rotation = 0,
  animate = false,
  dim = false,
}: {
  slices: RewardSlice[];
  size: number;
  rotation?: number;
  animate?: boolean;
  dim?: boolean;
}) {
  const c = size / 2;
  const r = c - 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`Prize wheel: ${slices.map((s) => s.label).join(", ")}`}
      data-rotation={rotation}
      style={{
        transform: `rotate(${rotation}deg)`,
        opacity: dim ? 0.15 : 1,
        transition: animate
          ? "transform 4s cubic-bezier(0.17, 0.67, 0.12, 0.99)"
          : "opacity 300ms ease-out",
      }}
    >
      {slices.map((s, i) => {
        const label = sliceLabel(i, slices.length, c, r);
        return (
          <g key={i}>
            <path
              d={slicePath(i, slices.length, c, r)}
              fill={s.color}
              stroke="#fff"
              strokeWidth={2}
            />
            <text
              x={label.x}
              y={label.y}
              fill={s.ink}
              fontSize={size > 180 ? 10 : 9}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="middle"
              transform={`rotate(${label.rotate} ${label.x} ${label.y})`}
            >
              {shortLabel(s.label)}
            </text>
          </g>
        );
      })}
      <circle
        cx={c}
        cy={c}
        r={size * 0.09}
        fill="#fff"
        stroke="#17181C"
        strokeWidth={3}
      />
    </svg>
  );
}

function ScratchCard({
  reward,
  revealed,
  onDone,
}: {
  reward: Played;
  revealed: boolean;
  onDone: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scratching = useRef(false);
  const reduced = useReducedMotion();
  const [cleared, setCleared] = useState(revealed);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || cleared) return;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#B8B2A7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fff";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Scratch here", canvas.width / 2, canvas.height / 2 + 5);
  }, [cleared]);

  function reveal() {
    setCleared(true);
    onDone();
  }

  function scratch(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!scratching.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * canvas.width;
    const y = ((event.clientY - box.top) / box.height) * canvas.height;
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  function checkCleared() {
    scratching.current = false;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let clear = 0;
    for (let i = 3; i < pixels.length; i += 16) if (pixels[i] === 0) clear += 1;
    if (clear / (pixels.length / 16) > 0.45) reveal();
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {!cleared && (
        <p className="text-[16px] font-semibold text-(--st-text)">
          Scratch to see what you won
        </p>
      )}
      <div className="relative h-[150px] w-[280px] overflow-hidden rounded-[14px] border border-(--st-line) bg-white">
        <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center">
          <span className="text-[12px] text-(--st-muted)">
            {reward.noPrize ? "" : "You won"}
          </span>
          <b className="text-[18px] leading-tight text-[#17181C]">{reward.label}</b>
        </div>
        <canvas
          ref={canvasRef}
          width={280}
          height={150}
          aria-hidden
          data-testid="scratch-layer"
          onPointerDown={(e) => {
            scratching.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            scratch(e);
          }}
          onPointerMove={scratch}
          onPointerUp={checkCleared}
          className={cn(
            "absolute inset-0 size-full touch-none",
            cleared && "pointer-events-none opacity-0",
            !reduced && "transition-opacity duration-500",
          )}
        />
      </div>
      {!cleared && (
        <button
          type="button"
          data-testid="reward-reveal"
          onClick={reveal}
          className="h-10 rounded-[10px] border border-(--st-line) px-5 text-[14px] font-semibold text-(--st-text)"
        >
          Reveal
        </button>
      )}
    </div>
  );
}

function RewardResult({ reward }: { reward: Played }) {
  const [copied, setCopied] = useState(false);
  if (reward.noPrize) {
    return (
      <div className="fc-step-in text-center" data-testid="reward-result">
        <h3 className="text-[20px] leading-tight font-bold text-(--st-text)">
          {reward.label}
        </h3>
        <p className="mt-1 text-[14px] text-(--st-muted)">
          Not this time, but thank you for taking part. Your answers really help.
        </p>
      </div>
    );
  }
  return (
    <div
      className="fc-step-in flex w-full flex-col items-center gap-3"
      data-testid="reward-result"
    >
      <div className="text-center">
        <div className="text-[13px] text-(--st-muted)">You won</div>
        <h3 className="text-[24px] leading-tight font-bold text-(--st-text)">
          {reward.label}
        </h3>
      </div>
      {reward.code && (
        <div className="flex w-full items-center gap-2 rounded-[12px] border-2 border-dashed border-(--st-line) py-2 pr-2 pl-4">
          <b
            data-testid="reward-code"
            className="flex-1 text-left font-mono text-[18px] tracking-wide text-(--st-text)"
          >
            {reward.code}
          </b>
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard
                ?.writeText(reward.code!)
                .then(() => setCopied(true))
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-[9px] border border-(--st-line) px-3 text-[14px] font-semibold text-(--st-text)"
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {reward.emailed && (
        <p className="text-[13px] text-(--st-muted)">
          We&apos;ve also emailed it to you.
        </p>
      )}
    </div>
  );
}

/** "You earned 180 points" and the badges won. */
export function GameEarned({ game }: { game: EndingGame }) {
  if (game.points === null && !game.badges.length) return null;
  return (
    <div
      data-testid="game-earned"
      className="flex w-full max-w-[420px] flex-col gap-2 rounded-[12px] border border-(--st-line) px-3.5 py-3 text-left"
    >
      <div className="flex items-center gap-2">
        <b className="flex-1 text-[15px] text-(--st-text)">
          {game.points !== null
            ? `You earned ${game.points} ${game.points === 1 ? "point" : "points"}`
            : "Badges earned"}
        </b>
        <Trophy className="size-4 text-(--st-muted)" aria-hidden />
      </div>
      {game.badges.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {game.badges.map((b) => (
            <li
              key={b.id}
              className="rounded-full border border-(--st-line) px-2.5 py-0.5 text-[13px] text-(--st-text)"
            >
              <span aria-hidden>{b.emoji}</span> {b.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
