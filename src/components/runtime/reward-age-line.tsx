"use client";

/**
 * "I'm 18 or over" by the Submit button when the form's reward game asks
 * for it (P3 spec 58). Unticked, the form still submits; there's just no
 * play.
 */
export function RewardAgeLine({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex max-w-[560px] items-start gap-2.5 text-[13.5px] leading-[1.45] text-(--st-muted)">
      <input
        id="fc-reward-age"
        type="checkbox"
        data-testid="reward-age"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-px size-[18px] shrink-0 cursor-pointer accent-(--st-primary)"
      />
      <label htmlFor="fc-reward-age" className="cursor-pointer">
        I&apos;m 18 or over (needed to play for a prize after you submit)
      </label>
    </div>
  );
}
