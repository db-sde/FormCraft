import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { hostUrl, type AppHostBrand } from "./app-host";

type Client = SupabaseClient<Database>;

/**
 * Sign-in emails on an agency's own sign-in address (white-label phase
 * C). Supabase's own emails name Haikuform and link to Haikuform's host,
 * so here the server makes the link itself (Auth admin `generateLink`,
 * which sends nothing) and emails it from the agency's sender (its domain
 * once verified, phase B). The link opens /auth/confirm on the agency's
 * host with a one-time token hash, so the session cookie is that host's
 * alone and no redirect URL needs adding to Supabase. Service role.
 */

export type AuthEmailKind = "magiclink" | "recovery" | "signup";

/** Whether the address belongs to someone in one of the agency's
 * workspaces (its own or a client's). Others get no email from it. */
export async function isAgencyPerson(
  admin: Client,
  agencyId: string,
  email: string,
): Promise<boolean> {
  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .ilike("email", email.trim())
    .maybeSingle();
  if (!profile) return false;
  const { data } = await admin
    .from("workspace_members")
    .select("workspace_id, workspaces!inner(agency_id)")
    .eq("user_id", profile.id)
    .eq("workspaces.agency_id", agencyId)
    .limit(1);
  return (data ?? []).length > 0;
}

const COPY: Record<
  AuthEmailKind,
  {
    tag: string;
    title: (n: string) => string;
    body: (n: string) => string;
    button: string;
  }
> = {
  magiclink: {
    tag: "Sign in",
    title: (n) => `Sign in to ${n}`,
    body: (n) => `Use the button to sign in to ${n}. No password needed.`,
    button: "Sign in",
  },
  recovery: {
    tag: "Password",
    title: () => "Choose a new password",
    body: (n) => `Someone asked to reset the password for your ${n} account.`,
    button: "Choose a new password",
  },
  signup: {
    tag: "Welcome",
    title: (n) => `Confirm your ${n} account`,
    body: (n) => `Confirm your email to finish setting up your ${n} account.`,
    button: "Confirm email",
  },
};

/**
 * Makes the link and emails it. Never says whether the address has an
 * account (the caller shows the same page either way). For "signup" it
 * creates the account (unconfirmed) and throws Supabase's error, so the
 * form can say the email is taken, as on Haikuform's own sign-up.
 */
export async function sendAppHostAuthEmail(
  admin: Client,
  brand: AppHostBrand,
  input: {
    kind: AuthEmailKind;
    email: string;
    next: string;
    password?: string;
    fullName?: string;
  },
  send: Send | null = defaultSender(),
): Promise<{ sent: boolean }> {
  if (!send) return { sent: false };
  if (
    input.kind !== "signup" &&
    !(await isAgencyPerson(admin, brand.agencyId, input.email))
  )
    return { sent: false };

  const { data, error } =
    input.kind === "signup"
      ? await admin.auth.admin.generateLink({
          type: "signup",
          email: input.email,
          password: input.password ?? "",
          options: { data: { full_name: input.fullName ?? "" } },
        })
      : await admin.auth.admin.generateLink({ type: input.kind, email: input.email });
  if (error) {
    if (input.kind === "signup") throw error;
    return { sent: false };
  }
  const tokenHash = data.properties?.hashed_token;
  const type = data.properties?.verification_type ?? input.kind;
  if (!tokenHash) return { sent: false };

  const name = brand.whiteLabel.productName;
  const link = `${hostUrl(brand.host)}/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=${encodeURIComponent(type)}&next=${encodeURIComponent(input.next)}`;
  const copy = COPY[input.kind];
  const sender = await workspaceEmailBrand(admin, brand.homeWorkspaceId);
  const fine =
    input.kind === "recovery"
      ? "Didn't ask? Ignore this email: your password stays as it is."
      : "The link works once, for a short while. Didn't ask for it? Ignore this email.";
  const result = await send({
    to: [input.email],
    subject: copy.title(name),
    fromName: sender.fromName ?? name,
    from: sender.from,
    html: renderEmailHtml({
      brand: sender.brand ?? { name },
      tag: copy.tag,
      tagColor: "#e4ecfb",
      title: copy.title(name),
      body: copy.body(name),
      button: { label: copy.button, href: link },
      fine,
      sentTo: input.email,
    }),
    text: `${copy.body(name)}\n\n${copy.button}: ${link}\n\n${fine}`,
  });
  return { sent: result.ok };
}
