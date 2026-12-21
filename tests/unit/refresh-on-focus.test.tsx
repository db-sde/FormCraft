// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { FOCUS_REFRESH_DELAY_MS, RefreshOnFocus } from "@/components/refresh-on-focus";

/** Round-two retest N-6: the first click on a Responses tab did nothing,
 * because focusing the window refreshed the page over the link's own
 * navigation. */
describe("refreshing when the window comes back into focus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("refreshes a moment after the focus", () => {
    render(<RefreshOnFocus />);
    window.dispatchEvent(new Event("focus"));
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FOCUS_REFRESH_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("leaves it to a link when the focusing click opens one", () => {
    const { container } = render(
      <>
        <RefreshOnFocus />
        {/* What a next/link renders: a plain <a href>. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/forms/f1/responses?tab=steps">Question by question</a>
      </>,
    );
    window.dispatchEvent(new Event("focus"));
    container
      .querySelector("a")!
      .addEventListener("click", (e) => e.preventDefault(), { once: true });
    container.querySelector("a")!.click();
    vi.advanceTimersByTime(FOCUS_REFRESH_DELAY_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("still refreshes when the click lands somewhere else", () => {
    const { container } = render(
      <>
        <RefreshOnFocus />
        <p>Text</p>
      </>,
    );
    window.dispatchEvent(new Event("focus"));
    container.querySelector("p")!.click();
    vi.advanceTimersByTime(FOCUS_REFRESH_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
