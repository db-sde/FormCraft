import type { ThemeV1 } from "@/domains/forms/schema/v1";

/**
 * The shared brand kit (P1 spec 12): types and words used on both the
 * server and in the browser.
 */

export const MEDIA_KINDS = ["logo", "favicon", "background", "picture"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const MEDIA_KIND_LABEL: Record<MediaKind, string> = {
  logo: "Logo",
  favicon: "Favicon",
  background: "Background",
  picture: "Picture",
};

export const SHARE_SCOPES = ["all", "chosen", "none"] as const;
export type ShareScope = (typeof SHARE_SCOPES)[number];

export const SHARE_SCOPE_LABEL: Record<ShareScope, string> = {
  all: "All client workspaces",
  chosen: "Chosen clients",
  none: "Only this workspace",
};

export type BrandFile = {
  id: string;
  name: string;
  kind: MediaKind;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
};

export type SharedFile = BrandFile & { agencyName: string };
export type SharedTheme = {
  id: string;
  name: string;
  theme: ThemeV1;
  agencyName: string;
};

type KitBase = {
  /** The brand item's id. */
  id: string;
  refId: string;
  name: string;
  scope: ShareScope;
  /** Client workspaces it's shared with, when the scope is "chosen". */
  sharedWith: string[];
  usage: { forms: number; workspaces: string[] };
};

export type KitItem =
  | (KitBase & { kind: "file"; file: BrandFile })
  | (KitBase & { kind: "theme"; theme: ThemeV1 })
  | (KitBase & { kind: "template"; questionCount: number });

/** "Used in 14 forms across Kiran Realty, Lotus Dental, Sahyadri Treks
 * and 2 more." (kit-01) */
export function usageLine(usage: { forms: number; workspaces: string[] }): string {
  if (usage.forms === 0) return "Not used in any form yet.";
  const forms = `${usage.forms} form${usage.forms === 1 ? "" : "s"}`;
  const names = usage.workspaces;
  if (names.length === 0) return `Used in ${forms}.`;
  const shown = names.slice(0, 3);
  const more = names.length - shown.length;
  const list =
    more > 0
      ? `${shown.join(", ")} and ${more} more`
      : shown.length > 1
        ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`
        : shown[0];
  return `Used in ${forms} across ${list}.`;
}

/** The card's second line: "PNG · used in 14 forms", "Theme · 31 forms",
 * "Template · 18 uses". */
export function itemMeta(item: KitItem): string {
  if (item.kind === "file") {
    const type = item.file.mimeType.replace("image/", "").replace("jpeg", "jpg");
    const size =
      item.file.width && item.file.height
        ? ` · ${item.file.width} × ${item.file.height}`
        : "";
    return item.usage.forms
      ? `${type.toUpperCase()} · used in ${item.usage.forms} form${item.usage.forms === 1 ? "" : "s"}`
      : `${type.toUpperCase()}${size}`;
  }
  if (item.kind === "theme") {
    return `Theme · ${item.usage.forms} form${item.usage.forms === 1 ? "" : "s"}`;
  }
  return `Template · ${item.usage.forms} use${item.usage.forms === 1 ? "" : "s"}`;
}

/** A first guess at what an uploaded picture is: small and squarish is a
 * favicon, wide photos are backgrounds, the rest logos. */
export function guessMediaKind(
  mimeType: string,
  width: number | null,
  height: number | null,
): MediaKind {
  if (width && height) {
    if (width <= 512 && Math.abs(width - height) <= width * 0.1) return "favicon";
    if (mimeType === "image/jpeg" && width >= 1200) return "background";
  }
  return "logo";
}

/** The name a file is shown under: its filename without the extension. */
export function fileTitle(filename: string): string {
  const base = filename.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " ");
  const clean = base.replace(/\s+/g, " ").trim().slice(0, 80);
  return clean || "Picture";
}
