/** "1 call", "15 calls", "1,200 workspaces" (QA AR1-29). */
export function plural(n: number, one: string, many = `${one}s`): string {
  const count = Number(n) || 0;
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}
