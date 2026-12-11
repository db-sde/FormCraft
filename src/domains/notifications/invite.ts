import "server-only";
import { Resend } from "resend";
import { renderEmailHtml } from "./email-layout";
import type { WorkspaceSender } from "./branding";

/**
 * The workspace invitation email (P2.19). Best effort: returns false
 * when email isn't configured or sending fails, and the inviter is
 * given the link to share instead.
 */
export async function sendInvitationEmail(input: {
  to: string;
  workspaceName: string;
  inviterName: string;
  role: string;
  link: string;
  /** The workspace's sender (white-label: the agency's name and domain). */
  sender?: WorkspaceSender;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;
  const whiteLabel = input.sender?.whiteLabel === true;
  const subject = `${input.inviterName || "Someone"} invited you to ${input.workspaceName}${
    whiteLabel ? "" : " on Haikuform"
  }`;
  const body = `You've been invited to join ${input.workspaceName} as ${
    input.role === "admin" ? "an admin" : `a ${input.role}`
  }.`;
  try {
    const { error } = await new Resend(apiKey).emails.send({
      from:
        (whiteLabel ? input.sender?.from : undefined) ??
        process.env.EMAIL_FROM ??
        "Haikuform <notifications@haikuform.local>",
      to: input.to,
      subject,
      html: renderEmailHtml({
        ...(whiteLabel ? { brand: input.sender?.brand } : {}),
        tag: "Invitation",
        tagColor: "#fcebc4",
        title: `Join ${input.workspaceName}`,
        body,
        button: { label: "Accept invitation", href: input.link },
        fine: "The link works for 7 days, for this email address only.",
        sentTo: input.to,
      }),
      text: `${body}\n\nAccept: ${input.link}\n\nThe link works for 7 days, for this email address only.`,
    });
    return !error;
  } catch {
    return false;
  }
}
