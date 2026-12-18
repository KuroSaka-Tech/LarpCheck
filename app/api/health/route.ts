import { connection, NextResponse } from "next/server";

const HEALTH_TIMEOUT_MS = 5_000;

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

export async function GET() {
  // Prevent prerendering against an empty/offline LARPWARE_API_URL under cacheComponents.
  await connection();

  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      {
        status: "unconfigured",
        configured: false,
        detail: "LARPWARE_API_URL is not configured on the server.",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}/health`, {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          status: "degraded",
          configured: true,
          detail: `Upstream health check returned HTTP ${response.status}.`,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      return NextResponse.json(
        { ...body, configured: true },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { status: "ok", configured: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        status: "unreachable",
        configured: true,
        detail: "Could not reach the configured analysis backend.",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    clearTimeout(timer);
  }
}
