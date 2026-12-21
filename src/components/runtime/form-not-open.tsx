"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import type { ThemeV1 } from "@/domains/forms/schema/v1";
import {
  canonicalZone,
  countdown,
  DEFAULT_NOT_OPEN_MESSAGE,
  DEFAULT_NOT_OPEN_TITLE,
  fillOpensAt,
  opensAtForVisitor,
} from "@/domains/forms/schedule";
import { Stage, stageDescClass, stageTitleClass } from "./stage";
import { MadeWithBadge, MakeOneCard, type MadeWith } from "./made-with";

const subscribe = () => () => {};

/**
 * What visitors see before a form opens (P1 spec 5, screens sched-02
 * and sched-m1): the creator's title and message, the opening time in
 * the visitor's own zone (the owner's in brackets), a countdown, and an
 * optional button. At the opening time it asks the server whether the
 * form is open (the device's clock can be wrong: the countdown runs
 * from the server's clock) and turns into the form without a reload.
 * The page holds no question text until then.
 */
export function FormNotOpenScreen({
  formId,
  theme,
  title,
  message,
  button,
  showCountdown,
  opensAt,
  ownerTz,
  serverNow,
  embedded = false,
  madeWith = null,
  countVisit = true,
}: {
  /** Off for the builder's preview: it isn't a visit (round-two retest). */
  countVisit?: boolean;
  /** Haikuform's badge and, on Free, the card (growth flywheel v1). */
  madeWith?: MadeWith | null;
  formId: string;
  theme: ThemeV1;
  title: string | null;
  message: string | null;
  button: { label: string; url: string } | null;
  showCountdown: boolean;
  opensAt: string;
  ownerTz: string;
  /** The server's clock when the page was made (ms). */
  serverNow: number;
  embedded?: boolean;
}) {
  const router = useRouter();
  const isClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  // How far the device's clock is from the server's: worked out once,
  // and again from each status answer.
  const [offset, setOffset] = useState(() => serverNow - Date.now());
  const [now, setNow] = useState(serverNow);
  const [target, setTarget] = useState(() => Date.parse(opensAt));

  useEffect(() => {
    // A view before opening: the server files it apart from views.
    if (!countVisit) return;
    const body = JSON.stringify({ formId, embedded });
    if (!navigator.sendBeacon?.("/api/responses/view", body)) {
      void fetch("/api/responses/view", {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
        keepalive: true,
      }).catch(() => {});
    }
  }, [formId, embedded, countVisit]);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(tick);
  }, [offset]);

  const left = target - now;
  const due = left <= 0;
  // At zero: ask the server (after a random 0–3 s), load the form when
  // it says open, otherwise ask again in 5 s.
  useEffect(() => {
    if (!due) return;
    let cancelled = false;
    let timer = 0;
    const ask = async () => {
      try {
        const res = await fetch(`/api/responses/status?formId=${formId}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const body = (await res.json()) as {
            status: string;
            opensAt?: string;
            serverNow: string;
          };
          if (cancelled) return;
          if (body.status !== "scheduled") {
            router.refresh();
            return;
          }
          // Still scheduled: clocks a little apart, or a moved opening.
          const skew = Date.parse(body.serverNow) - Date.now();
          setOffset(skew);
          if (body.opensAt) {
            const next = Date.parse(body.opensAt);
            if (next - (Date.now() + skew) > 5000) {
              setTarget(next);
              return;
            }
          }
        }
      } catch {
        // Offline for a moment: try again below.
      }
      if (!cancelled) timer = window.setTimeout(ask, 5000);
    };
    // Spread a waiting crowd over three seconds.
    timer = window.setTimeout(ask, Math.random() * 3000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [due, formId, router]);

  const visitorTz = isClient
    ? canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
    : null;
  // Indian English for forms set in India time, otherwise the visitor's.
  const locale =
    canonicalZone(ownerTz) === "Asia/Kolkata"
      ? "en-IN"
      : isClient
        ? navigator.language
        : "en-IN";
  const when = opensAtForVisitor(opensAt, ownerTz, visitorTz, locale);
  const text = fillOpensAt(message?.trim() || DEFAULT_NOT_OPEN_MESSAGE, when);
  const parts = countdown(left);

  return (
    <Stage
      theme={theme}
      className={embedded ? "min-h-[480px]" : "min-h-dvh"}
      data-testid="form-not-open"
      badge={madeWith ? <MadeWithBadge madeWith={madeWith} /> : undefined}
    >
      <CalendarClock aria-hidden className="size-9 text-(--st-primary-ink)" />
      <h1 className={stageTitleClass}>{title?.trim() || DEFAULT_NOT_OPEN_TITLE}</h1>
      <p className={`${stageDescClass} whitespace-pre-line`}>{text}</p>
      {showCountdown && (
        <div
          role="timer"
          aria-label="Time until the form opens"
          aria-live="off"
          className="mt-2 flex items-start justify-center gap-2.5"
        >
          {(parts.unit === "long"
            ? [
                [parts.days, "days"],
                [parts.hours, "hours"],
                [parts.minutes, "min"],
              ]
            : [
                [parts.minutes, "min"],
                [parts.seconds, "sec"],
              ]
          ).map(([value, label]) => (
            <span
              key={label}
              className="flex min-w-[68px] flex-col items-center rounded-[10px] border border-(--st-line) bg-(--st-field) px-3 py-2"
            >
              <span className="text-[28px] leading-tight font-bold tabular-nums">
                {String(value).padStart(2, "0")}
              </span>
              <span className="text-[12px] text-(--st-muted)">{label}</span>
            </span>
          ))}
        </div>
      )}
      {button && /^https?:\/\//.test(button.url) && (
        <a
          href={button.url}
          target={embedded ? "_top" : undefined}
          rel="noopener noreferrer"
          className="mt-3 inline-flex h-11 items-center rounded-[8px] bg-(--st-primary) px-5 font-semibold text-(--st-on-primary)"
        >
          {button.label}
        </a>
      )}
      <p className="mt-2 text-[12.5px] text-(--st-muted)">
        This page turns into the form by itself at opening time.
      </p>
      {madeWith?.card && <MakeOneCard madeWith={madeWith} place="closed" />}
    </Stage>
  );
}
