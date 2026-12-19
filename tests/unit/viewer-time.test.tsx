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

  it("name the zone on each time of day in the staff portal (labelZone)", () => {
    const html = renderToString(
      <ViewerProvider value={kolkata} labelZone>
        <LocalTime iso={iso} />|<LocalTime iso={iso} variant="date" />
      </ViewerProvider>,
    );
    expect(html).toContain("2 Dec 2026, 12:37 PM GMT+5:30");
    // A date alone has no time of day to label.
    expect(html).toMatch(/>2 Dec 2026<\/time>/);
    // An Indian-English browser gets "IST".
    expect(
      renderToString(
        <ViewerProvider value={{ timeZone: "Asia/Kolkata", locale: "en-IN" }} labelZone>
          <LocalTime iso={iso} />
        </ViewerProvider>,
      ),
    ).toMatch(/12:37\s?pm IST/i);
    // Elsewhere (the customer app) the text stays unlabelled; the zone
    // is in the hover text (bug list HF-38).
    expect(
      renderToString(
        <ViewerProvider value={kolkata}>
          <LocalTime iso={iso} />
        </ViewerProvider>,
      ),
    ).toMatch(/>2 Dec 2026, 12:37 PM<\/time>/);
  });

  it("fall back to labelled UTC when it hasn't", () => {
    const html = renderToString(<LocalTime iso={iso} />);
    expect(html).toContain("2 Dec 2026, 07:07 UTC");
    expect(html).toContain("UTC");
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
