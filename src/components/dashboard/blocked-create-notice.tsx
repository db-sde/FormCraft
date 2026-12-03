"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

/**
 * "New form" in a restricted or suspended workspace (QA AR1-30): the
 * server sends the person back with ?blocked=create, and this says why
 * instead of the button just returning to how it was.
 */
export function BlockedCreateNotice() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const blocked = params.get("blocked");
  useEffect(() => {
    if (blocked !== "create") return;
    toast.error(
      "This workspace can't create forms right now. The notice at the top of the page says why.",
      { id: "blocked-create" },
    );
    const rest = new URLSearchParams(params);
    rest.delete("blocked");
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [blocked, params, pathname, router]);
  return null;
}
