import { redirect } from "next/navigation";

/** /make on its own has no template to build from: the template
 * gallery, where each one starts /make/<slug> (round-two retest). */
export default function MakeIndex() {
  redirect("/templates");
}
