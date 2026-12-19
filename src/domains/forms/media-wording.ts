/**
 * A recording question whose own words disagree with its settings (bug
 * list HF-63): "Pitch it in 30 seconds" when recordings stop at 1:00, or
 * "audio or video" when only audio is recorded. The builder says so; the
 * respondent's timer and auto-stop always follow `maxSeconds`.
 */
export function mediaWordingProblems(question: {
  label: string;
  description?: string;
  settings: { kind: "audio" | "video"; maxSeconds: number };
}): string[] {
  const text = `${question.label} ${question.description ?? ""}`.toLowerCase();
  const problems: string[] = [];
  const said = new Set<number>();
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(seconds?|secs?|minutes?|mins?)\b/g)) {
    const n = Number(m[1]);
    said.add(Math.round(/^m/.test(m[2]!) ? n * 60 : n));
  }
  for (const m of text.matchAll(/\b(\d{1,2}):([0-5]\d)\b/g)) {
    said.add(Number(m[1]) * 60 + Number(m[2]));
  }
  const max = question.settings.maxSeconds;
  const wrong = [...said].filter((n) => n !== max);
  if (wrong.length > 0) {
    problems.push(
      `The question says ${clock(wrong[0]!)}, but recordings stop at ${clock(max)}. Change one so they match.`,
    );
  }
  if (question.settings.kind === "audio" && /\bvideos?\b/.test(text)) {
    problems.push(
      "The question mentions video, but only audio is recorded. Switch Record to Video, or change the text.",
    );
  }
  return problems;
}

function clock(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}:${String(s).padStart(2, "0")}` : `${m} minute${m === 1 ? "" : "s"}`;
}
