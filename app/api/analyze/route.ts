import { NextResponse } from "next/server";
import {
  ALLOWED_MEDIA_MIME_TYPES,
  MAX_TEXT_CHARS,
  MAX_UPLOAD_BYTES,
  validateUploadFile,
} from "@/lib/larpware-api";
import {
  MEDIA_TIMEOUT_MS,
  safeFetchResource,
  UrlExtractError,
} from "@/lib/url-extract";

const UPSTREAM_ANALYZE_TIMEOUT_MS = 60_000;
// Allow minor multipart boundary/form field overhead above the 100 MiB file cap.
const MAX_MULTIPART_ENVELOPE_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024;

function getBackendBaseUrl(): string | null {
  const raw = process.env.LARPWARE_API_URL?.trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return raw.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function extensionForMime(mime: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpeg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "video/x-matroska": "mkv",
    "video/x-msvideo": "avi",
  };
  return map[mime] ?? "bin";
}

function sanitizeErrorStatus(status: number): number {
  if (status >= 400 && status < 600) return status;
  return 502;
}

export async function POST(request: Request) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { detail: "LARPWARE_API_URL is not configured on the server." },
      { status: 503 },
    );
  }

  // Reject oversized bodies before buffering formData() into memory.
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_ENVELOPE_BYTES) {
      return NextResponse.json(
        { detail: "Upload exceeds the 100 MiB limit." },
        { status: 413 },
      );
    }
  }

  let incomingForm: FormData;
  try {
    incomingForm = await request.formData();
  } catch {
    return NextResponse.json(
      { detail: "Expected multipart/form-data payload." },
      { status: 400 },
    );
  }

  const rawText = incomingForm.get("text");
  const textValue = typeof rawText === "string" ? rawText : "";
  const hasText = textValue.trim().length > 0;
  if (hasText && textValue.length > MAX_TEXT_CHARS) {
    return NextResponse.json(
      { detail: `Text exceeds the ${MAX_TEXT_CHARS.toLocaleString()} character limit.` },
      { status: 400 },
    );
  }
  const rawFile = incomingForm.get("file");
  const rawAssetUrl = incomingForm.get("assetUrl");
  const assetUrl = typeof rawAssetUrl === "string" ? rawAssetUrl.trim() : "";

  const upstreamForm = new FormData();
  if (hasText) {
    // Preserve internal UTF-8 characters and newlines unchanged.
    upstreamForm.append("text", textValue);
  }

  let hasMedia = false;

  if (rawFile instanceof File && rawFile.size > 0) {
    const fileError = validateUploadFile(rawFile);
    if (fileError) {
      const status = rawFile.size > MAX_UPLOAD_BYTES ? 413 : 400;
      return NextResponse.json({ detail: fileError }, { status });
    }
    upstreamForm.append("file", rawFile, rawFile.name || "upload");
    hasMedia = true;
  } else if (assetUrl) {
    try {
      const fetched = await safeFetchResource(assetUrl, {
        maxBytes: MAX_UPLOAD_BYTES,
        timeoutMs: MEDIA_TIMEOUT_MS,
        allowedContentTypes: ALLOWED_MEDIA_MIME_TYPES,
        accept: ALLOWED_MEDIA_MIME_TYPES.join(","),
      });

      if (fetched.buffer.byteLength <= 0) {
        return NextResponse.json(
          { detail: "Selected asset returned an empty response." },
          { status: 400 },
        );
      }

      const ext = extensionForMime(fetched.contentType);
      const bytes = new Uint8Array(fetched.buffer);
      const assetFile = new File([bytes], `extracted-asset.${ext}`, {
        type: fetched.contentType,
      });
      upstreamForm.append("file", assetFile, assetFile.name);
      hasMedia = true;
    } catch (error) {
      if (error instanceof UrlExtractError) {
        return NextResponse.json(
          { detail: error.message },
          { status: error.status },
        );
      }
      return NextResponse.json(
        { detail: "Could not retrieve the selected remote asset." },
        { status: 502 },
      );
    }
  }

  if (!hasText && !hasMedia) {
    return NextResponse.json(
      { detail: "Provide a claim, file, or extracted asset URL." },
      { status: 400 },
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_ANALYZE_TIMEOUT_MS);

  try {
    // Never set Content-Type manually so fetch generates the multipart boundary.
    const response = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      body: upstreamForm,
      redirect: "error",
      signal: controller.signal,
    });

    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const status = sanitizeErrorStatus(response.status);
      const bodyObj =
        typeof payload === "object" && payload !== null && !Array.isArray(payload)
          ? (payload as Record<string, unknown>)
          : {};
      const detail =
        typeof bodyObj.detail === "string"
          ? bodyObj.detail
          : `Analysis request failed (HTTP ${status}).`;
      const out: Record<string, unknown> = { detail };
      if (status === 403 || bodyObj.blocked === true) {
        out.blocked = true;
      }
      if (typeof bodyObj.reference_id === "string") {
        out.reference_id = bodyObj.reference_id;
      }
      return NextResponse.json(out, { status });
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return NextResponse.json(
      {
        detail: timedOut
          ? "Analysis request timed out after 60 seconds."
          : "Could not reach the analysis service.",
      },
      { status: timedOut ? 504 : 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}
