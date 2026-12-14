import type { Metadata } from "next";
import { FinishMake } from "@/components/make/finish-make";

export const metadata: Metadata = {
  title: "Publishing your form",
  robots: { index: false, follow: false },
};

/** Back from signing up with Google (or a second factor): the draft
 * kept in this browser is saved to the account and published. */
export default function MakeFinishPage() {
  return <FinishMake />;
}
