import { isIP } from "node:net";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { recordOpen, signingView } from "@/domains/signatures/engine";
import { looksLikeToken } from "@/domains/signatures/tokens";
import { CONSENT_TEXT } from "@/domains/signatures/setup";
import { SigningRoom } from "@/components/signatures/signing-room";

/**
 * A signer's private signing page (P3 spec 28, screen sign-m1), from
 * their email or the form's ending page. Opening it (a GET, which mail
 * scanners also do) only records "opened"; signing is a POST with
 * consent. No account, no Referer, not indexed, never framed.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign a document",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6 text-[#17181c]">
      <div className="max-w-md rounded-[18px] border border-[#e6e3dd] bg-white p-7 text-center">
        <h1 className="text-[20px] font-bold">{title}</h1>
        <p className="mt-2 text-[14px] text-[#6b6a66]">{body}</p>
      </div>
    </main>
  );
}

export default async function SignPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const [{ token }, { from }] = await Promise.all([params, searchParams]);
  if (!looksLikeToken(token)) {
    return (
      <Notice
        title="This link isn't valid"
        body="Check you opened the whole link from your email."
      />
    );
  }
  const admin = createAdminClient();
  const h = await headers();
  const rawIp =
    h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  if (
    !(await hitRateLimit(admin, `sign-page-ip:${rawIp || "unknown"}`, 60, 60_000)).allowed
  ) {
    return <Notice title="Too many requests" body="Wait a minute and try again." />;
  }
  const view = await signingView(admin, token);
  if (view.state === "invalid") {
    return (
      <Notice
        title="This link isn't valid"
        body="It may have been replaced by a newer one. Check your latest email."
      />
    );
  }
  if (view.state === "preparing") {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6 text-[#17181c]">
        <meta httpEquiv="refresh" content="5" />
        <div className="max-w-md rounded-[18px] border border-[#e6e3dd] bg-white p-7 text-center">
          <h1 className="text-[20px] font-bold">Getting the document ready</h1>
          <p className="mt-2 text-[14px] text-[#6b6a66]">
            This takes a few seconds. The page reloads by itself.
          </p>
        </div>
      </main>
    );
  }
  if (view.state === "failed") {
    return (
      <Notice
        title="This document couldn't be made"
        body="The sender has been told. Try again later."
      />
    );
  }
  if (view.state === "closed") return <Notice title={view.title} body={view.message} />;
  if (view.state !== "sign")
    return <Notice title="This link isn't valid" body="Check your latest email." />;
  await recordOpen(
    admin,
    token,
    from === "ending" ? "ending" : "email",
    isIP(rawIp) ? rawIp : null,
    h.get("user-agent"),
  );
  return (
    <SigningRoom
      token={token}
      title={view.title}
      workspaceName={view.workspaceName}
      signerName={view.signerName}
      requireCode={view.requireCode && !view.codeOk}
      signatureTypes={view.signatureTypes}
      fields={view.fields}
      consentText={CONSENT_TEXT}
    />
  );
}
