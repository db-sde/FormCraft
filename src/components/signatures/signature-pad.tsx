"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

/** The three handwriting fonts for a typed signature (font library). */
export const HANDS = ["Caveat", "Dancing Script", "Homemade Apple"] as const;

export type Made = { kind: "typed" | "drawn"; png: string; svg?: string };

/**
 * The signature sheet (P3 spec 28, screen sign-m1): Draw (finger, stylus
 * or mouse, with Clear) or Type (the name in one of 3 handwriting
 * fonts). The result is a PNG (600 x 200, or 300 x 150 for initials) and,
 * for a drawing, its strokes as an SVG path.
 */
export function SignaturePad({
  name,
  types,
  initials = false,
  onUse,
}: {
  name: string;
  types: "both" | "typed" | "drawn";
  initials?: boolean;
  onUse: (made: Made) => void;
}) {
  const W = initials ? 300 : 600;
  const H = initials ? 150 : 200;
  const [mode, setMode] = useState<"draw" | "type">(types === "typed" ? "type" : "draw");
  const [text, setText] = useState(
    initials
      ? name
          .split(/\s+/)
          .map((p) => p[0] ?? "")
          .join("")
          .toUpperCase()
          .slice(0, 4)
      : name,
  );
  const [hand, setHand] = useState<(typeof HANDS)[number]>(HANDS[0]);
  const [strokes, setStrokes] = useState<[number, number][][]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  // The fonts, from Haikuform's own font host.
  useEffect(() => {
    for (const family of HANDS) {
      const id = `hand-${family.replace(/\s+/g, "-")}`;
      if (document.getElementById(id)) continue;
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = `/fonts/css?family=${encodeURIComponent(family)}&w=400`;
      document.head.appendChild(link);
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = "#1a1a2e";
    ctx.lineWidth = initials ? 3 : 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokes) {
      ctx.beginPath();
      stroke.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (stroke.length === 1) ctx.lineTo(stroke[0][0] + 0.5, stroke[0][1]);
      ctx.stroke();
    }
  }, [strokes, W, H, initials]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.round(((e.clientX - r.left) / r.width) * W * 10) / 10,
      Math.round(((e.clientY - r.top) / r.height) * H * 10) / 10,
    ];
  };

  async function typedPng(): Promise<string | null> {
    const value = text.trim();
    if (!value) return null;
    await document.fonts.load(`48px "${hand}"`).catch(() => undefined);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    let size = initials ? 70 : 76;
    do {
      ctx.font = `${size}px "${hand}", cursive`;
      size -= 2;
    } while (ctx.measureText(value).width > W - 40 && size > 16);
    ctx.fillStyle = "#1a1a2e";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(value, W / 2, H / 2 + 4);
    return canvas.toDataURL("image/png");
  }

  async function use() {
    if (mode === "type") {
      const png = await typedPng();
      if (png) onUse({ kind: "typed", png });
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || strokes.length === 0) return;
    const svg = strokes
      .map((s) => `M${s.map(([x, y]) => `${x} ${y}`).join(" L")}`)
      .join(" ");
    onUse({ kind: "drawn", png: canvas.toDataURL("image/png"), svg });
  }

  const ready = mode === "type" ? text.trim().length > 0 : strokes.length > 0;
  return (
    <div className="flex flex-col gap-3" data-testid="signature-pad">
      {types === "both" && (
        <div
          role="tablist"
          aria-label="How to sign"
          className="flex w-fit gap-1 rounded-full bg-[#f1efea] p-1"
        >
          {(["draw", "type"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-full px-4 py-1.5 text-[14px] font-semibold",
                mode === m ? "bg-white text-[#17181c] shadow-sm" : "text-[#6b6a66]",
              )}
            >
              {m === "draw" ? "Draw" : "Type"}
            </button>
          ))}
        </div>
      )}
      {mode === "draw" ? (
        <div className="flex flex-col gap-1.5">
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            aria-label={initials ? "Draw your initials" : "Draw your signature"}
            className="w-full touch-none rounded-[12px] border border-[#d8d5cf] bg-white"
            style={{ aspectRatio: `${W} / ${H}` }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drawing.current = true;
              setStrokes((s) => [...s, [point(e)]]);
            }}
            onPointerMove={(e) => {
              if (!drawing.current) return;
              const p = point(e);
              setStrokes((s) => [...s.slice(0, -1), [...(s.at(-1) ?? []), p]]);
            }}
            onPointerUp={() => (drawing.current = false)}
            onPointerCancel={() => (drawing.current = false)}
          />
          <div className="flex items-center justify-between text-[13px] text-[#6b6a66]">
            <span>{initials ? "Draw your initials" : "Sign with your finger"}</span>
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => setStrokes([])}
            >
              Clear
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[13px] font-medium">
            {initials ? "Your initials" : "Your full name"}
            <input
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, initials ? 4 : 80))}
              className="rounded-[10px] border border-[#d8d5cf] bg-white px-3 py-2 text-[15px]"
            />
          </label>
          <div
            role="radiogroup"
            aria-label="Handwriting"
            className="grid gap-2 sm:grid-cols-3"
          >
            {HANDS.map((h) => (
              <button
                key={h}
                type="button"
                role="radio"
                aria-checked={hand === h}
                aria-label={h}
                onClick={() => setHand(h)}
                className={cn(
                  "truncate rounded-[10px] border bg-white px-3 py-2 text-[24px] text-[#1a1a2e]",
                  hand === h
                    ? "border-[#17181c] ring-1 ring-[#17181c]"
                    : "border-[#d8d5cf]",
                )}
                style={{ fontFamily: `"${h}", cursive` }}
              >
                {text.trim() || "Your name"}
              </button>
            ))}
          </div>
        </div>
      )}
      {!initials && (
        <p className="text-[13px] text-[#6b6a66]">
          This signature fills your other signature fields too.
        </p>
      )}
      <Button type="button" onClick={use} disabled={!ready} className="w-full">
        {initials ? "Use these initials" : "Use this signature"}
      </Button>
    </div>
  );
}
