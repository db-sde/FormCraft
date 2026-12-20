import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { fireEvent, render, screen } from "@testing-library/react";
import { LocalTime, TimeZoneNote, ViewerProvider } from "@/components/local-time";
import { CopyText } from "@/app/admin/(portal)/privacy/[id]/copy-text";
import { parseViewer, viewerCookieValue } from "@/lib/time/viewer";

const kolkata = { timeZone: "Asia/Kolkata", locale: "en-US" };
const iso = "2026-12-02T07:07:00Z"; // 12:37 PM in Kolkata

describe("viewer cookie (QA RT2-02)", () => {
  it("reads a real zone and locale, and nothing else", () => {
    expect(parseViewer(viewerCookieValue(kolkata))).toEqual(kolkata);
    expect(parseViewer("Asia%2FCalcutta%7Cen-in")).toEqual({
      timeZone: "Asia/Calcutta",
      locale: "en-IN",
    });
    for (const bad of [
      undefined,
      "",
      "Asia%2FKolkata",
      "Mars%2FOlympus%7Cen-US",
      "Asia%2FKolkata%7Cnot a locale!",
      "%E0%A4%A",
      "x".repeat(200),
    ])
      expect(parseViewer(bad)).toBeNull();
  });
});

describe("server-rendered times", () => {
  it("are in the viewer's zone from the first paint when the browser told us", () => {
    const html = renderToString(
      <ViewerProvider value={kolkata}>
        <LocalTime iso={iso} />
        <TimeZoneNote />
      </ViewerProvider>,
    );
    expect(html).toContain("2 Dec 2026, 12:37");
    // The zone in the hover text (bug list HF-38).
    expect(html).toContain(`title="2 Dec 2026, 12:37 PM GMT+5:30"`);
    expect(html).not.toContain("UTC");
    expect(html).toContain("Times in GMT+5:30");
  });

  it("never write the zone in the text, staff portal included (retest HF-38)", () => {
    const html = renderToString(
      <ViewerProvider value={kolkata}>
        <LocalTime iso={iso} />|<LocalTime iso={iso} variant="date" />
      </ViewerProvider>,
    );
    expect(html).toMatch(/>2 Dec 2026, 12:37 PM<\/time>/);
    expect(html).toMatch(/>2 Dec 2026<\/time>/);
    expect(html).not.toMatch(/GMT\+5:30<\/time>/);
  });

  it('use one clock for "Today" and a full date (retest HF-38)', () => {
    const now = new Date().toISOString();
    const html = renderToString(
      <ViewerProvider value={kolkata}>
        <LocalTime iso={now} />|<LocalTime iso={now} variant="day" />
      </ViewerProvider>,
    );
    const [full, today] = [...html.matchAll(/>([^<]+)<\/time>/g)].map((m) => m[1]!);
    expect(today).toMatch(/^Today, /);
    // The same time of day in both: "8:41 AM" and "8:41 AM", never "08:41".
    expect(full!.split(", ").at(-1)).toBe(today!.split(", ").at(-1));
  });

  it("fall back to UTC when it hasn't, the zone named on hover only", () => {
    const html = renderToString(<LocalTime iso={iso} />);
    expect(html).toMatch(/>2 Dec 2026, 07:07<\/time>/);
    expect(html).toContain(`title="2 Dec 2026, 07:07 UTC"`);
  });
});

describe("correction note (QA RT2-01, AR1-11)", () => {
  const text = "Received {when}. What they want changed: {fill}";
  const fill = { label: "What they want changed", placeholder: "…" };

  it("renders on the server with the zone named (it used to throw)", () => {
    const html = renderToString(
      <ViewerProvider value={kolkata}>
        <CopyText label="Copy" text={text} when={iso} fill={fill} />
      </ViewerProvider>,
    );
    expect(html).toContain("Received 2 Dec 2026, 12:37");
    expect(html).toContain("GMT+5:30");
    expect(html).toContain("[fill in]");
  });

  it("fills the note from the box", () => {
    render(<CopyText label="Copy" text={text} when={iso} fill={fill} />);
    fireEvent.change(screen.getByLabelText("What they want changed"), {
      target: { value: "Name should be Priya Shah" },
    });
    expect(
      screen.getByText(/What they want changed: Name should be Priya Shah/),
    ).toBeTruthy();
  });
});
