"use client";

/**
 * The Meta consent line above Submit (Formflow features, stage 3). Not
 * ticked, nothing goes to Meta: no server event, and the pixel's Lead
 * isn't fired. Its wording is the form owner's.
 */
export function MetaConsentLine({
  text,
  privacyUrl,
  checked,
  onChange,
}: {
  text: string;
  privacyUrl: string | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="fc-meta-consent flex max-w-[560px] items-start gap-2.5 text-[13.5px] leading-[1.45] text-(--st-muted)">
      <input
        id="fc-meta-consent"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-px size-[18px] shrink-0 cursor-pointer accent-(--st-primary)"
      />
      <span>
        <label htmlFor="fc-meta-consent" className="cursor-pointer">
          {text}
        </label>
        {privacyUrl && (
          <>
            {" "}
            <a
              href={privacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-(--st-text) underline underline-offset-2"
            >
              Privacy policy
            </a>
          </>
        )}
      </span>
    </div>
  );
}
