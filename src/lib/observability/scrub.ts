/**
 * Personal links carry their key in the path: survey links (`/i/`), edit
 * links (`/e/`), test links (`/t/`), signing (`/s/`), approvals (`/a/`,
 * `/review/`), unsubscribe (`/u/`) and booking manage links. Error
 * reports keep the path's shape but never the key (P3 spec 40: the
 * token is never in server logs).
 */
const TOKEN_PATH = /\/(i|e|t|s|a|u|review|booking|handover|invite)\/[A-Za-z0-9_.-]{20,}/g;
const TOKEN_QUERY = /([?&](?:t|token)=)[^&#\s]+/g;

export function scrubTokens(text: string): string {
  return text.replace(TOKEN_PATH, "/$1/[token]").replace(TOKEN_QUERY, "$1[token]");
}

type EventLike = {
  request?: { url?: string; query_string?: unknown; headers?: Record<string, string> };
  transaction?: string;
};

/** Sentry's beforeSend: the request's URL, query and Referer, and the
 * transaction name, without link keys. */
export function scrubEvent<T extends EventLike>(event: T): T {
  if (event.request?.url) event.request.url = scrubTokens(event.request.url);
  if (typeof event.request?.query_string === "string")
    event.request.query_string = scrubTokens(`?${event.request.query_string}`).slice(1);
  if (event.request?.headers?.referer)
    event.request.headers.referer = scrubTokens(event.request.headers.referer);
  if (event.transaction) event.transaction = scrubTokens(event.transaction);
  return event;
}
