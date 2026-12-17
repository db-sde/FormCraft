import { cn } from "cn";

const TONE: Record<string, string> = {
  completed: "bg-[#e3f1dd] text-[#1f4d1c]",
  sent: "bg-[#fff6d6] text-[#5c4a00]",
  in_progress: "bg-[#fff6d6] text-[#5c4a00]",
  preparing: "bg-[#ecebe8] text-[#3d3c39]",
  sealing: "bg-[#ecebe8] text-[#3d3c39]",
  declined: "bg-[#fbe0dc] text-[#7a1f16]",
  failed: "bg-[#fbe0dc] text-[#7a1f16]",
  paused: "bg-[#fdecc8] text-[#6b3d00]",
  expired: "bg-[#ecebe8] text-[#3d3c39]",
  voided: "bg-[#ecebe8] text-[#3d3c39]",
};

/** A signing request's status (P3 spec 28). */
export function SignatureChip({ status, label }: { status: string; label: string }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap",
        TONE[status] ?? TONE.voided,
      )}
    >
      {label}
    </span>
  );
}
