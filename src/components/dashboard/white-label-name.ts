"use client";

import { liveValue } from "@/lib/live-value";

/** The product name just saved in White-label, for the sign-in and email
 * cards under it (round-three retest: they kept the old name). */
export const savedProductName = liveValue<string>();
