"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarX2 } from "lucide-react";
import {
  closeFormNowAction,
  updateAvailabilityAction,
  updateSlugAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import {
  DEFAULT_CLOSED_MESSAGE,
  DEFAULT_FULL_MESSAGE,
  MAX_BUTTON_LABEL,
  MAX_CLOSED_TITLE,
  MAX_MESSAGE_LENGTH,
  MAX_RESPONSE_CAP,
} from "@/domains/forms/availability";
import {
  canonicalZone,
  zoneList,
  DEFAULT_NOT_OPEN_MESSAGE,
  DEFAULT_NOT_OPEN_TITLE,
  describeInZone,
  fillOpensAt,
  openFor,
  OPENS_AT_TOKEN,
  utcToZoned,
  zonedToUtc,
  zoneOffsetLabel,
} from "@/domains/forms/schedule";
import { SaveBar, useLeaveGuard } from "@/components/shared/save-bar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { LocalTime, useViewerZone } from "@/components/local-time";
import { formatDateTime, zonedStamp } from "@/lib/time/format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/lib/toast";
import { cn } from "cn";

export type OpenClosingValues = {
  formTitle: string;
  /** Opens for answers at this time (P1 spec 5). */
  opensAt: string | null;
  /** The zone the owner picked times in; the browser's when unset. */
  scheduleTz: string | null;
  notOpen: {
    title: string | null;
    message: string | null;
    button: { label: string; url: string } | null;
    showCountdown: boolean;
  };
  closesAt: string | null;
  /** Its close time has passed: closed now. */
  closedNow: boolean;
  closedTitle: string | null;
  closedMessage: string | null;
  closedButton: { label: string; url: string } | null;
  responseCap: number | null;
  fullMessage: string | null;
  /** Completed responses that count towards the limit. */
  accepted: number;
  passwordProtected: boolean;
  archived: boolean;
  slug: string;
};

const subscribe = () => () => {};

function isPast(date: Date): boolean {
  return date.getTime() <= Date.now();
}

/** An ISO time as a `datetime-local` value in a zone. */
function toLocalInput(iso: string, tz: string): string {
  const { date, time } = utcToZoned(iso, tz);
  return `${date}T${time}`;
}

/** A `datetime-local` value read in a zone, as an instant. */
function fromLocalInput(value: string, tz: string): Date | null {
  const [date, time] = value.split("T");
  return date && time ? zonedToUtc(date, time.slice(0, 5), tz) : null;
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/;
const URL_RE = /^https?:\/\/[^\s]+\.[^\s]+$/i;

const row =
  "bg-background flex cursor-pointer items-start justify-between gap-4 rounded-sm px-3 py-2.5";
const hint = "text-muted-foreground text-[12.5px] leading-normal";

/**
 * Open & closing and the form's link (other screens §5), with the
 * summary row on top and one save bar: nothing saves on its own, except
 * turning "Accept responses" off, which asks and closes the form at once.
 */
export function OpenClosingEditor({
  formId,
  appUrl,
  initial,
  part,
  canManage,
}: {
  formId: string;
  appUrl: string;
  initial: OpenClosingValues;
  part: "open" | "link";
  canManage: boolean;
}) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [closing, startClosing] = useTransition();
  const [confirmClose, setConfirmClose] = useState(false);
  const isClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const browserZone = isClient
    ? canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
    : "";
  const [zoneEdit, setZone] = useState<string | null>(null);
  const zone = zoneEdit ?? initial.scheduleTz ?? browserZone;

  const { locale } = useViewerZone();
  // The app's one date style (HF-38), in the schedule's zone, picked above.
  const inZone = (date: Date) => formatDateTime(date, { timeZone: zone, locale });
  // Saved times, in the zone they were saved in: the summary reads as the
  // times below it do (round-four retest). None saved: the viewer's own.
  const savedTime = (iso: string) =>
    initial.scheduleTz ? (
      <time
        dateTime={iso}
        title={zonedStamp(new Date(iso), { timeZone: initial.scheduleTz, locale })}
      >
        {formatDateTime(new Date(iso), { timeZone: initial.scheduleTz, locale })}
      </time>
    ) : (
      <LocalTime iso={iso} variant="day" />
    );

  const opensWasOn = initial.opensAt !== null && !isPast(new Date(initial.opensAt));
  const [opensOn, setOpensOn] = useState(opensWasOn);
  const [opensAtEdit, setOpensAt] = useState<string | null>(null);
  const opensAt =
    opensAtEdit ??
    (isClient && zone && initial.opensAt && opensWasOn
      ? toLocalInput(initial.opensAt, zone)
      : "");
  const [notOpenTitle, setNotOpenTitle] = useState(initial.notOpen.title ?? "");
  const [notOpenMessage, setNotOpenMessage] = useState(initial.notOpen.message ?? "");
  const [notOpenButtonOn, setNotOpenButtonOn] = useState(initial.notOpen.button !== null);
  const [notOpenLabel, setNotOpenLabel] = useState(initial.notOpen.button?.label ?? "");
  const [notOpenUrl, setNotOpenUrl] = useState(initial.notOpen.button?.url ?? "");
  const [countdownOn, setCountdownOn] = useState(initial.notOpen.showCountdown);

  const [closesOn, setClosesOn] = useState(
    initial.closesAt !== null && !initial.closedNow,
  );
  const [closesAtEdit, setClosesAt] = useState<string | null>(null);
  const closesAt =
    closesAtEdit ??
    (isClient && zone && initial.closesAt && !initial.closedNow
      ? toLocalInput(initial.closesAt, zone)
      : "");
  // "Accept responses" turned back on while closed: saved with the rest.
  const [reopen, setReopen] = useState(false);
  const [capOn, setCapOn] = useState(initial.responseCap !== null);
  const [cap, setCap] = useState(initial.responseCap ? String(initial.responseCap) : "");
  const [fullMessage, setFullMessage] = useState(initial.fullMessage ?? "");
  const [title, setTitle] = useState(initial.closedTitle ?? "");
  const [message, setMessage] = useState(initial.closedMessage ?? "");
  const [buttonOn, setButtonOn] = useState(initial.closedButton !== null);
  const [buttonLabel, setButtonLabel] = useState(initial.closedButton?.label ?? "");
  const [buttonUrl, setButtonUrl] = useState(initial.closedButton?.url ?? "");
  const [slug, setSlug] = useState(initial.slug);
  // The server's answer for this link ending (taken), shown by the field
  // until it's changed, not just in a toast (QA FC24-05).
  const [slugError, setSlugError] = useState<string | null>(null);

  const accepting = !(initial.closedNow && !reopen);
  const capNumber = capOn && /^\d+$/.test(cap) ? Number(cap) : null;
  const capInvalid =
    capOn && (capNumber === null || capNumber < 1 || capNumber > MAX_RESPONSE_CAP);
  const closesTime = closesOn && closesAt && zone ? fromLocalInput(closesAt, zone) : null;
  const closesInvalid = closesOn && !closesTime;
  const opensTime = opensOn && opensAt && zone ? fromLocalInput(opensAt, zone) : null;
  const dirtyOpens =
    opensOn !== opensWasOn || opensAtEdit !== null || (opensOn && zoneEdit !== null);
  const opensProblem = !opensOn
    ? null
    : !opensTime
      ? "Pick the date and time it opens."
      : dirtyOpens && isPast(opensTime)
        ? "Pick an opening time in the future."
        : closesTime && opensTime.getTime() >= closesTime.getTime()
          ? "It has to open before it closes."
          : null;
  const notOpenButtonInvalid =
    opensOn &&
    notOpenButtonOn &&
    (!notOpenLabel.trim() || !URL_RE.test(notOpenUrl.trim()));
  const buttonInvalid =
    buttonOn && (!buttonLabel.trim() || !URL_RE.test(buttonUrl.trim()));
  const slugClean = slug.trim().toLowerCase();
  const slugInvalid = !SLUG.test(slugClean);

  const changes: string[] = [];
  if (dirtyOpens) changes.push("Opens");
  const dirtyNotOpen =
    notOpenTitle !== (initial.notOpen.title ?? "") ||
    notOpenMessage !== (initial.notOpen.message ?? "") ||
    countdownOn !== initial.notOpen.showCountdown ||
    notOpenButtonOn !== (initial.notOpen.button !== null) ||
    (notOpenButtonOn &&
      (notOpenLabel !== (initial.notOpen.button?.label ?? "") ||
        notOpenUrl !== (initial.notOpen.button?.url ?? "")));
  if (dirtyNotOpen) changes.push("Before it opens");
  const dirtyCloses =
    reopen ||
    closesOn !== (initial.closesAt !== null && !initial.closedNow) ||
    closesAtEdit !== null ||
    (closesOn && zoneEdit !== null);
  if (reopen) changes.push("Accept responses");
  else if (dirtyCloses) changes.push("Close on a date");
  const dirtyCap =
    capOn !== (initial.responseCap !== null) ||
    (capOn && cap !== String(initial.responseCap ?? ""));
  if (dirtyCap) changes.push("Response limit");
  const dirtyMessage =
    title !== (initial.closedTitle ?? "") ||
    message !== (initial.closedMessage ?? "") ||
    buttonOn !== (initial.closedButton !== null) ||
    (buttonOn &&
      (buttonLabel !== (initial.closedButton?.label ?? "") ||
        buttonUrl !== (initial.closedButton?.url ?? "")));
  if (dirtyMessage) changes.push("Closed message");
  if (fullMessage !== (initial.fullMessage ?? "")) changes.push("Message when full");
  const dirtySlug = slugClean !== initial.slug;
  if (dirtySlug) changes.push("Link");
  const dirtyAvailability = changes.some((c) => c !== "Link");

  const leaveDialog = useLeaveGuard(changes.length > 0);

  const discard = () => {
    setZone(null);
    setOpensOn(opensWasOn);
    setOpensAt(null);
    setNotOpenTitle(initial.notOpen.title ?? "");
    setNotOpenMessage(initial.notOpen.message ?? "");
    setNotOpenButtonOn(initial.notOpen.button !== null);
    setNotOpenLabel(initial.notOpen.button?.label ?? "");
    setNotOpenUrl(initial.notOpen.button?.url ?? "");
    setCountdownOn(initial.notOpen.showCountdown);
    setReopen(false);
    setClosesOn(initial.closesAt !== null && !initial.closedNow);
    setClosesAt(null);
    setCapOn(initial.responseCap !== null);
    setCap(initial.responseCap ? String(initial.responseCap) : "");
    setFullMessage(initial.fullMessage ?? "");
    setTitle(initial.closedTitle ?? "");
    setMessage(initial.closedMessage ?? "");
    setButtonOn(initial.closedButton !== null);
    setButtonLabel(initial.closedButton?.label ?? "");
    setButtonUrl(initial.closedButton?.url ?? "");
    setSlug(initial.slug);
  };

  // What the save bar sends: also saved first by "Close now", so
  // nothing typed is lost (bug list HF-91).
  const availabilityInput = () => ({
    // Reopened: no close date unless one was set again.
    closesAt:
      closesOn && closesTime
        ? closesTime.toISOString()
        : initial.closedNow && !reopen
          ? initial.closesAt
          : null,
    closedMessage: message.trim() || null,
    responseCap: capOn ? capNumber : null,
    fullMessage: fullMessage.trim() || null,
    closedTitle: title.trim() || null,
    closedButton: buttonOn ? { label: buttonLabel.trim(), url: buttonUrl.trim() } : null,
    schedule: {
      opensAt: opensOn && opensTime ? opensTime.toISOString() : null,
      timeZone: zone || null,
      title: notOpenTitle.trim() || null,
      message: notOpenMessage.trim() || null,
      button: notOpenButtonOn
        ? { label: notOpenLabel.trim(), url: notOpenUrl.trim() }
        : null,
      showCountdown: countdownOn,
    },
  });

  const save = () =>
    startSaving(async () => {
      if (dirtyAvailability) {
        const result = await updateAvailabilityAction(formId, availabilityInput());
        if (!result.ok) {
          toast.error("Couldn't save that.", { description: result.message });
          return;
        }
      }
      if (dirtySlug) {
        const result = await updateSlugAction(formId, slugClean);
        if (!result.ok) {
          setSlugError(result.message);
          toast.error("Couldn't change the link.", { description: result.message });
          return;
        }
        toast.success("Saved.", {
          description: "The old link no longer works. Update anywhere you shared it.",
        });
      } else {
        toast.success("Saved.");
      }
      router.refresh();
    });

  const closeNow = () =>
    startClosing(async () => {
      setConfirmClose(false);
      if (dirtyAvailability) {
        const saved = await updateAvailabilityAction(formId, {
          ...availabilityInput(),
          // It closes now, so neither date still applies.
          closesAt: null,
          schedule: { ...availabilityInput().schedule, opensAt: null },
        });
        if (!saved.ok) {
          toast.error("Couldn't save your changes, so the form wasn't closed.", {
            description: saved.message,
          });
          return;
        }
      }
      const result = await closeFormNowAction(formId);
      if (result.ok) {
        // Closed now: no dates left to edit.
        setReopen(false);
        setOpensOn(false);
        setOpensAt(null);
        setClosesOn(false);
        setClosesAt(null);
        toast.success("Form closed.", {
          description: "People who open the link now see your closed message.",
        });
        router.refresh();
      } else toast.error(result.message);
    });

  // Reopening applies at once too, like closing (round-two retest:
  // "Close and reopen differ"). Anything else typed is saved with it.
  const reopenNow = () =>
    startClosing(async () => {
      const result = await updateAvailabilityAction(formId, {
        ...availabilityInput(),
        closesAt: null,
      });
      if (result.ok) {
        setReopen(false);
        setClosesOn(false);
        setClosesAt(null);
        toast.success("Form reopened.", {
          description: "People who open the link can respond again.",
        });
        router.refresh();
      } else toast.error("Couldn't reopen the form.", { description: result.message });
    });

  const disabled = !canManage || saving;
  const left = capNumber === null ? null : Math.max(0, capNumber - initial.accepted);
  const status = initial.archived
    ? "Archived"
    : opensWasOn && !dirtyOpens
      ? "Scheduled"
      : !accepting
        ? "Closed"
        : initial.responseCap !== null && initial.accepted >= initial.responseCap
          ? "Full"
          : "Open";

  return (
    <div className="flex flex-col gap-6">
      <dl className="border-ink bg-card grid grid-cols-2 overflow-hidden rounded-lg border sm:grid-cols-5">
        <SummaryCell label="Status">{status}</SummaryCell>
        <SummaryCell label="Opens" unsaved={dirtyOpens}>
          {initial.opensAt && opensWasOn ? savedTime(initial.opensAt) : "Now"}
        </SummaryCell>
        <SummaryCell label="Closes" unsaved={dirtyCloses}>
          {initial.closesAt && !initial.closedNow
            ? savedTime(initial.closesAt)
            : initial.closedNow
              ? "Closed now"
              : "Never"}
        </SummaryCell>
        <SummaryCell label="Response limit" unsaved={dirtyCap}>
          {initial.responseCap === null
            ? "None"
            : `${initial.responseCap.toLocaleString("en-US")} · ${Math.max(0, initial.responseCap - initial.accepted).toLocaleString("en-US")} left`}
        </SummaryCell>
        <SummaryCell label="Access">
          {initial.passwordProtected ? "Password" : "Anyone with the link"}
        </SummaryCell>
      </dl>

      {part === "open" && (
        <section className="flex flex-col gap-5" aria-labelledby="open-closing-title">
          <div>
            <h2 id="open-closing-title" className="font-heading text-2xl font-bold">
              Open &amp; closing
            </h2>
            <p className="text-muted-foreground mt-1.5 text-sm">
              {canManage
                ? "Open the form on a date, close it now, on a date, or after a number of responses. Changes apply to the live link and embeds without republishing."
                : "Only people who can publish this form can change these."}
            </p>
          </div>

          <label className={row}>
            <span className="flex flex-col gap-0.5">
              <b className="text-sm">Accept responses</b>
              <span className={hint}>
                {accepting
                  ? "Turn off to close the form right away."
                  : "Closed: people who open the link see the message below. Turn on to open it again."}
              </span>
            </span>
            <Switch
              checked={accepting}
              disabled={disabled || closing}
              aria-label="Accept responses"
              onCheckedChange={(on) => {
                if (on) {
                  setReopen(true);
                  setClosesOn(false);
                  reopenNow();
                } else if (reopen) {
                  setReopen(false);
                } else setConfirmClose(true);
              }}
            />
          </label>

          <div className="grid gap-1.5 sm:max-w-sm">
            <Label htmlFor="schedule-tz">Time zone</Label>
            <select
              id="schedule-tz"
              value={zone}
              disabled={disabled}
              onChange={(e) => setZone(e.target.value)}
              className="border-input bg-field h-11 rounded-sm border px-3 text-base sm:text-sm"
            >
              {zone &&
                zoneList(zone).map((tz) => (
                  <option key={tz} value={tz}>
                    {tz.replaceAll("_", " ")} ({zoneOffsetLabel(new Date(), tz)})
                  </option>
                ))}
            </select>
            <p className={hint}>Opening and closing times are in this time zone.</p>
          </div>

          <label className={row}>
            <span className="flex flex-col gap-0.5">
              <b className="text-sm">Open on a date</b>
              <span className={hint}>
                Publish now and take answers from a set time. Until then, visitors see the
                message below with a countdown.
              </span>
            </span>
            <Switch
              checked={opensOn}
              disabled={disabled || !accepting}
              onCheckedChange={setOpensOn}
              aria-label="Open on a date"
            />
          </label>
          {opensOn && (
            <div className="grid gap-1.5 pl-3 sm:max-w-xs">
              <Label htmlFor="opens-at">Opens at</Label>
              <Input
                id="opens-at"
                type="datetime-local"
                value={opensAt}
                disabled={disabled}
                aria-invalid={!!opensProblem || undefined}
                aria-describedby={opensProblem ? "opens-at-error" : undefined}
                onChange={(e) => setOpensAt(e.target.value)}
              />
              {opensProblem && (
                <p id="opens-at-error" role="alert" className="text-destructive text-xs">
                  {opensProblem}
                </p>
              )}
            </div>
          )}

          <label className={row}>
            <span className="flex flex-col gap-0.5">
              <b className="text-sm">Close on a date</b>
              <span className={hint}>
                {zone && zone !== browserZone
                  ? `In ${zone.replaceAll("_", " ")} time.`
                  : "In your time zone."}
              </span>
            </span>
            <Switch
              checked={closesOn}
              disabled={disabled || !accepting}
              onCheckedChange={setClosesOn}
              aria-label="Close on a date"
            />
          </label>
          {closesOn && (
            <div className="grid gap-1.5 pl-3 sm:max-w-xs">
              <Label htmlFor="closes-at">Closes at</Label>
              <Input
                id="closes-at"
                type="datetime-local"
                value={closesAt}
                disabled={disabled}
                aria-invalid={closesInvalid || undefined}
                onChange={(e) => setClosesAt(e.target.value)}
              />
              {closesTime && isPast(closesTime) && (
                <p className="text-muted-foreground text-xs">
                  This time has passed: the form closes when you save.
                </p>
              )}
            </div>
          )}
          {zone && (opensTime || closesTime) && !opensProblem && (
            <p className="text-sm" data-testid="schedule-sentence">
              {opensTime ? `Opens ${inZone(opensTime)}` : "Open now"}
              {closesTime ? ` and closes ${inZone(closesTime)}.` : "."}
              {opensTime && closesTime && (
                <b>
                  {" "}
                  Open for {openFor(opensTime.toISOString(), closesTime.toISOString())}.
                </b>
              )}
            </p>
          )}

          <label className={row}>
            <span className="flex flex-col gap-0.5">
              <b className="text-sm">Close after a number of responses</b>
              <span className={hint}>
                Counts completed responses only:{" "}
                {initial.accepted.toLocaleString("en-US")} so far
                {left !== null && !capInvalid && `, ${left.toLocaleString("en-US")} left`}
                .
              </span>
            </span>
            <Switch
              checked={capOn}
              disabled={disabled}
              onCheckedChange={setCapOn}
              aria-label="Close after a number of responses"
            />
          </label>
          {capOn && (
            <div className="grid gap-3 pl-3">
              <div className="grid gap-1.5 sm:max-w-xs">
                <Label htmlFor="response-cap">Maximum responses</Label>
                <Input
                  id="response-cap"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_RESPONSE_CAP}
                  value={cap}
                  disabled={disabled}
                  aria-invalid={capInvalid || undefined}
                  aria-describedby={capInvalid ? "response-cap-error" : undefined}
                  onChange={(e) => setCap(e.target.value)}
                />
                {capInvalid && (
                  <p
                    id="response-cap-error"
                    role="alert"
                    className="text-destructive text-xs"
                  >
                    Set a limit between 1 and {MAX_RESPONSE_CAP.toLocaleString("en-US")}.
                  </p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="full-message">Message when full</Label>
                <Textarea
                  id="full-message"
                  value={fullMessage}
                  maxLength={MAX_MESSAGE_LENGTH}
                  placeholder={DEFAULT_FULL_MESSAGE}
                  disabled={disabled}
                  onChange={(e) => setFullMessage(e.target.value)}
                />
              </div>
            </div>
          )}

          {opensOn && (
            <div className="border-border grid gap-5 border-t pt-5 lg:grid-cols-[minmax(0,1fr)_300px]">
              <fieldset className="flex min-w-0 flex-col gap-3">
                <legend className="mb-1">
                  <b className="text-sm">Before it opens, show</b>
                  <span className={`${hint} block`}>
                    Visits before opening aren&apos;t counted as views; they&apos;re shown
                    apart in Responses.
                  </span>
                </legend>
                <div className="grid gap-1.5">
                  <Label htmlFor="not-open-title">Title</Label>
                  <Input
                    id="not-open-title"
                    value={notOpenTitle}
                    maxLength={MAX_CLOSED_TITLE}
                    placeholder={DEFAULT_NOT_OPEN_TITLE}
                    disabled={disabled}
                    onChange={(e) => setNotOpenTitle(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="not-open-message">Message</Label>
                    <button
                      type="button"
                      disabled={disabled}
                      className="text-link text-xs font-semibold underline-offset-2 hover:underline"
                      onClick={() =>
                        setNotOpenMessage(
                          (m) =>
                            `${m}${m && !m.endsWith(" ") ? " " : ""}${OPENS_AT_TOKEN}`,
                        )
                      }
                    >
                      Insert the opening time
                    </button>
                  </div>
                  <Textarea
                    id="not-open-message"
                    value={notOpenMessage}
                    maxLength={MAX_MESSAGE_LENGTH}
                    placeholder={DEFAULT_NOT_OPEN_MESSAGE}
                    disabled={disabled}
                    aria-describedby="not-open-message-hint"
                    onChange={(e) => setNotOpenMessage(e.target.value)}
                  />
                  <p id="not-open-message-hint" className={hint}>
                    {OPENS_AT_TOKEN} shows the opening time in each visitor&apos;s own
                    time zone, with yours in brackets.
                  </p>
                </div>
                <label className={row}>
                  <b className="text-sm">Show a button to your website</b>
                  <Switch
                    checked={notOpenButtonOn}
                    disabled={disabled}
                    onCheckedChange={setNotOpenButtonOn}
                    aria-label="Show a button before it opens"
                  />
                </label>
                {notOpenButtonOn && (
                  <div className="grid gap-3 pl-3 sm:grid-cols-[160px_minmax(0,1fr)]">
                    <div className="grid gap-1.5">
                      <Label htmlFor="not-open-button-label">Button text</Label>
                      <Input
                        id="not-open-button-label"
                        value={notOpenLabel}
                        maxLength={MAX_BUTTON_LABEL}
                        placeholder="Back to our website"
                        disabled={disabled}
                        onChange={(e) => setNotOpenLabel(e.target.value)}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="not-open-button-url">Web address</Label>
                      <Input
                        id="not-open-button-url"
                        type="url"
                        value={notOpenUrl}
                        placeholder="https://yourcompany.com"
                        disabled={disabled}
                        onChange={(e) => setNotOpenUrl(e.target.value)}
                      />
                    </div>
                    {notOpenButtonInvalid && (
                      <p role="alert" className="text-destructive text-xs sm:col-span-2">
                        Add the button text and a web address starting with https://.
                      </p>
                    )}
                  </div>
                )}
                <label className={row}>
                  <span className="flex flex-col gap-0.5">
                    <b className="text-sm">Show a countdown</b>
                    <span className={hint}>
                      Days, hours and minutes, then minutes and seconds in the last hour.
                    </span>
                  </span>
                  <Switch
                    checked={countdownOn}
                    disabled={disabled}
                    onCheckedChange={setCountdownOn}
                    aria-label="Show a countdown"
                  />
                </label>
              </fieldset>
              <figure className="flex flex-col gap-1.5">
                <figcaption className="text-muted-foreground text-[12px] font-bold tracking-[0.06em] uppercase">
                  Preview
                </figcaption>
                <div
                  aria-label="Preview of the page before opening"
                  className="border-ink bg-background flex min-h-[220px] flex-col items-center justify-center gap-2.5 rounded-lg border p-5 text-center"
                >
                  <CalendarClock aria-hidden className="text-muted-foreground size-7" />
                  <b className="font-heading text-lg leading-tight">
                    {notOpenTitle.trim() || DEFAULT_NOT_OPEN_TITLE}
                  </b>
                  <p className="text-muted-foreground text-[13px] whitespace-pre-line">
                    {fillOpensAt(
                      notOpenMessage.trim() || DEFAULT_NOT_OPEN_MESSAGE,
                      opensTime && zone
                        ? describeInZone(opensTime.toISOString(), zone, {
                            weekday: "short",
                            year: false,
                          })
                        : "the opening time",
                    )}
                  </p>
                  {notOpenButtonOn && notOpenLabel.trim() && (
                    <span className="bg-primary text-primary-foreground mt-1 rounded-md px-3.5 py-1.5 text-[13px] font-semibold">
                      {notOpenLabel.trim()}
                    </span>
                  )}
                </div>
              </figure>
            </div>
          )}

          <div className="border-border grid gap-5 border-t pt-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <fieldset className="flex min-w-0 flex-col gap-3">
              <legend className="mb-1">
                <b className="text-sm">Message when the form is closed</b>
                <span className={`${hint} block`}>
                  What people see if they open the link after it closes.
                </span>
              </legend>
              <div className="grid gap-1.5">
                <Label htmlFor="closed-title">Title</Label>
                <Input
                  id="closed-title"
                  value={title}
                  maxLength={MAX_CLOSED_TITLE}
                  placeholder={initial.formTitle}
                  disabled={disabled}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="closed-message">Message</Label>
                <Textarea
                  id="closed-message"
                  value={message}
                  maxLength={MAX_MESSAGE_LENGTH}
                  placeholder={DEFAULT_CLOSED_MESSAGE}
                  disabled={disabled}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>
              <label className={row}>
                <b className="text-sm">Show a button to your website</b>
                <Switch
                  checked={buttonOn}
                  disabled={disabled}
                  onCheckedChange={setButtonOn}
                  aria-label="Show a button to your website"
                />
              </label>
              {buttonOn && (
                <div className="grid gap-3 pl-3 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <div className="grid gap-1.5">
                    <Label htmlFor="closed-button-label">Button text</Label>
                    <Input
                      id="closed-button-label"
                      value={buttonLabel}
                      maxLength={MAX_BUTTON_LABEL}
                      placeholder="Visit our site"
                      disabled={disabled}
                      onChange={(e) => setButtonLabel(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="closed-button-url">Web address</Label>
                    <Input
                      id="closed-button-url"
                      type="url"
                      value={buttonUrl}
                      placeholder="https://yourcompany.com"
                      disabled={disabled}
                      aria-invalid={
                        (buttonOn && !!buttonUrl && !URL_RE.test(buttonUrl.trim())) ||
                        undefined
                      }
                      onChange={(e) => setButtonUrl(e.target.value)}
                    />
                  </div>
                  {buttonInvalid && (
                    <p role="alert" className="text-destructive text-xs sm:col-span-2">
                      Add the button text and a web address starting with https://.
                    </p>
                  )}
                </div>
              )}
            </fieldset>
            <figure className="flex flex-col gap-1.5">
              <figcaption className="text-muted-foreground text-[12px] font-bold tracking-[0.06em] uppercase">
                Preview
              </figcaption>
              <div
                aria-label="Preview of the closed form"
                className="border-ink bg-background flex min-h-[220px] flex-col items-center justify-center gap-2.5 rounded-lg border p-5 text-center"
              >
                <CalendarX2 aria-hidden className="text-muted-foreground size-7" />
                <b className="font-heading text-lg leading-tight">
                  {title.trim() || initial.formTitle}
                </b>
                <p className="text-muted-foreground text-[13px] whitespace-pre-line">
                  {message.trim() || DEFAULT_CLOSED_MESSAGE}
                </p>
                {buttonOn && buttonLabel.trim() && (
                  <span className="bg-primary text-primary-foreground mt-1 rounded-md px-3.5 py-1.5 text-[13px] font-semibold">
                    {buttonLabel.trim()}
                  </span>
                )}
              </div>
            </figure>
          </div>
        </section>
      )}

      {part === "link" && (
        <section className="flex flex-col gap-3" aria-labelledby="link-title">
          <div>
            <h2 id="link-title" className="font-heading text-2xl font-bold">
              Link &amp; URL
            </h2>
            <p className="text-muted-foreground mt-1.5 text-sm">
              The address people use to open this form.
            </p>
          </div>
          <Label htmlFor="slug">Custom link ending</Label>
          <div className="border-input bg-field focus-within:shadow-focus flex h-[42px] min-w-0 items-center overflow-hidden rounded-sm border">
            <span className="text-muted-foreground bg-background border-input hidden h-full shrink-0 items-center border-r px-3 font-mono text-[13px] sm:flex">
              {(appUrl || "").replace(/^https?:\/\//, "")}/f/
            </span>
            <input
              id="slug"
              value={slug}
              disabled={!canManage}
              onChange={(e) => {
                setSlug(e.target.value);
                setSlugError(null);
              }}
              aria-invalid={slug.trim() === "" || slugInvalid || !!slugError || undefined}
              aria-describedby="slug-help"
              spellCheck={false}
              className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-[13.5px] outline-none"
            />
          </div>
          {slug.trim() === "" ? (
            <p role="alert" className="text-destructive text-xs">
              Enter a link.
            </p>
          ) : slugInvalid ? (
            <p role="alert" className="text-destructive text-xs">
              Use 3–60 lowercase letters, numbers and hyphens, starting and ending with a
              letter or number.
            </p>
          ) : slugError ? (
            <p role="alert" className="text-destructive text-xs">
              {slugError}
            </p>
          ) : (
            slug.trim() !== slugClean && (
              <p className="text-muted-foreground text-xs">
                Saved in lowercase: <span className="font-mono">{slugClean}</span>
              </p>
            )
          )}
          <p id="slug-help" className="text-muted-foreground text-xs">
            Changing it breaks the old link, including existing embeds.
          </p>
        </section>
      )}

      <SaveBar
        changes={changes}
        saving={saving}
        canSave={
          canManage &&
          !capInvalid &&
          !closesInvalid &&
          !opensProblem &&
          !notOpenButtonInvalid &&
          !buttonInvalid &&
          (!dirtySlug || !slugInvalid)
        }
        onSave={save}
        onDiscard={discard}
      />

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close this form now?</AlertDialogTitle>
            <AlertDialogDescription>
              It stops taking responses straight away, on the link and in embeds. People
              who open it see your closed message. You can open it again any time.
              {changes.some((c) => c !== "Link") &&
                " Your unsaved changes here are saved first."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it open</AlertDialogCancel>
            <AlertDialogAction onClick={closeNow}>Close now</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {leaveDialog}
    </div>
  );
}

function SummaryCell({
  label,
  unsaved = false,
  children,
}: {
  label: string;
  unsaved?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="border-border flex flex-col gap-0.5 border-r border-b px-4 py-3 last:border-r-0 sm:border-b-0">
      <dt className="text-muted-foreground flex items-center gap-1.5 text-[12px] font-semibold">
        {label}
        {unsaved && (
          <span className="flex items-center gap-1">
            <span aria-hidden className="bg-primary size-1.5 rounded-full" />
            <span className="sr-only">(unsaved change)</span>
          </span>
        )}
      </dt>
      <dd className={cn("text-[14.5px] font-semibold")}>{children}</dd>
    </div>
  );
}
