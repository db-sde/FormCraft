import "server-only";
import { cookies, headers } from "next/headers";
import {
  CURRENCY_COOKIE,
  visitorCurrency,
  type Currency,
} from "@/domains/billing/currency";

/** This request's visitor currency (P0-2): `?currency=` if given, then
 * the cookie, then the visitor's country from the host. */
export async function requestCurrency(choice?: unknown): Promise<Currency> {
  const [h, c] = await Promise.all([headers(), cookies()]);
  return visitorCurrency({
    choice,
    cookie: c.get(CURRENCY_COOKIE)?.value,
    country: h.get("x-vercel-ip-country"),
    acceptLanguage: h.get("accept-language"),
  });
}
