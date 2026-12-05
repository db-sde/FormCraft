/** "hooks.example.com" from an endpoint's address, to name it. */
export function hostOfUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
