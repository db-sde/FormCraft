"use client";

import { createContext, useContext } from "react";
import type { Permission } from "@/domains/workspaces/permissions";

/**
 * The signed-in member's permissions in this workspace (bug list HF-25),
 * set by the form layout, so buttons for what they can't do aren't
 * shown. Everything is allowed outside a provider; the server decides
 * either way.
 */
const Context = createContext<Partial<Record<Permission, boolean>>>({});

export function MemberPermissionsProvider({
  value,
  children,
}: {
  value: Record<Permission, boolean>;
  children: React.ReactNode;
}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useMemberCan(permission: Permission): boolean {
  return useContext(Context)[permission] !== false;
}
