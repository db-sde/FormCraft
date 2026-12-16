import { FlaskConical } from "lucide-react";

/**
 * The bar across the top of a test link (P3 spec 55). It can't be
 * closed: whoever has the page should know their answers won't count.
 */
export function TestBanner({
  draft,
  closedToPublic,
}: {
  /** The draft's revision, when the draft is being tested. */
  draft: number | null;
  closedToPublic: boolean;
}) {
  return (
    <>
      <div
        role="status"
        className="fixed inset-x-0 top-0 z-50 flex min-h-9 flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-[#1f1d1a] px-3 py-1.5 text-center text-[13px] text-white"
      >
        <FlaskConical aria-hidden className="size-3.5 shrink-0" />
        <b>Test mode</b>
        <span className="opacity-85">
          · Responses won&apos;t count and nothing is sent to your apps.
        </span>
        {draft !== null && (
          <span className="rounded-full bg-amber-300 px-2 py-px text-[11.5px] font-semibold text-[#1f1d1a]">
            Draft r{draft}
          </span>
        )}
        {closedToPublic && (
          <span className="basis-full opacity-85">
            This form is closed to the public.
          </span>
        )}
      </div>
      {/* Keeps the form clear of the bar. */}
      <div aria-hidden className={closedToPublic ? "h-14" : "h-9"} />
    </>
  );
}

/** A test link that can't show the form: expired, or nothing to test. */
export function TestLinkMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f3ee] p-6">
      <div className="max-w-md text-center">
        <FlaskConical aria-hidden className="text-muted-foreground mx-auto mb-3 size-6" />
        <h1 className="text-xl font-semibold text-[#1f1d1a]">{title}</h1>
        <p className="mt-2 text-[15px] text-[#4a4640]">{message}</p>
      </div>
    </main>
  );
}
