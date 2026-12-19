/**
 * A notice's delivery in words (bug list NT-5): "Queued" until the first
 * email goes, then "Sending: 3 of 40", then "Sent to 40 of 40".
 */
import { count, type Tone } from "./format";

export type NoticeProgress = {
  status: "draft" | "sending" | "sent" | "cancelled";
  pending_request: string | null;
  recipients: number;
  sent: number;
  failed: number;
};

export function noticeStatus(m: NoticeProgress): { label: string; tone: Tone } {
  if (m.status === "draft")
    return m.pending_request
      ? { label: "Waiting for approval", tone: "warn" }
      : { label: "Draft", tone: "neutral" };
  if (m.status === "sending")
    return Number(m.sent) + Number(m.failed) === 0
      ? { label: "Queued", tone: "info" }
      : {
          label: `Sending: ${count(m.sent)} of ${count(m.recipients)}${m.failed ? `, ${count(m.failed)} failed` : ""}`,
          tone: "info",
        };
  if (m.status === "sent")
    return {
      label: `Sent to ${count(m.sent)} of ${count(m.recipients)}${m.failed ? `, ${count(m.failed)} failed` : ""}`,
      tone: m.failed ? "warn" : "good",
    };
  return { label: "Cancelled", tone: "neutral" };
}
