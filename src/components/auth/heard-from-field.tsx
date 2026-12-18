import { Label } from "@/components/ui/label";

/** "How did you hear about Haikuform?" (growth flywheel v1), optional.
 * The same field on /signup and in /make's sign-up box (bug list HF-04);
 * saved to signup_sources.heard_from either way. */
export function HeardFromField({
  id = "heardFrom",
  defaultValue,
  value,
  onChange,
}: {
  id?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-sm sm:text-[13.5px]">
        How did you hear about Haikuform?{" "}
        <span className="text-muted-foreground font-normal">(optional)</span>
      </Label>
      <select
        id={id}
        name="heardFrom"
        {...(onChange
          ? { value: value ?? "", onChange: (e) => onChange(e.target.value) }
          : { defaultValue: defaultValue ?? "" })}
        className="fc-focus border-input bg-card h-12 w-full rounded-[10px] border px-3 text-base sm:h-11 sm:text-[15px]"
      >
        <option value="">Choose one</option>
        <option value="form">I filled in a Haikuform form</option>
        <option value="search">Search engine</option>
        <option value="ai">An AI assistant</option>
        <option value="social">Social media</option>
        <option value="friend">A friend or colleague</option>
        <option value="other">Somewhere else</option>
      </select>
    </div>
  );
}
