import { DOMAIN, isSrc, SLUG, UUID, type FlywheelSrc } from "./links";

/**
 * Where a visitor came from, kept in a first-party cookie for 30 days
 * from the landing (/made-with or /make) until they sign up (growth
 * flywheel v1, part 5). Only ids and a link name: never answers or
 * anything about the person.
 */
export const SOURCE_COOKIE = "hk_from";
export const SOURCE_MAX_AGE = 60 * 60 * 24 * 30;

export type SignupSource = {
  formId: string | null;
  src: FlywheelSrc | null;
  /** The form's category (`t`). */
  category: string | null;
  templateSlug: string | null;
  referrerDomain: string | null;
};

/** From a landing's query (or the cookie): anything that doesn't look
 * right is dropped, never stored. */
export function readSource(
  params: Record<string, string | null | undefined>,
): SignupSource | null {
  const formId = params.form ?? params.from;
  const out: SignupSource = {
    formId: formId && UUID.test(formId) ? formId.toLowerCase() : null,
    src: isSrc(params.src) ? params.src : null,
    category: params.t && SLUG.test(params.t) && params.t.length <= 60 ? params.t : null,
    templateSlug:
      params.tpl && SLUG.test(params.tpl) && params.tpl.length <= 60 ? params.tpl : null,
    referrerDomain:
      params.ref && DOMAIN.test(params.ref.toLowerCase())
        ? params.ref.toLowerCase()
        : null,
  };
  return out.formId || out.src ? out : null;
}

export function encodeSource(source: SignupSource): string {
  const query = new URLSearchParams();
  if (source.formId) query.set("form", source.formId);
  if (source.src) query.set("src", source.src);
  if (source.category) query.set("t", source.category);
  if (source.templateSlug) query.set("tpl", source.templateSlug);
  if (source.referrerDomain) query.set("ref", source.referrerDomain);
  return query.toString();
}

export function decodeSource(raw: string | null | undefined): SignupSource | null {
  if (!raw || raw.length > 600) return null;
  try {
    return readSource(Object.fromEntries(new URLSearchParams(raw)));
  } catch {
    return null;
  }
}

/** A later landing adds what it knows (the template opened) without
 * losing the link they first came by. */
export function mergeSource(
  first: SignupSource | null,
  next: SignupSource | null,
): SignupSource | null {
  if (!first) return next;
  if (!next) return first;
  return {
    formId: first.formId ?? next.formId,
    src: first.src ?? next.src,
    category: first.category ?? next.category,
    templateSlug: next.templateSlug ?? first.templateSlug,
    referrerDomain: first.referrerDomain ?? next.referrerDomain,
  };
}
