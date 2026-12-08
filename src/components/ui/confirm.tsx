"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * The app's own confirm and prompt, in place of the browser's
 * (QA FC24-15): the same styled dialog as Delete form, awaited like
 * `window.confirm`. `<ConfirmHost />` is mounted once in the root layout.
 *
 *   if (!(await confirmDialog({ title: "Delete it?", destructive: true }))) return;
 *   const name = await promptDialog({ title: "Rename folder", value: folder.name });
 */

type Request =
  | {
      kind: "confirm";
      title: string;
      description?: string;
      confirmLabel: string;
      cancelLabel: string;
      destructive: boolean;
      resolve: (ok: boolean) => void;
    }
  | {
      kind: "prompt";
      title: string;
      description?: string;
      label: string;
      value: string;
      confirmLabel: string;
      maxLength?: number;
      resolve: (value: string | null) => void;
    };

let current: Request | null = null;
const listeners = new Set<() => void>();
function set(next: Request | null) {
  current = next;
  listeners.forEach((l) => l());
}
/** Opens after the current event, so a menu that asked can close first
 * and doesn't take the focus back from the dialog. */
function open(next: Request) {
  if (current?.kind === "confirm") current.resolve(false);
  else if (current?.kind === "prompt") current.resolve(null);
  setTimeout(() => set(next), 0);
}
/** "Delete it? It can't be undone." → title "Delete it?", the rest below. */
function split(title: string, description?: string) {
  if (description) return { title, description };
  const at = title.indexOf("? ");
  return at > 0 && at < title.length - 2
    ? { title: title.slice(0, at + 1), description: title.slice(at + 2) }
    : { title, description };
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function confirmDialog(options: {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    // A second request answers the first with "no" rather than losing it.
    open({
      kind: "confirm",
      ...split(options.title, options.description),
      confirmLabel: options.confirmLabel ?? (options.destructive ? "Delete" : "Continue"),
      cancelLabel: options.cancelLabel ?? "Cancel",
      destructive: options.destructive ?? false,
      resolve,
    });
  });
}

export function promptDialog(options: {
  title: string;
  description?: string;
  label?: string;
  value?: string;
  confirmLabel?: string;
  maxLength?: number;
}): Promise<string | null> {
  return new Promise((resolve) => {
    open({
      kind: "prompt",
      title: options.title,
      description: options.description,
      label: options.label ?? "Name",
      value: options.value ?? "",
      confirmLabel: options.confirmLabel ?? "Save",
      maxLength: options.maxLength,
      resolve,
    });
  });
}

export function ConfirmHost() {
  const request = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return request ? <ConfirmView key={keyOf(request)} request={request} /> : null;
}

const keys = new WeakMap<Request, number>();
let nextKey = 0;
function keyOf(r: Request) {
  if (!keys.has(r)) keys.set(r, nextKey++);
  return keys.get(r)!;
}

function ConfirmView({ request }: { request: Request }) {
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState(request.kind === "prompt" ? request.value : "");
  const answered = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  const answer = (ok: boolean) => {
    if (answered.current) return;
    answered.current = true;
    if (request.kind === "confirm") request.resolve(ok);
    else request.resolve(ok ? value.trim() || null : null);
    setOpen(false);
  };
  // Clear the store once the closing animation has had its moment.
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => {
      if (current === request) set(null);
    }, 200);
    return () => clearTimeout(t);
  }, [open, request]);
  useEffect(() => {
    if (request.kind === "prompt") input.current?.select();
  }, [request.kind]);

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && answer(false)}>
      <AlertDialogContent>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            answer(true);
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{request.title}</AlertDialogTitle>
            {request.description && (
              <AlertDialogDescription>{request.description}</AlertDialogDescription>
            )}
          </AlertDialogHeader>
          {request.kind === "prompt" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="confirm-dialog-input">{request.label}</Label>
              <Input
                ref={input}
                id="confirm-dialog-input"
                value={value}
                maxLength={request.maxLength}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel type="button" onClick={() => answer(false)}>
              {request.kind === "confirm" ? request.cancelLabel : "Cancel"}
            </AlertDialogCancel>
            <AlertDialogAction
              type="submit"
              variant={
                request.kind === "confirm" && request.destructive
                  ? "destructive"
                  : "default"
              }
              disabled={request.kind === "prompt" && !value.trim()}
              onClick={(e) => {
                e.preventDefault();
                answer(true);
              }}
            >
              {request.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
