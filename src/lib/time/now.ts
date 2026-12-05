/** The request's clock, for server components: they render once per
 * request, so reading the time there is safe (React's purity rule is
 * about client re-renders). */
export function requestNow(): number {
  return Date.now();
}
