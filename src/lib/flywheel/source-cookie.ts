import "server-only";
import { cookies } from "next/headers";
import {
  decodeSource,
  encodeSource,
  mergeSource,
  SOURCE_COOKIE,
  SOURCE_MAX_AGE,
  type SignupSource,
} from "@/domains/flywheel/source";

/** Where this visitor came from (growth flywheel v1), or null. */
export async function currentSource(): Promise<SignupSource | null> {
  return decodeSource((await cookies()).get(SOURCE_COOKIE)?.value);
}

/** Keeps a landing's source for 30 days, first link kept (source.ts).
 * Only from a route handler or server action, where cookies can be set. */
export async function rememberSource(next: SignupSource | null): Promise<void> {
  if (!next) return;
  const store = await cookies();
  const merged = mergeSource(decodeSource(store.get(SOURCE_COOKIE)?.value), next);
  if (!merged) return;
  store.set(SOURCE_COOKIE, encodeSource(merged), {
    path: "/",
    maxAge: SOURCE_MAX_AGE,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
  });
}
