import { formatDate, type Scope, type TagValue } from "./language";

const plain = (text: string, extra: Partial<TagValue> = {}): TagValue => ({
  text,
  truthy: text.trim() !== "",
  ...extra,
});

/** Stand-in values for the editor's preview before any response exists
 * (P3 spec 29). Pure, for the browser too. */
export function sampleScope(tags: { tag: string; label: string }[]): Scope {
  const scope: Scope = {};
  for (const { tag, label } of tags) {
    if (tag === "response.number") scope[tag] = plain("1", { amount: 1 });
    else if (tag === "response.date") {
      const today = new Date().toISOString().slice(0, 10);
      scope[tag] = plain(formatDate(today), { date: today });
    } else scope[tag] = plain(`[${label}]`);
  }
  return scope;
}
