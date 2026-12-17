import type { Metadata } from "next";
import { VerifyBox } from "@/components/signatures/verify-box";

/**
 * Check a signed copy (P3 spec 28): anyone can drop a PDF here; the
 * browser works out its SHA-256 and sends only that. The file never
 * leaves their device.
 */
export const metadata: Metadata = {
  title: "Check a signed document",
  description: "See whether a PDF is exactly the copy Haikuform sealed.",
  referrer: "no-referrer",
};

export default function VerifyPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6 text-[#17181c]">
      <div className="flex w-full max-w-lg flex-col gap-4 rounded-[18px] border border-[#e6e3dd] bg-white p-7">
        <div>
          <h1 className="text-[22px] font-bold">Check a signed document</h1>
          <p className="mt-1 text-[14px] text-[#6b6a66]">
            Choose the signed PDF. We check it against the copy Haikuform sealed. The file
            stays on your device; only its fingerprint (SHA-256) is sent.
          </p>
        </div>
        <VerifyBox />
      </div>
    </main>
  );
}
