import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "You're subscribed",
  robots: { index: false, follow: false },
};

/**
 * Where people land after clicking the confirm link of a double opt-in
 * email that a form's email app sent (Brevo, P2 spec 2). It belongs to
 * the form's owner's list, so it names nobody.
 */
export default function SubscribedPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-3 px-5 py-14 text-center">
      <h1 className="text-2xl font-bold">You&apos;re subscribed</h1>
      <p className="text-muted-foreground text-[15px]">
        Thanks for confirming your email address. You can close this page.
      </p>
    </main>
  );
}
