import {
  extractGoogleData,
  isGoogleSignIn,
  parseGoogleForm,
} from "@/domains/forms/import/google";
import { safeFetch } from "@/domains/webhooks/url-safety";
import {
  findMicrosoftForm,
  microsoftFormDataUrl,
  parseMicrosoftForm,
} from "./adapters/microsoft";
import type { LoadedForm } from "./adapters/types";
import { ImportStop } from "./http";
import {
  MAX_PAGE_BYTES,
  MAX_REDIRECTS,
  PAGE_TIMEOUT_MS,
  SIGN_IN_HOSTS,
  SIGN_IN_MESSAGE,
  checkPublicLink,
  publicUrlAllowed,
  unreadableMessage,
} from "./rules";

/**
 * Public-link imports (P3 spec 60): Google Forms and Microsoft Forms.
 * Only their own hosts are fetched (forms.gle may only send us on to
 * docs.google.com), over HTTPS, following at most 3 redirects, reading
 * at most 5 MB within 10 seconds. A page we can't read fails with a
 * clear message, never a half-built form.
 */

export type PublicTool = "google_forms" | "microsoft_forms";
export type PageFetcher = (url: string) => Promise<Response>;

const defaultFetch: PageFetcher = (url) =>
  safeFetch(url, {
    headers: {
      accept: "text/html,application/json",
      "accept-language": "en",
      "user-agent": "Haikuform-Importer/1.0 (+form import from a public link)",
    },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  });

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PAGE_BYTES) {
      await reader.cancel();
      throw new ImportStop("failed", "That page is too large to import.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Fetches an allowed page, following allowed redirects only. */
export async function fetchPublicPage(
  tool: PublicTool,
  start: URL,
  fetcher: PageFetcher = defaultFetch,
): Promise<{ url: URL; status: number; body: string }> {
  let url = start;
  let from: string | undefined;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (SIGN_IN_HOSTS.includes(url.hostname.toLowerCase())) {
      throw new ImportStop("auth", SIGN_IN_MESSAGE);
    }
    if (!publicUrlAllowed(tool, url, from)) {
      throw new ImportStop("failed", "That link led somewhere we don't import from.");
    }
    let res: Response;
    try {
      res = await fetcher(url.toString());
    } catch {
      throw new ImportStop(
        "failed",
        "The form couldn't be reached. Check the link and try again.",
      );
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new ImportStop("failed", unreadableMessage(tool));
      from = url.hostname.toLowerCase();
      url = new URL(location, url);
      continue;
    }
    return { url, status: res.status, body: await readCapped(res) };
  }
  throw new ImportStop("failed", "That link redirects too many times.");
}

/** Reads a public Google or Microsoft form into what the importer builds. */
export async function loadPublicForm(
  tool: PublicTool,
  raw: string,
  fetcher: PageFetcher = defaultFetch,
): Promise<{ loaded: LoadedForm; url: string; sourceId: string }> {
  const checked = checkPublicLink(tool, raw);
  if ("error" in checked) throw new ImportStop("failed", checked.error);
  const page = await fetchPublicPage(tool, checked.url, fetcher);
  if (page.status === 404) {
    throw new ImportStop(
      "not_found",
      "There's no form at that link. Check it and try again.",
    );
  }
  if (page.status === 401 || page.status === 403)
    throw new ImportStop("auth", SIGN_IN_MESSAGE);
  if (page.status !== 200) throw new ImportStop("failed", unreadableMessage(tool));

  if (tool === "google_forms") {
    if (isGoogleSignIn(page.body)) throw new ImportStop("auth", SIGN_IN_MESSAGE);
    const data = extractGoogleData(page.body);
    if (!data) throw new ImportStop("failed", unreadableMessage(tool));
    let form;
    try {
      form = parseGoogleForm(data);
    } catch {
      throw new ImportStop("failed", unreadableMessage(tool));
    }
    if (form.items.length === 0)
      throw new ImportStop("failed", "That form has no questions to import.");
    form.notes = [
      ...form.notes.filter((n) => !/responses/i.test(n)),
      "Past responses can't be imported from a public link. Export them from Google Forms as a CSV if you need them.",
    ];
    const id =
      /\/forms\/d\/(?:e\/)?([A-Za-z0-9_-]+)/.exec(page.url.pathname)?.[1] ??
      page.url.pathname;
    return {
      loaded: { form, items: [], lookup: {} },
      url: page.url.toString(),
      sourceId: id,
    };
  }

  if (
    /<input[^>]+type="password"/i.test(page.body) &&
    !page.body.includes("prefetchFormUrl")
  ) {
    throw new ImportStop("auth", SIGN_IN_MESSAGE);
  }
  const dataUrl = microsoftFormDataUrl(page.body, page.url.toString());
  if (!dataUrl) throw new ImportStop("failed", unreadableMessage(tool));
  const data = await fetchPublicPage(tool, new URL(dataUrl), fetcher);
  if (data.status === 401 || data.status === 403)
    throw new ImportStop("auth", SIGN_IN_MESSAGE);
  if (data.status !== 200) throw new ImportStop("failed", unreadableMessage(tool));
  let json: unknown;
  try {
    json = JSON.parse(data.body);
  } catch {
    throw new ImportStop("failed", unreadableMessage(tool));
  }
  const formJson = findMicrosoftForm(json);
  if (!formJson) throw new ImportStop("failed", unreadableMessage(tool));
  const loaded = parseMicrosoftForm(formJson);
  if (loaded.form.items.length === 0)
    throw new ImportStop("failed", "That form has no questions to import.");
  const id = page.url.searchParams.get("id") ?? (str(formJson.id) || page.url.pathname);
  return { loaded, url: checked.url.toString(), sourceId: id.slice(0, 300) };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
