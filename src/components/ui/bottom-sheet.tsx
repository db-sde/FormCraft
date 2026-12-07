"use client";

import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "cn";

/**
 * A modal sheet that rises from the bottom of a phone screen (phone
 * fixes: "sheets open from the bottom"). Escape and the scrim close it,
 * Tab stays inside, and nothing inside is focused on open, so the
 * on-screen keyboard only comes up when a field is tapped.
 */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  /** Pinned under the scrolling part (a main button). */
  footer?: React.ReactNode;
  className?: string;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="bg-scrim data-open:animate-in data-open:fade-in-0 fixed inset-0 z-50" />
        <Dialog.Content
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus?.();
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            "bg-card text-card-foreground data-open:animate-in data-open:slide-in-from-bottom-6 fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(100dvh-24px)] flex-col gap-3 rounded-t-[20px] px-4 pt-2.5 pb-[calc(20px+env(safe-area-inset-bottom))] outline-none",
            className,
          )}
        >
          <span
            aria-hidden
            className="bg-input h-[5px] w-10 shrink-0 self-center rounded-full"
          />
          <div className="flex shrink-0 items-center justify-between gap-3">
            <Dialog.Title className="font-heading text-[22px] leading-tight font-bold">
              {title}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="fc-focus bg-background hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
              >
                <X className="size-5" />
              </button>
            </Dialog.Close>
          </div>
          {description ? (
            <Dialog.Description className="text-muted-foreground -mt-1.5 shrink-0 text-[14px]">
              {description}
            </Dialog.Description>
          ) : (
            <Dialog.Description className="sr-only">{title}</Dialog.Description>
          )}
          <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-1">
            {children}
          </div>
          {footer && <div className="shrink-0">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
