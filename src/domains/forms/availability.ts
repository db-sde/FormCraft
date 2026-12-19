import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * Whether a published form is still taking responses (master spec F-46
 * close date, F-47 response cap). The database has the final say at
 * completion (complete_response_atomic refuses a closed or full form in
 * the same transaction as the write); this is the same rule, checked
 * earlier, so people see the closed message when they open the link or
 * start answering instead of only when they submit.
 */

export type AvailabilitySettings = {
  /** The workspace was suspended by Haikuform (Super Admin): its forms
   * take no responses. The database refuses them too. */
  workspaceSuspended?: boolean;
  /** Paused by Haikuform staff (admin_pause_form): no responses until
   * resumed. The database refuses them too. */
  pausedByStaff?: boolean;
  /** Archived by its workspace: closed until it's restored. */
  archived?: boolean;
  /** Opens for answers at this time (P1 spec 5); before it, the
   * not-open screen. The database refuses responses too. */
  opensAt?: string | null;
  /** The zone the owner picked the time in (display only). */
  scheduleTz?: string | null;
  notOpen?: NotOpenScreen;
  closesAt: string | null;
  closedMessage: string | null;
  responseCap: number | null;
  fullMessage: string | null;
  /** The closed screen's title and website button (other screens §5). */
  closedTitle?: string | null;
  closedButton?: ClosedButton | null;
};

export type ClosedButton = { label: string; url: string };

/** What visitors see before the form opens. Empty title and message
 * mean the defaults (schedule.ts). */
export type NotOpenScreen = {
  title: string | null;
  message: string | null;
  button: ClosedButton | null;
  showCountdown: boolean;
};

export type Availability =
  | { open: true }
  | {
      open: false;
      reason: "scheduled";
      opensAt: string;
      scheduleTz: string;
      screen: NotOpenScreen;
    }
  | {
      open: false;
      reason: "closed" | "full";
      message: string;
      /** Off for another reason than its close date or limit (archived,
       * paused, suspended): nothing about it is shown, results included. */
      unavailable?: boolean;
      /** Who took it down: its owner (archived) or Haikuform staff
       * (paused, suspended). Staff take-downs get no Haikuform card. */
      takenDownBy?: "owner" | "staff";
      /** The creator's own title for the closed screen, when set. */
      title?: string | null;
      button?: ClosedButton | null;
    };

export const MAX_CLOSED_TITLE = 120;
export const MAX_BUTTON_LABEL = 40;

export const DEFAULT_CLOSED_MESSAGE = "This form is no longer accepting responses.";
export const UNAVAILABLE_MESSAGE = "This form isn't available right now.";
export const DEFAULT_FULL_MESSAGE =
  "This form has reached its limit and isn't accepting more responses.";
export const MAX_MESSAGE_LENGTH = 500;
export const MAX_RESPONSE_CAP = 1_000_000;

/** Taken down (suspended, paused, archived) first, then closed, then
 * not open yet, then full: past the deadline, the deadline is the
 * reason. Everything that decides it is read together, after a save,
 * so no one setting can leave a form open that another closed. */
export function availabilityOf(
  settings: AvailabilitySettings,
  accepted: number,
  now: Date = new Date(),
): Availability {
  if (settings.workspaceSuspended || settings.pausedByStaff || settings.archived) {
    return {
      open: false,
      reason: "closed",
      message: UNAVAILABLE_MESSAGE,
      unavailable: true,
      takenDownBy:
        settings.workspaceSuspended || settings.pausedByStaff ? "staff" : "owner",
    };
  }
  // Closed beats a later opening date: "Close now" on a scheduled form
  // closes it (bug list HF-91), never leaves it counting down to open.
  if (settings.closesAt && now.getTime() >= new Date(settings.closesAt).getTime()) {
    return {
      open: false,
      reason: "closed",
      message: settings.closedMessage?.trim() || DEFAULT_CLOSED_MESSAGE,
      title: settings.closedTitle?.trim() || null,
      button: settings.closedButton ?? null,
    };
  }
  if (settings.opensAt && now.getTime() < new Date(settings.opensAt).getTime()) {
    return {
      open: false,
      reason: "scheduled",
      opensAt: settings.opensAt,
      scheduleTz: settings.scheduleTz || "UTC",
      screen: settings.notOpen ?? {
        title: null,
        message: null,
        button: null,
        showCountdown: true,
      },
    };
  }
  if (settings.responseCap !== null && accepted >= settings.responseCap) {
    return {
      open: false,
      reason: "full",
      message: settings.fullMessage?.trim() || DEFAULT_FULL_MESSAGE,
    };
  }
  return { open: true };
}

/** One rule for "is this form taking responses now", for the server
 * and the form page alike (bug list HF-91). */
export function isFormOpen(
  settings: AvailabilitySettings,
  accepted: number,
  now: Date = new Date(),
): boolean {
  return availabilityOf(settings, accepted, now).open;
}

/** The message for a completion the database refused. */
export function refusalMessage(
  reason: "closed" | "full",
  settings: Pick<AvailabilitySettings, "closedMessage" | "fullMessage">,
): string {
  return reason === "closed"
    ? settings.closedMessage?.trim() || DEFAULT_CLOSED_MESSAGE
    : settings.fullMessage?.trim() || DEFAULT_FULL_MESSAGE;
}

/** Completed responses that use up a place: suspected spam doesn't
 * (the same count complete_response_atomic makes). */
export async function countAcceptedResponses(
  admin: Client,
  formId: string,
): Promise<number> {
  const { count, error } = await admin
    .from("responses")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .eq("status", "completed")
    .eq("spam_suspected", false)
    // Previews and test responses (P3 spec 55) never use up a cap.
    .eq("is_preview", false);
  if (error) throw error;
  return count ?? 0;
}

export async function getAvailabilitySettings(
  admin: Client,
  formId: string,
): Promise<AvailabilitySettings | null> {
  const { data, error } = await admin
    .from("forms")
    .select(
      "opens_at, schedule_tz, not_open_title, not_open_message, not_open_button_label, not_open_button_url, not_open_countdown, closes_at, closed_message, closed_title, closed_button_label, closed_button_url, response_cap, full_message, archived_at, staff_paused_at, workspaces(status, archived_at)",
    )
    .eq("id", formId)
    .maybeSingle();
  if (error) throw error;
  return data
    ? {
        workspaceSuspended:
          (data.workspaces as { status: string } | null)?.status === "suspended",
        pausedByStaff: data.staff_paused_at !== null,
        // An archived client workspace (P1 spec 1) closes its forms as
        // archiving a form does: "no longer available".
        archived:
          data.archived_at !== null ||
          (data.workspaces as { archived_at: string | null } | null)?.archived_at != null,
        opensAt: data.opens_at,
        scheduleTz: data.schedule_tz,
        notOpen: {
          title: data.not_open_title,
          message: data.not_open_message,
          button:
            data.not_open_button_label && data.not_open_button_url
              ? { label: data.not_open_button_label, url: data.not_open_button_url }
              : null,
          showCountdown: data.not_open_countdown,
        },
        closesAt: data.closes_at,
        closedMessage: data.closed_message,
        responseCap: data.response_cap,
        fullMessage: data.full_message,
        closedTitle: data.closed_title,
        closedButton:
          data.closed_button_label && data.closed_button_url
            ? { label: data.closed_button_label, url: data.closed_button_url }
            : null,
      }
    : null;
}

/** The form's availability right now. Counts responses only when the
 * form has a cap. */
export async function checkAvailability(
  admin: Client,
  formId: string,
  now: Date = new Date(),
): Promise<Availability> {
  const settings = await getAvailabilitySettings(admin, formId);
  if (!settings) return { open: true };
  const accepted =
    settings.responseCap === null ? 0 : await countAcceptedResponses(admin, formId);
  return availabilityOf(settings, accepted, now);
}

/** Saves a form's close date and response cap with the signed-in
 * creator's client (row-level security limits it to their workspace). */
export async function updateAvailabilitySettings(
  supabase: Client,
  formId: string,
  workspaceId: string,
  settings: AvailabilitySettings,
): Promise<void> {
  const { error } = await supabase
    .from("forms")
    .update({
      ...(settings.notOpen !== undefined
        ? {
            opens_at: settings.opensAt ?? null,
            schedule_tz: settings.scheduleTz || null,
            not_open_title: settings.notOpen.title?.trim() || null,
            not_open_message: settings.notOpen.message?.trim() || null,
            not_open_button_label: settings.notOpen.button?.label.trim() || null,
            not_open_button_url: settings.notOpen.button?.url.trim() || null,
            not_open_countdown: settings.notOpen.showCountdown,
          }
        : {}),
      closes_at: settings.closesAt,
      closed_message: settings.closedMessage?.trim() || null,
      response_cap: settings.responseCap,
      full_message: settings.fullMessage?.trim() || null,
      closed_title: settings.closedTitle?.trim() || null,
      closed_button_label: settings.closedButton?.label.trim() || null,
      closed_button_url: settings.closedButton?.url.trim() || null,
    })
    .eq("id", formId)
    .eq("workspace_id", workspaceId);
  if (error) throw error;
}

export async function setCaptchaRequired(
  supabase: Client,
  formId: string,
  workspaceId: string,
  required: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("forms")
    .update({ captcha_required: required })
    .eq("id", formId)
    .eq("workspace_id", workspaceId);
  if (error) throw error;
}
