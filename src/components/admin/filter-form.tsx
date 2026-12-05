"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * A GET filter form that applies as soon as a select or checkbox changes
 * (search applies on Enter). The URL holds the filters, so views can be
 * shared and survive a refresh (admin handoff §4, Pagination).
 */
export function FilterForm({
  action,
  className,
  children,
  label,
}: {
  action: string;
  className?: string;
  children: React.ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  function go() {
    const form = ref.current;
    if (!form) return;
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form)) {
      const text = String(value).trim();
      if (text !== "") params.set(key, text);
    }
    const query = params.toString();
    router.push(query ? `${action}?${query}` : action);
  }
  return (
    <form
      ref={ref}
      action={action}
      role="search"
      aria-label={label}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      onChange={(e) => {
        const el = e.target as HTMLElement;
        if (el.tagName === "SELECT" || (el as HTMLInputElement).type === "checkbox") go();
      }}
    >
      {children}
      <button type="submit" className="sr-only">
        Apply filters
      </button>
    </form>
  );
}
