import { NextResponse } from "next/server";
import { ALLOWED_MEDIA_MIME_TYPES } from "@/lib/larpware-api";
import {
  extractHtmlAssets,
  HTML_TIMEOUT_MS,
  MAX_HTML_BYTES,
  MAX_MEDIA_BYTES,
  safeFetchResource,
  UrlExtractError,
} from "@/lib/url-extract";

const ALLOWED_EXTRACT_CONTENT_TYPES = [
  "text/html",
  "application/xhtml+xml",
  ...ALLOWED_MEDIA_MIME_TYPES,
] as const;

export async function POST(request: Request) {
  let rawUrl = "";

  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "url" in body &&
      typeof (body as { url?: unknown }).url === "string"
    ) {
      rawUrl = (body as { url: string }).url;
    }
  } catch {
    return NextResponse.json(
      { detail: "Request body must be valid JSON with a url field." },
      { status: 400 },
    );
  }

  if (!rawUrl.trim()) {
    return NextResponse.json(
      { detail: "URL is required." },
      { status: 400 },
    );
  }

  try {
    const resource = await safeFetchResource(rawUrl, {
      maxBytes: MAX_HTML_BYTES,
      timeoutMs: HTML_TIMEOUT_MS,
      allowedContentTypes: ALLOWED_EXTRACT_CONTENT_TYPES,
      accept: "text/html,application/xhtml+xml,image/*,video/*;q=0.8,*/*;q=0.1",
      headerOnlyPrefixes: ALLOWED_MEDIA_MIME_TYPES,
      headerOnlyMaxBytes: MAX_MEDIA_BYTES,
    });

    if (
      resource.contentType.startsWith("image/") ||
      resource.contentType.startsWith("video/")
    ) {
      const kind = resource.contentType.startsWith("video/") ? "video" : "image";
      return NextResponse.json({
        pageUrl: resource.url,
        title: null,
        description: null,
        assets: [
          {
            url: resource.url,
            kind,
            label: kind === "video" ? "Direct video URL" : "Direct image URL",
            source: kind === "video" ? "video" : "img",
          },
        ],
      });
    }

    const html = resource.buffer.toString("utf-8");
    const extracted = extractHtmlAssets(html, resource.url);

    return NextResponse.json(extracted, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof UrlExtractError) {
      return NextResponse.json(
        { detail: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { detail: "Failed to extract assets from the provided URL." },
      { status: 502 },
    );
  }
}
