import {
  ANALYZE_MESSAGE_TYPE,
  getAnalysisApiBaseUrl,
  isSupportedImageUrl,
  parseAnalyzeResponse
} from "./analysis-api"
import type {
  AnalyzeMessageReply,
  AnalyzeMessageRequest
} from "./analysis-api"

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isAnalyzeRequest(value: unknown): value is AnalyzeMessageRequest {
  if (!isRecord(value) || value.type !== ANALYZE_MESSAGE_TYPE) return false

  const hasText = typeof value.text === "string" && value.text.trim().length > 0
  const hasImage = typeof value.imageUrl === "string" && value.imageUrl.length > 0

  return (
    (value.text === undefined || typeof value.text === "string") &&
    (value.imageUrl === undefined || typeof value.imageUrl === "string") &&
    (hasText || hasImage)
  )
}

function getImageFilename(contentType: string): string {
  const extensionByType: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
  }
  const extension = extensionByType[contentType]

  if (extension) return `larpcheck-image.${extension}`

  throw new Error(`Unsupported image format: ${contentType || "unknown"}.`)
}

async function fetchImage(imageUrl: string): Promise<File> {
  let url: URL

  try {
    url = new URL(imageUrl)
  } catch {
    throw new Error("The post contains an invalid image URL.")
  }

  if (
    !isSupportedImageUrl(url.href) ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new Error("This image host is not supported for analysis.")
  }

  const response = await fetch(url.href, {
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer"
  })

  if (!response.ok) {
    throw new Error(`Could not download the image (HTTP ${response.status}).`)
  }

  const contentType = (response.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase()

  if (!contentType.startsWith("image/")) {
    throw new Error("The post image URL did not return an image.")
  }

  const contentLength = Number(response.headers.get("content-length"))
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    throw new Error("The image exceeds the analysis API's 100 MB upload limit.")
  }

  const filename = getImageFilename(contentType)
  const blob = await response.blob()

  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error("The image exceeds the analysis API's 100 MB upload limit.")
  }

  return new File([blob], filename, { type: contentType })
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.detail === "string") {
      return body.detail
    }
  } catch {
    return response.statusText || "Request failed."
  }

  return response.statusText || "Request failed."
}

async function analyze(request: AnalyzeMessageRequest) {
  const form = new FormData()

  if (request.text?.trim()) {
    form.append("text", request.text.trim())
  }

  if (request.imageUrl) {
    const image = await fetchImage(request.imageUrl)
    form.append("file", image, image.name)
  }

  const response = await fetch(`${getAnalysisApiBaseUrl()}/api/analyze`, {
    method: "POST",
    body: form
  })

  if (!response.ok) {
    const detail = await readErrorDetail(response)
    throw new Error(`LarpWare API error (${response.status}): ${detail}`)
  }

  const payload: unknown = await response.json()
  return parseAnalyzeResponse(payload)
}

const chromeApi = (globalThis as unknown as {
  chrome: {
    runtime: {
      id: string
      onMessage: {
        addListener: (
          listener: (
            message: unknown,
            sender: { id?: string },
            sendResponse: (reply: AnalyzeMessageReply) => void
          ) => boolean
        ) => void
      }
    }
  }
}).chrome

chromeApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chromeApi.runtime.id || !isAnalyzeRequest(message)) {
    return false
  }

  void analyze(message).then(
    (response) => {
      const reply: AnalyzeMessageReply = { ok: true, response }
      sendResponse(reply)
    },
    (error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error)
      const reply: AnalyzeMessageReply = { ok: false, error: detail }
      sendResponse(reply)
    }
  )

  return true
})
