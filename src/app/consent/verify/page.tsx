import type { Metadata } from "next";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = {
  title: "Check a consent certificate",
  robots: { index: false, follow: false },
};

/**
 * Anyone holding a consent certificate's JSON file can check here that
 * it's unchanged since Haikuform sealed it (P2 spec 5). It says whether
 * the file matches, and nothing else about the response.
 */
export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-5 py-14">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Check a consent certificate</h1>
        <p className="text-muted-foreground text-[15px]">
          Upload the certificate&apos;s JSON file. We recompute its fingerprint and
          compare it with the one sealed when the response was sent. Nothing else about
          the response is shown.
        </p>
      </header>
      <VerifyForm initialId={typeof id === "string" ? id.slice(0, 20) : ""} />
    </main>
  );
}
