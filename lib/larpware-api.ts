export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MiB
// Live backend accepted >50,000 chars without error; bound client/proxy input conservatively.
export const MAX_TEXT_CHARS = 50_000;

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/x-msvideo",
] as const;

export const ALLOWED_MEDIA_MIME_TYPES: readonly string[] = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  ...ALLOWED_VIDEO_MIME_TYPES,
];

export type MediaType = "text" | "image" | "video" | "multimodal";
export type Verdict = "Authentic" | "Suspicious" | "Likely Manipulated";
export type FactCheckStatus =
  | "supported"
  | "refuted"
  | "disputed"
  | "unverified"
  | "skipped";

export type FactCheckSource = {
  title: string | null;
  url: string | null;
  publisher: string | null;
  rating: string | null;
};

export type FactCheckClaim = {
  claim: string;
  verdict: string | null;
  sources: FactCheckSource[];
};

export type FactCheckReport = {
  status: FactCheckStatus;
  claims: FactCheckClaim[];
  detail: string | null;
};

export type ProvenanceReport = {
  status: string;
  signature_verified: boolean;
  has_c2pa_container?: boolean;
  markers?: string[];
  containers?: string[];
  detail?: string;
};

export type AnalyzeBreakdown = {
  visual_deepfake_prob: number | null;
  text_misinfo_prob: number | null;
  image_text_mismatch: number | null;
};

export type AnalyzeResponse = {
  media_type: MediaType | null;
  overall_verdict: Verdict;
  authenticity_score: number;
  breakdown: AnalyzeBreakdown;
  flags: string[];
  provenance: ProvenanceReport | null;
  fact_check: FactCheckReport | null;
  heatmap_base64: string | null;
  frame_timeline: unknown[] | null;
};

export type HealthResponse = {
  status: string;
  device?: string;
  models_loaded?: {
    vision?: boolean;
    text?: boolean;
    clip?: boolean;
  };
  security?: {
    ip_whitelist_enabled?: boolean;
    rate_limit_enabled?: boolean;
  };
  fact_check?: {
    enabled?: boolean;
    claim_review_configured?: boolean;
  };
  configured?: boolean;
  detail?: string;
};

export type ExtractedAsset = {
  url: string;
  kind: "image" | "video";
  label: string;
  source: "og" | "img" | "video";
};

export type ExtractResponse = {
  pageUrl: string;
  title: string | null;
  description: string | null;
  assets: ExtractedAsset[];
};

export class LarpwareApiError extends Error {
  status: number;
  blocked: boolean;
  referenceId: string | null;

  constructor(
    message: string,
    status: number,
    options?: { blocked?: boolean; referenceId?: string | null },
  ) {
    super(message);
    this.name = "LarpwareApiError";
    this.status = status;
    this.blocked = options?.blocked ?? status === 403;
    this.referenceId = options?.referenceId ?? null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNullableProbability(value: unknown): value is number | null {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1)
  );
}

function isMediaType(value: unknown): value is MediaType {
  return (
    value === "text" ||
    value === "image" ||
    value === "video" ||
    value === "multimodal"
  );
}

function isVerdict(value: unknown): value is Verdict {
  return (
    value === "Authentic" ||
    value === "Suspicious" ||
    value === "Likely Manipulated"
  );
}

function isFactCheckStatus(value: unknown): value is FactCheckStatus {
  return (
    value === "supported" ||
    value === "refuted" ||
    value === "disputed" ||
    value === "unverified" ||
    value === "skipped"
  );
}

export function normalizeSafeHttpUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

const DATA_IMAGE_PREFIX_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const RAW_BASE64_RE = /^[A-Za-z0-9+/=\s]+$/;

export function normalizeHeatmapDataUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const dataMatch = trimmed.match(DATA_IMAGE_PREFIX_RE);
  if (dataMatch) {
    const mime = dataMatch[1].toLowerCase() === "jpg" ? "jpeg" : dataMatch[1].toLowerCase();
    const payload = dataMatch[2].replace(/\s+/g, "");
    return payload.length >= 16 ? `data:image/${mime};base64,${payload}` : null;
  }

  if (trimmed.length >= 16 && RAW_BASE64_RE.test(trimmed)) {
    return `data:image/jpeg;base64,${trimmed.replace(/\s+/g, "")}`;
  }

  return null;
}

function parseProvenance(value: unknown): ProvenanceReport | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) {
    throw new Error("The analysis API returned an invalid provenance report.");
  }
  if (
    typeof value.status !== "string" ||
    typeof value.signature_verified !== "boolean"
  ) {
    throw new Error("The analysis API returned an invalid provenance report.");
  }

  const report: ProvenanceReport = {
    status: value.status,
    signature_verified: value.signature_verified,
  };

  if (typeof value.has_c2pa_container === "boolean") {
    report.has_c2pa_container = value.has_c2pa_container;
  }
  if (isStringArray(value.markers)) {
    report.markers = value.markers;
  }
  if (isStringArray(value.containers)) {
    report.containers = value.containers;
  }
  if (typeof value.detail === "string") {
    report.detail = value.detail;
  }

  return report;
}

function parseFactCheckSource(value: unknown): FactCheckSource | null {
  if (!isRecord(value)) return null;
  return {
    title: typeof value.title === "string" ? value.title : null,
    url: typeof value.url === "string" ? normalizeSafeHttpUrl(value.url) : null,
    publisher: typeof value.publisher === "string" ? value.publisher : null,
    rating: typeof value.rating === "string" ? value.rating : null,
  };
}

function parseFactCheck(value: unknown): FactCheckReport | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !isFactCheckStatus(value.status)) {
    throw new Error("The analysis API returned an invalid fact-check report.");
  }

  const claims: FactCheckClaim[] = [];
  if (Array.isArray(value.claims)) {
    for (const item of value.claims) {
      if (!isRecord(item) || typeof item.claim !== "string") continue;
      const rawSources = Array.isArray(item.sources) ? item.sources : [];
      const sources: FactCheckSource[] = [];
      for (const s of rawSources) {
        const parsed = parseFactCheckSource(s);
        if (parsed) sources.push(parsed);
      }
      claims.push({
        claim: item.claim,
        verdict: typeof item.verdict === "string" ? item.verdict : null,
        sources,
      });
    }
  }

  return {
    status: value.status,
    claims,
    detail: typeof value.detail === "string" ? value.detail : null,
  };
}

export function parseAnalyzeResponse(value: unknown): AnalyzeResponse {
  if (!isRecord(value) || !isRecord(value.breakdown)) {
    throw new Error("The analysis API returned an invalid response.");
  }

  const { breakdown } = value;

  if (
    !isVerdict(value.overall_verdict) ||
    typeof value.authenticity_score !== "number" ||
    !Number.isFinite(value.authenticity_score) ||
    value.authenticity_score < 0 ||
    value.authenticity_score > 100 ||
    !isNullableProbability(breakdown.visual_deepfake_prob) ||
    !isNullableProbability(breakdown.text_misinfo_prob) ||
    !isNullableProbability(breakdown.image_text_mismatch) ||
    !isStringArray(value.flags)
  ) {
    throw new Error("The analysis API returned an invalid response.");
  }

  let mediaType: MediaType | null = null;
  if (value.media_type !== undefined && value.media_type !== null) {
    if (!isMediaType(value.media_type)) {
      throw new Error("The analysis API returned an invalid media type.");
    }
    mediaType = value.media_type;
  }

  let heatmapBase64: string | null = null;
  if (value.heatmap_base64 !== undefined && value.heatmap_base64 !== null) {
    if (typeof value.heatmap_base64 !== "string") {
      throw new Error("The analysis API returned an invalid heatmap.");
    }
    heatmapBase64 = normalizeHeatmapDataUrl(value.heatmap_base64);
  }

  let frameTimeline: unknown[] | null = null;
  if (value.frame_timeline !== undefined && value.frame_timeline !== null) {
    if (!Array.isArray(value.frame_timeline)) {
      throw new Error("The analysis API returned an invalid frame timeline.");
    }
    frameTimeline = value.frame_timeline;
  }

  return {
    media_type: mediaType,
    overall_verdict: value.overall_verdict,
    authenticity_score: value.authenticity_score,
    breakdown: {
      visual_deepfake_prob: breakdown.visual_deepfake_prob ?? null,
      text_misinfo_prob: breakdown.text_misinfo_prob ?? null,
      image_text_mismatch: breakdown.image_text_mismatch ?? null,
    },
    flags: value.flags,
    provenance: parseProvenance(value.provenance),
    fact_check: parseFactCheck(value.fact_check),
    heatmap_base64: heatmapBase64,
    frame_timeline: frameTimeline,
  };
}

export function validateUploadFile(file: {
  size: number;
  type: string;
}): string | null {
  if (file.size <= 0) {
    return "Selected file is empty.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "File exceeds the 100 MiB upload limit.";
  }
  const mime = file.type.split(";")[0].trim().toLowerCase();
  if (!mime || !ALLOWED_MEDIA_MIME_TYPES.includes(mime)) {
    return "Unsupported file type. Upload a JPEG, PNG, WebP image or MP4, WebM, MOV, MKV, or AVI video.";
  }
  return null;
}

export function formatHttpErrorMessage(status: number, detail?: string): string {
  const cleanDetail = detail?.trim();
  if (status === 400) {
    return cleanDetail || "Input is empty or invalid.";
  }
  if (status === 403) {
    return cleanDetail || "Access from this device or IP is blocked.";
  }
  if (status === 405) {
    return cleanDetail || "Method not allowed.";
  }
  if (status === 413) {
    return cleanDetail || "Upload exceeds the 100 MiB limit.";
  }
  if (status === 415) {
    return cleanDetail || "Unsupported file format. Use JPG, PNG, WebP, MP4, MOV, WebM, MKV, or AVI.";
  }
  if (status === 429) {
    return cleanDetail || "Rate limit exceeded (30 requests per minute). Try again shortly.";
  }
  if (status >= 500) {
    return cleanDetail || "Analysis service encountered an error. Try again shortly.";
  }
  return cleanDetail || `Request failed (HTTP ${status}).`;
}

export function createLatestRequestController() {
  let activeController: AbortController | null = null;
  let seq = 0;

  return {
    next() {
      activeController?.abort();
      const controller = new AbortController();
      const id = ++seq;
      activeController = controller;
      return {
        signal: controller.signal,
        isLatest: () => id === seq,
        abort: () => controller.abort(),
      };
    },
    abort() {
      seq++;
      activeController?.abort();
      activeController = null;
    },
  };
}

async function readErrorBody(response: Response): Promise<{
  detail?: string;
  blocked?: boolean;
  referenceId?: string | null;
}> {
  try {
    const body: unknown = await response.json();
    if (!isRecord(body)) return {};
    return {
      detail: typeof body.detail === "string" ? body.detail : undefined,
      blocked: body.blocked === true ? true : undefined,
      referenceId:
        typeof body.reference_id === "string"
          ? body.reference_id
          : typeof body.referenceId === "string"
            ? body.referenceId
            : null,
    };
  } catch {
    return {};
  }
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/api/health", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new LarpwareApiError(
      formatHttpErrorMessage(
        response.status,
        isRecord(body) && typeof body.detail === "string" ? body.detail : undefined,
      ),
      response.status,
    );
  }
  return isRecord(body) && typeof body.status === "string"
    ? (body as HealthResponse)
    : { status: "unavailable" };
}

export async function extractUrlAssets(
  url: string,
  signal?: AbortSignal,
): Promise<ExtractResponse> {
  const response = await fetch("/api/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
    signal,
  });

  if (!response.ok) {
    const err = await readErrorBody(response);
    throw new LarpwareApiError(
      formatHttpErrorMessage(response.status, err.detail),
      response.status,
      { blocked: err.blocked, referenceId: err.referenceId },
    );
  }

  const body: unknown = await response.json();
  if (!isRecord(body) || typeof body.pageUrl !== "string" || !Array.isArray(body.assets)) {
    throw new LarpwareApiError("Extractor returned an invalid response.", 502);
  }

  return body as ExtractResponse;
}

export type AnalyzeInput = {
  text?: string;
  file?: File;
  assetUrl?: string;
  signal?: AbortSignal;
};

export async function analyzeContent(input: AnalyzeInput): Promise<AnalyzeResponse> {
  if (input.file) {
    const fileError = validateUploadFile(input.file);
    if (fileError) {
      throw new LarpwareApiError(fileError, 400);
    }
  }

  const form = new FormData();
  if (input.text !== undefined && input.text.trim().length > 0) {
    if (input.text.length > MAX_TEXT_CHARS) {
      throw new LarpwareApiError(
        `Text exceeds the ${MAX_TEXT_CHARS.toLocaleString()} character limit.`,
        400,
      );
    }
    // Preserve internal UTF-8 characters and newlines verbatim for multi-paragraph analysis.
    form.append("text", input.text);
  }
  if (input.file) {
    form.append("file", input.file, input.file.name);
  }
  if (input.assetUrl) {
    form.append("assetUrl", input.assetUrl);
  }

  // Never set Content-Type manually so the browser emits multipart/form-data boundary.
  const response = await fetch("/api/analyze", {
    method: "POST",
    body: form,
    signal: input.signal,
  });

  if (!response.ok) {
    const err = await readErrorBody(response);
    throw new LarpwareApiError(
      formatHttpErrorMessage(response.status, err.detail),
      response.status,
      { blocked: err.blocked, referenceId: err.referenceId },
    );
  }

  const payload: unknown = await response.json();
  return parseAnalyzeResponse(payload);
}
