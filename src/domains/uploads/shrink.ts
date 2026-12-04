/**
 * "Shrink large photos" (question types §5): a phone photo over the
 * question's size limit is redrawn at most 3000 px on its longest side,
 * as a JPEG, before it's uploaded. Browser only. Returns null when the
 * file isn't a photo that can be shrunk, or it's still too big after.
 */
export const SHRINK_MAX_SIDE = 3000;

const SHRINKABLE = new Set(["image/jpeg", "image/png", "image/webp"]);

export function canShrink(type: string): boolean {
  return SHRINKABLE.has(type);
}

/** The size a picture is drawn at: the longest side at most `max`. */
export function shrunkSize(
  width: number,
  height: number,
  max = SHRINK_MAX_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export async function shrinkPhoto(file: File, maxBytes: number): Promise<File | null> {
  if (!canShrink(file.type) || typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = shrunkSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    for (const quality of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (blob && blob.size <= maxBytes) {
        const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
        return new File([blob], name, { type: "image/jpeg" });
      }
    }
    return null;
  } catch {
    return null;
  }
}
