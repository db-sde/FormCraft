/**
 * One way to say a count everywhere (bug list HF-123): "1 response",
 * "2 responses", "1,200 choices". Never "1 responses".
 */
export function countOf(
  n: number,
  one: string,
  many = `${one}s`,
  locale = "en-US",
): string {
  const count = Number(n) || 0;
  return `${count.toLocaleString(locale)} ${count === 1 ? one : many}`;
}
