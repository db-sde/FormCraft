import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepTracker } from "@/components/runtime/step-tracker";

type Sent = {
  sessionId: string;
  device: string;
  events: { k: string; q?: string; at: number; ms?: number }[];
};

let sent: Sent[] = [];
let visibility: DocumentVisibilityState = "visible";

function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
}

const events = () => sent.flatMap((b) => b.events);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));
  sent = [];
  visibility = "visible";
  sessionStorage.clear();
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body) as Sent);
      return new Response(null, { status: 204 });
    }),
  );
  Object.defineProperty(navigator, "sendBeacon", {
    configurable: true,
    value: (_url: string, body: string) => {
      sent.push(JSON.parse(body) as Sent);
      return true;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function tracker() {
  return new StepTracker({
    formId: "11111111-1111-4111-8111-111111111111",
    versionId: "22222222-2222-4222-8222-222222222222",
    classic: false,
    answerable: new Set(["q1", "q2"]),
  });
}

describe("the step tracker", () => {
  it("counts only the time the tab was visible", () => {
    const t = tracker();
    t.view("q1");
    vi.advanceTimersByTime(3000);
    setVisibility("hidden");
    vi.advanceTimersByTime(20 * 60 * 1000);
    setVisibility("visible");
    vi.advanceTimersByTime(2000);
    t.answer("q1");
    const time = events()
      .filter((e) => e.q === "q1" && e.ms !== undefined)
      .reduce((n, e) => n + e.ms!, 0);
    expect(time).toBe(5000);
    t.dispose();
  });

  it("marks a question seen after a second on screen, not before", () => {
    const t = tracker();
    t.view("q1");
    vi.advanceTimersByTime(500);
    t.view("q2");
    vi.advanceTimersByTime(1500);
    t.dispose();
    const seen = events().filter((e) => e.k === "view" && e.ms === undefined);
    expect(seen.map((e) => e.q)).toEqual(["q2"]);
  });

  it("opens a session, skips, ends, and starts a new one after the ending", () => {
    const t = tracker();
    t.view("q1");
    vi.advanceTimersByTime(1200);
    t.skip("q1");
    t.end();
    const first = sent[0]!.sessionId;
    expect(events().map((e) => e.k)).toEqual(["open", "view", "skip", "end"]);
    // Kiosk: the next person is a new session.
    t.view("q1");
    vi.advanceTimersByTime(5000);
    t.dispose();
    expect(sent[sent.length - 1]!.sessionId).not.toBe(first);
  });

  it("ignores screens that aren't questions and never sends answers", () => {
    const t = tracker();
    t.view("welcome");
    vi.advanceTimersByTime(3000);
    t.answer("welcome");
    t.dispose();
    expect(events().every((e) => e.q === undefined)).toBe(true);
    expect(JSON.stringify(sent)).not.toMatch(/value|answer"/);
  });
});
