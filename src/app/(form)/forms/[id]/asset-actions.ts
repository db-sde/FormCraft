"use server";

import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/**
 * A one-time upload address for an image in the builder (theme-assets).
 * Made with the signed-in user's own client, so storage's row-level
 * security decides (editors of the workspace); the browser then uploads
 * to it without needing the session, whose cookie page scripts can't
 * read (QA FC17-19). The bucket itself refuses other types and anything
 * over 5 MB.
 */
export async function themeAssetUploadAction(
  workspaceId: string,
  formId: string,
  contentType: string,
): Promise<
  | { ok: true; path: string; token: string; publicUrl: string }
  | { ok: false; message: string }
> {
  const ext = EXTENSIONS[contentType];
  if (
    !ext ||
    !z.string().uuid().safeParse(workspaceId).success ||
    !z.string().uuid().safeParse(formId).success
  ) {
    return { ok: false, message: "Use a PNG, JPEG, WebP or GIF image." };
  }
  const supabase = await createServerSupabaseClient();
  // A random, plain-ASCII name: storage refuses keys with characters like
  // the "·" in a picture option's label (QA FC4-05).
  const path = `${workspaceId}/${formId}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await supabase.storage
    .from("theme-assets")
    .createSignedUploadUrl(path);
  if (error || !data) return { ok: false, message: "The upload failed. Try again." };
  const { data: url } = supabase.storage.from("theme-assets").getPublicUrl(path);
  return { ok: true, path, token: data.token, publicUrl: url.publicUrl };
}
