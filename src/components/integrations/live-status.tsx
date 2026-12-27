"use client";

import { useEffect } from "react";
import { liveValue, useLiveValue } from "@/lib/live-value";
import { StatusDot, StatusText, type ShownStatus } from "./section-status";

/**
 * Sections whose panel keeps what was just saved itself: the menu beside
 * it follows the save, not the server's next redraw, which can come late
 * on production (round-four retest, R4-2). Webhooks count their own list
 * (webhook-nav-status.tsx). The sections not here draw their panel and
 * the menu from the same redraw, so the two always agree.
 */
export type LiveSection =
  | "email"
  | "sheets"
  | "confirmation"
  | "payments"
  | "hubspot"
  | "pdf"
  | "approvals"
  | "signatures"
  | "analytics";

/** The open panel's section, on or off as it was last saved. Only one
 * panel is open at a time. */
const liveSection = liveValue<{ section: LiveSection; status: ShownStatus }>();

const OFF: ShownStatus = { text: null, tone: "off", active: false };
const ON: ShownStatus = { text: "On", tone: "ok", active: true };

/** For a panel: call the result once a save has gone through. */
export function useLiveStatus(section: LiveSection) {
  useEffect(() => () => liveSection.set(null), []);
  return (on: boolean, shown: ShownStatus = ON) =>
    liveSection.set({ section, status: on ? shown : OFF });
}

/** A section's dot or its "On" in the integrations menu. */
export function SectionNavStatus({
  section,
  part,
  server,
  current,
}: {
  section: string;
  part: "dot" | "text";
  server: ShownStatus;
  current: boolean;
}) {
  const live = useLiveValue(liveSection);
  // Once the server says it's on too, its words are used: it also knows
  // when something that's on is failing.
  const status =
    live?.section === section && live.status.active !== server.active
      ? live.status
      : server;
  return part === "dot" ? (
    <StatusDot status={status} />
  ) : (
    <StatusText status={status} current={current} />
  );
}
