"use client";

import { useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { themeAssetUploadAction } from "@/app/(form)/forms/[id]/asset-actions";
import { registerUploadAction } from "@/app/(dashboard)/brand-kit/actions";
import { ChooseFromLibrary, useMediaLibrary } from "./media-library";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};
const ACCEPTED_TYPES = Object.keys(EXTENSIONS);
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

/** The file name at the end of a storage URL, without our upload prefix. */
function fileNameFrom(url: string): string {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
    return last || "image";
  } catch {
    return "image";
  }
}

/** Creator image upload (Part 4): a dashed "Upload …" button when empty,
 * a thumbnail row with a remove button when set. */
export function ImageUploadField({
  label,
  noun = "an image",
  meta,
  workspaceId,
  formId,
  value,
  onChange,
}: {
  label: string;
  /** "a logo", "an image" — reads "Upload a logo". */
  noun?: string;
  /** Second line of the filled row, e.g. "Top left, 32px tall". */
  meta?: string;
  workspaceId: string;
  formId: string;
  value: string | undefined;
  onChange: (url: string | undefined) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const library = useMediaLibrary();

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);

    // Client-side checks are UX only — nothing here is the security
    // boundary. The bucket is public-read but write access is scoped
    // by RLS to members of `workspaceId` (see storage_buckets
    // migration), and actual content-type sniffing for anything
    // privacy-sensitive happens server-side for respondent uploads;
    // this bucket only ever holds creator-supplied theme assets.
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Use a PNG, JPEG, WebP or GIF image.");
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setError("That image is over 5 MB. Try a smaller one.");
      return;
    }

    setUploading(true);
    try {
      // The server makes a one-time upload address (with this user's
      // rights); the file goes straight to storage with it.
      const target = await themeAssetUploadAction(workspaceId, formId, file.type).catch(
        () => null,
      );
      if (!target?.ok) {
        setError(target?.message ?? "The upload failed. Try again.");
        return;
      }
      const { error: uploadError } = await createClient()
        .storage.from("theme-assets")
        .uploadToSignedUrl(target.path, target.token, file, { contentType: file.type });

      if (uploadError) {
        console.error("Image upload failed", uploadError.message);
        setError("The upload failed. Try again.");
        return;
      }
      onChange(target.publicUrl);
      // In an agency's workspaces the picture joins the library too
      // (P1 spec 12); elsewhere this does nothing.
      if (library) void registerUploadAction(target.path, file.name).catch(() => {});
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="col-span-full flex flex-col gap-1.5">
      <span className="text-[13.5px] font-semibold">{label}</span>
      {value ? (
        <div className="border-ink flex items-center gap-2.5 rounded-[8px] border p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- external, variable-origin Supabase Storage URL */}
          <img
            src={value}
            alt=""
            className="bg-muted h-10 w-14 shrink-0 rounded-[5px] object-cover"
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <b className="truncate text-[13px]">{fileNameFrom(value)}</b>
            {meta && <span className="text-muted-foreground text-xs">{meta}</span>}
          </span>
          <button
            type="button"
            aria-label={`Remove ${label.toLowerCase()}`}
            onClick={() => onChange(undefined)}
            className="fc-focus hover:bg-hover-wash grid size-7 shrink-0 place-items-center rounded-sm"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      ) : (
        <label className="border-ink hover:bg-hover-wash focus-within:shadow-focus flex cursor-pointer items-center gap-3 rounded-[8px] border border-dashed p-3">
          {uploading ? (
            <span className="border-ink size-5 shrink-0 animate-spin rounded-full border-2 border-t-transparent" />
          ) : (
            <ImagePlus className="size-5 shrink-0" />
          )}
          <span className="flex flex-col">
            <b className="text-[13.5px]">{uploading ? "Uploading…" : `Upload ${noun}`}</b>
            <span className="text-muted-foreground text-xs">
              PNG, JPEG, WebP or GIF · up to 5 MB
            </span>
          </span>
          <input
            type="file"
            accept={ACCEPTED_TYPES.join(",")}
            className="sr-only"
            disabled={uploading}
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
        </label>
      )}
      {!value && library && (
        <ChooseFromLibrary noun={noun} onPick={(url) => onChange(url)} />
      )}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
