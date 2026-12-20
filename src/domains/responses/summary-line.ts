/** "12 answered", "2 encrypted answers" or "3 answered · 2 encrypted". */
export function encryptedLine(q: { answered: number; encrypted?: number }): string {
  const encrypted = q.encrypted ?? 0;
  if (encrypted === 0) return `${q.answered.toLocaleString()} answered`;
  if (q.answered === 0)
    return `${encrypted.toLocaleString()} encrypted ${encrypted === 1 ? "answer" : "answers"}`;
  return `${q.answered.toLocaleString()} answered · ${encrypted.toLocaleString()} encrypted`;
}
