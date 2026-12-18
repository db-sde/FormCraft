import { redirect } from "next/navigation";

/** The plan lives on Settings → Plan; old links and text that said
 * "Settings → Billing" land there (bug list HF-15). */
export default function Page(): never {
  redirect("/settings?tab=plan");
}
