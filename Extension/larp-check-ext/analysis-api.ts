export const ANALYZE_MESSAGE_TYPE = "larpcheck:analyze"

const ALLOWED_IMAGE_HOSTS = [
  "twimg.com",
  "redd.it",
  "redditmedia.com",
  "quoracdn.net"
]

export function getAnalysisApiBaseUrl(): string {
  const configuredUrl = process.env.PLASMO_PUBLIC_ANALYSIS_API_BASE_URL?.trim()
  if (!configuredUrl) {
    throw new Error(
      "Missing PLASMO_PUBLIC_ANALYSIS_API_BASE_URL. Configure it in the extension's environment file."
    )
  }

  let normalizedUrl = configuredUrl
  let url: URL
  try {
    while (
      normalizedUrl.endsWith("?") ||
      normalizedUrl.endsWith("#")
    ) {
      const currentUrl = new URL(normalizedUrl)
      if (currentUrl.search || currentUrl.hash) break
      normalizedUrl = normalizedUrl.slice(0, -1)
    }

    url = new URL(normalizedUrl)
  } catch {
    throw new Error("PLASMO_PUBLIC_ANALYSIS_API_BASE_URL must be a valid URL.")
  }

  const isLoopbackHost = ["localhost", "127.0.0.1", "[::1]"].includes(
    url.hostname.toLowerCase()
  )

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol === "http:" && !isLoopbackHost)
  ) {
    throw new Error(
      "PLASMO_PUBLIC_ANALYSIS_API_BASE_URL must be HTTPS, or HTTP on localhost/127.0.0.1/[::1], without credentials, query, or fragment."
    )
  }

  return normalizedUrl.replace(/\/+$/, "")
}

export type MediaType = "text" | "image" | "video" | "multimodal"
export type Verdict = "Authentic" | "Suspicious" | "Likely Manipulated"
export type FactCheckStatus =
  | "supported"
  | "refuted"
  | "disputed"
  | "unverified"
  | "skipped"

export type FactCheckSource = {
  title: string | null
  url: string | null
  publisher: string | null
  rating: string | null
}

export type FactCheckClaim = {
  claim: string
  verdict: string | null
  sources: FactCheckSource[]
}

export type FactCheckReport = {
  status: FactCheckStatus
  claims: FactCheckClaim[]
  detail: string | null
}

export type ProvenanceReport = {
  status: string
  has_c2pa_container: boolean
  signature_verified: boolean
  markers: string[]
  containers: string[]
  detail: string
}

export type AnalyzeResponse = {
  media_type: MediaType
  overall_verdict: Verdict
  authenticity_score: number
  breakdown: {
    visual_deepfake_prob: number | null
    text_misinfo_prob: number | null
    image_text_mismatch: number | null
  }
  flags: string[]
  provenance: ProvenanceReport | null
  fact_check: FactCheckReport | null
  heatmap_base64: string | null
  frame_timeline: unknown[] | null
}

export type AnalyzeMessageRequest = {
  type: typeof ANALYZE_MESSAGE_TYPE
  text?: string
  imageUrl?: string
}

export type AnalyzeMessageReply =
  | { ok: true; response: AnalyzeResponse }
  | { ok: false; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
}

function isProbability(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1)
  )
}

function parseNullableString(value: unknown, name: string): string | null {
  if (typeof value === "string") return value
  if (value === null) return null
  throw new Error(`The analysis API returned an invalid ${name}.`)
}

function parseFrameTimeline(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value
  if (value === null) return null
  throw new Error("The analysis API returned an invalid frame timeline.")
}

function isMediaType(value: unknown): value is MediaType {
  return (
    value === "text" ||
    value === "image" ||
    value === "video" ||
    value === "multimodal"
  )
}

function isVerdict(value: unknown): value is Verdict {
  return (
    value === "Authentic" ||
    value === "Suspicious" ||
    value === "Likely Manipulated"
  )
}

function isFactCheckStatus(value: unknown): value is FactCheckStatus {
  return (
    value === "supported" ||
    value === "refuted" ||
    value === "disputed" ||
    value === "unverified" ||
    value === "skipped"
  )
}

export function normalizeSafeHttpUrl(
  raw: string | null | undefined
): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null
    }
    return parsed.href
  } catch {
    return null
  }
}

function parseFactCheckSource(value: unknown): FactCheckSource | null {
  if (!isRecord(value)) return null
  return {
    title: typeof value.title === "string" ? value.title : null,
    url: typeof value.url === "string" ? normalizeSafeHttpUrl(value.url) : null,
    publisher: typeof value.publisher === "string" ? value.publisher : null,
    rating: typeof value.rating === "string" ? value.rating : null
  }
}

function parseFactCheck(value: unknown): FactCheckReport | null {
  if (value === null || value === undefined) return null
  if (!isRecord(value) || !isFactCheckStatus(value.status)) {
    throw new Error("The analysis API returned an invalid fact-check report.")
  }

  const claims: FactCheckClaim[] = []
  if (Array.isArray(value.claims)) {
    for (const item of value.claims) {
      if (!isRecord(item) || typeof item.claim !== "string") continue
      const rawSources = Array.isArray(item.sources) ? item.sources : []
      const sources: FactCheckSource[] = []
      for (const source of rawSources) {
        const parsed = parseFactCheckSource(source)
        if (parsed) sources.push(parsed)
      }
      claims.push({
        claim: item.claim,
        verdict: typeof item.verdict === "string" ? item.verdict : null,
        sources
      })
    }
  }

  return {
    status: value.status,
    claims,
    detail: typeof value.detail === "string" ? value.detail : null
  }
}

export function isSupportedImageUrl(value: string): boolean {
  try {
    const url = new URL(value)
    const hostname = url.hostname.toLowerCase()

    return (
      url.protocol === "https:" &&
      ALLOWED_IMAGE_HOSTS.some(
        (host) => hostname === host || hostname.endsWith(`.${host}`)
      )
    )
  } catch {
    return false
  }
}

function parseProvenance(value: unknown): ProvenanceReport | null {
  if (value === null) return null
  if (!isRecord(value)) {
    throw new Error("The analysis API returned an invalid provenance report.")
  }

  if (
    typeof value.status !== "string" ||
    typeof value.has_c2pa_container !== "boolean" ||
    typeof value.signature_verified !== "boolean" ||
    !isStringArray(value.markers) ||
    !isStringArray(value.containers) ||
    typeof value.detail !== "string"
  ) {
    throw new Error("The analysis API returned an invalid provenance report.")
  }

  return {
    status: value.status,
    has_c2pa_container: value.has_c2pa_container,
    signature_verified: value.signature_verified,
    markers: value.markers,
    containers: value.containers,
    detail: value.detail
  }
}

export function parseAnalyzeResponse(value: unknown): AnalyzeResponse {
  if (!isRecord(value) || !isRecord(value.breakdown)) {
    throw new Error("The analysis API returned an invalid response.")
  }

  const { breakdown } = value
  const heatmapBase64 = parseNullableString(
    value.heatmap_base64,
    "heatmap"
  )
  const frameTimeline = parseFrameTimeline(value.frame_timeline)

  if (
    !isMediaType(value.media_type) ||
    !isVerdict(value.overall_verdict) ||
    typeof value.authenticity_score !== "number" ||
    !Number.isFinite(value.authenticity_score) ||
    value.authenticity_score < 0 ||
    value.authenticity_score > 100 ||
    !isProbability(breakdown.visual_deepfake_prob) ||
    !isProbability(breakdown.text_misinfo_prob) ||
    !isProbability(breakdown.image_text_mismatch) ||
    !isStringArray(value.flags)
  ) {
    throw new Error("The analysis API returned an invalid response.")
  }

  return {
    media_type: value.media_type,
    overall_verdict: value.overall_verdict,
    authenticity_score: value.authenticity_score,
    breakdown: {
      visual_deepfake_prob: breakdown.visual_deepfake_prob,
      text_misinfo_prob: breakdown.text_misinfo_prob,
      image_text_mismatch: breakdown.image_text_mismatch
    },
    flags: value.flags,
    provenance: parseProvenance(value.provenance),
    fact_check: parseFactCheck(value.fact_check),
    heatmap_base64: heatmapBase64,
    frame_timeline: frameTimeline
  }
}
