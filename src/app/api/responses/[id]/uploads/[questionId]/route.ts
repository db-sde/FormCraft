import { countryRefusal } from "@/domains/geo/server";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  recordUpload,
  prepareUpload,
  ResponseCompletedError,
  type PreparedUpload,
  ResponseNotFoundError,
  QuestionNotFoundError,
  UnsupportedFileTypeError,
  InfectedFileError,
  ScanUnavailableError,
  FileTooLargeError,
  StorageFullError,
} from "@/domains/uploads";
import { hitRateLimit } from "@/domains/abuse";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, getClientIp, writeDenied } from "../../../shared";

const idSchema = z.string().uuid();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> },
) {
  const { id, questionId } = await params;
  if (!idSchema.safeParse(id).success)
    return apiError("invalid_body", "Invalid response id.", 400);
  if (!questionId || questionId.length > 64) {
    return apiError("invalid_body", "Invalid question id.", 400);
  }

  const rateLimitKey = `uploads:${getClientIp(request)}:${id}`;
  const rateLimit = await hitRateLimit(
    createAdminClient(),
    rateLimitKey,
    30,
    10 * 60 * 1000,
  );
  if (!rateLimit.allowed) {
    return apiError("rate_limited", "Too many attempts. Please try again shortly.", 429);
  }

  // Decide everything that doesn't need the file first — including how
  // big it may be — so an oversized body is refused before it's read
  // into memory.
  const admin = createAdminClient();
  // Only the browser that started it may change it (QA FC4-14).
  const denied = await writeDenied(request, admin, id);
  if (denied) return denied;
  // Restrict by country (P3 spec 54).
  const refused = await countryRefusal(request, admin, { responseId: id });
  if (refused) return refused;
  let prepared: PreparedUpload;
  try {
    prepared = await prepareUpload(admin, id, questionId);
  } catch (error) {
    return uploadErrorResponse(error);
  }
  const declaredLength = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declaredLength) || declaredLength <= 0) {
    return apiError("length_required", "Content-Length is required.", 411);
  }
  // Multipart framing adds a little on top of the file itself.
  if (declaredLength > prepared.maxBytes + 64 * 1024) {
    return apiError(
      "too_large",
      `file exceeds the ${Math.floor(prepared.maxBytes / (1024 * 1024))}MB limit`,
      413,
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError("invalid_body", "Expected multipart/form-data.", 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return apiError("invalid_body", "Missing file.", 400);
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Said first, before size or type: an empty file has no type to sniff.
    if (bytes.length === 0) return apiError("empty", "This file is empty.", 400);
    const result = await recordUpload(
      admin,
      id,
      questionId,
      { bytes, originalFilename: file.name || "upload" },
      prepared,
    );
    return NextResponse.json({ uploadId: result.uploadId });
  } catch (error) {
    return uploadErrorResponse(error);
  }
}

function uploadErrorResponse(error: unknown) {
  if (error instanceof ResponseNotFoundError) {
    return apiError("not_found", "Response not found.", 404);
  }
  if (error instanceof ResponseCompletedError) {
    return apiError("already_submitted", "This response was already submitted.", 409);
  }
  if (error instanceof QuestionNotFoundError) {
    return apiError("invalid_body", "Invalid question for this form.", 400);
  }
  if (error instanceof UnsupportedFileTypeError) {
    return apiError("unsupported_type", "This file type isn't supported.", 400);
  }
  if (error instanceof InfectedFileError) {
    return apiError(
      "unsafe_file",
      "This file was flagged as unsafe and wasn't uploaded.",
      422,
    );
  }
  if (error instanceof ScanUnavailableError) {
    return apiError(
      "scan_unavailable",
      "The file couldn't be checked right now. Please try again.",
      503,
    );
  }
  if (error instanceof FileTooLargeError) {
    return apiError("too_large", error.message, 413);
  }
  if (error instanceof StorageFullError) {
    return apiError(
      "storage_full",
      "This form can't take more files right now. Your other answers are kept.",
      413,
    );
  }
  return apiError("unknown", "Upload failed. Please try again.", 500);
}
