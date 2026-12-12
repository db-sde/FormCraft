/**
 * A short confetti burst on a canvas (P1 spec 17): loaded only when an
 * ending with confetti shows. About 120 pieces fall for `ms`, then the
 * canvas is cleared. No loop, no sound, no dependencies.
 */
export function burst(
  canvas: HTMLCanvasElement,
  colors: string[],
  ms: number,
): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  const pieces = Array.from({ length: Math.min(160, Math.round(w / 6)) }, (_, i) => ({
    x: w / 2 + (Math.random() - 0.5) * w * 0.3,
    y: h * 0.3,
    vx: (Math.random() - 0.5) * w * 0.012,
    vy: -Math.random() * h * 0.018 - 3,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    s: 5 + Math.random() * 6,
    c: colors[i % colors.length],
    round: Math.random() < 0.35,
  }));
  const start = performance.now();
  let frame = 0;
  const draw = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, w, h);
    if (t > ms) return;
    // Fade out over the last third.
    ctx.globalAlpha = Math.min(1, (ms - t) / (ms / 3));
    for (const p of pieces) {
      p.vy += 0.25;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.fillStyle = p.c;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.s / 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      }
      ctx.restore();
    }
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    ctx.clearRect(0, 0, w, h);
  };
}
