
import {
  DEFAULT_FILTER_SETTINGS,
  FILTER_SETTINGS_KEY,
  getFilterSite,
  normalizeFilterSettings
} from "../settings"
import type { FilterSettings } from "../settings"
import {
  ANALYZE_MESSAGE_TYPE,
  isSupportedImageUrl,
  normalizeSafeHttpUrl
} from "../analysis-api"
import type {
  AnalyzeMessageRequest,
  AnalyzeMessageReply,
  AnalyzeResponse,
  FactCheckClaim,
  FactCheckReport,
  FactCheckStatus
} from "../analysis-api"

export const config = {
  matches: ["http://*/*", "https://*/*"],
  all_frames: false
}

const PURPLE = "#7655E8"
const HOST_ATTR = "data-larpcheck-host"
const PAGE_HOST_ID = "larpcheck-page-widget"
const POST_FILTER_ATTR = "data-larpcheck-filter"

type Mode = "social" | "page" | "disabled"

type Finding = {
  title: string
  detail: string
  severity: "low" | "medium" | "high"
  probability?: number
  chartLabel?: string
}

type AnalysisResult = {
  verdict: string
  score: number | null
  summary: string
  findings: Finding[]
  factCheck: FactCheckReport | null
  disclaimer: string
  classification: {
    aiGenerated: boolean
    fake: boolean
  }
  heatmapBase64: string | null
}

type PostAnalysisState = {
  classification: AnalysisResult["classification"] | null
  fingerprint: string | null
}

type ImageEvidence = {
  src: string
  alt: string
}

const SHIELD = `
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/>
  <path d="m9 12 2 2 4-4"/>
</svg>
`

// ============================================
// SHARED STYLES
// ============================================

const BASE_CSS = `
:host {
  all: initial;
  font-family: Inter, Arial, sans-serif;
  color: #000;
  color-scheme: light;
}

* {
  box-sizing: border-box;
}

button {
  font: inherit;
}

.lc-trigger {
  width: 34px;
  height: 34px;
  border: 1px solid #e6e0ff;
  border-radius: 11px;
  background: #fff;
  color: ${PURPLE};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 2px 8px #281e5a1a;
}

.lc-trigger:hover {
  background: #f7f4ff;
}

.lc-trigger svg,
.lc-brand svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.lc-card {
  width: 400px;
  max-width: calc(100vw - 24px);
  background: #fff;
  border: 1px solid #e8e7ee;
  border-radius: 16px;
  padding: 16px;
  box-shadow: 0 14px 45px #1414282b;
  color: #000;
}

.lc-card[hidden] {
  display: none !important;
}

.lc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.lc-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 750;
}

.lc-brand svg {
  color: ${PURPLE};
}

.lc-close {
  border: 0;
  background: transparent;
  color: #111;
  font-size: 23px;
  cursor: pointer;
}

.lc-kicker {
  font-size: 11px;
  color: #333;
  letter-spacing: .06em;
  font-weight: 700;
}

.lc-status {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  padding: 7px 10px;
  font-size: 11px;
  font-weight: 750;
  background: #f2efff;
  color: ${PURPLE};
}

.lc-status.high {
  background: #fff0f1;
  color: #c93850;
}

.lc-status.medium {
  background: #fff5e8;
  color: #a65d0b;
}

.lc-status.low {
  background: #eaf8ef;
  color: #187943;
}

.lc-summary {
  font-size: 13px;
  line-height: 1.55;
  color: #222;
  margin: 8px 0 0;
}

.lc-score-row {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 17px;
}

.lc-score {
  width: 68px;
  height: 68px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 19px;
  font-weight: 750;
  background:
    radial-gradient(closest-side, #fff 78%, transparent 80%),
    conic-gradient(${PURPLE} var(--score-progress, 0%), #eee9ff 0);
}

.lc-score small {
  font-size: 11px;
  color: #333;
}

.lc-score-title {
  font-size: 14px;
  font-weight: 750;
}

.lc-muted {
  font-size: 12px;
  color: #333;
  margin-top: 4px;
}

.lc-divider {
  height: 1px;
  background: #eeeef2;
  margin: 16px 0;
}

.lc-section {
  font-size: 13px;
  font-weight: 750;
}

.lc-chart-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 9px;
}

.lc-chart-item {
  display: grid;
  justify-items: center;
  gap: 5px;
  min-width: 0;
  text-align: center;
}

.lc-chart-ring {
  width: 58px;
  height: 58px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background:
    radial-gradient(closest-side, #fff 78%, transparent 80%),
    conic-gradient(var(--chart-color) var(--chart-progress), #eceaf1 0);
}

.lc-chart-ring span {
  font-size: 12px;
  font-weight: 750;
  color: #111;
}

.lc-chart-label {
  font-size: 11px;
  font-weight: 650;
  line-height: 1.2;
  color: #333;
}

.lc-image-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(64px, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.lc-image-item {
  min-width: 0;
}

.lc-image-preview {
  display: block;
  width: 100%;
  height: 60px;
  border: 1px solid #e7e4ef;
  border-radius: 8px;
  background: #f7f7f7;
  object-fit: cover;
}

.lc-image-caption {
  overflow: hidden;
  margin-top: 4px;
  color: #333;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lc-heatmap {
  margin-top: 10px;
}

.lc-heatmap-preview {
  display: block;
  width: 100%;
  max-height: 180px;
  margin-top: 8px;
  border: 1px solid #e7e4ef;
  border-radius: 8px;
  object-fit: contain;
}

.lc-finding {
  padding: 10px 0;
  border-bottom: 1px solid #f0f0f3;
}

.lc-finding:last-child {
  border-bottom: 0;
}

.lc-finding-title {
  font-size: 12px;
  font-weight: 700;
}

.lc-finding-detail {
  font-size: 12px;
  color: #333;
  line-height: 1.45;
  margin-top: 4px;
}

.lc-fact-check-status {
  font-size: 12px;
  font-weight: 650;
  color: #333;
  margin-top: 6px;
}

.lc-fact-check-status.high {
  color: #c93850;
}

.lc-fact-check-status.medium {
  color: #a65d0b;
}

.lc-fact-check-status.low {
  color: #187943;
}

.lc-fact-check-list {
  display: grid;
  gap: 8px;
  margin-top: 9px;
}

.lc-fact-check-card {
  display: block;
  border: 1px solid #e7e4ef;
  border-radius: 10px;
  background: #faf9fd;
  padding: 10px 11px;
  color: inherit;
  text-decoration: none;
}

a.lc-fact-check-card:hover {
  border-color: #c9bef5;
  background: #f4f1fc;
}

a.lc-fact-check-card:focus-visible {
  outline: 2px solid ${PURPLE};
  outline-offset: 2px;
}

.lc-fact-check-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.lc-fact-check-publisher {
  font-size: 11px;
  font-weight: 700;
  color: #333;
}

.lc-fact-check-rating {
  display: inline-flex;
  align-items: center;
  border: 1px solid #ddd7f5;
  border-radius: 999px;
  background: #fff;
  color: #111;
  padding: 2px 7px;
  font-size: 10px;
  font-weight: 700;
}

.lc-fact-check-claim {
  font-size: 12px;
  line-height: 1.45;
  color: #111;
  margin-top: 6px;
}

.lc-fact-check-link {
  display: inline-block;
  margin-top: 6px;
  font-size: 11px;
  font-weight: 650;
  color: ${PURPLE};
  text-decoration: underline;
  text-underline-offset: 2px;
  word-break: break-word;
}

.lc-actions {
  display: flex;
  gap: 8px;
  margin-top: 15px;
}

.lc-primary {
  border: 0;
  border-radius: 9px;
  background: ${PURPLE};
  color: #fff;
  padding: 10px 13px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.lc-primary:disabled {
  cursor: progress;
  opacity: .7;
}

.lc-secondary {
  border: 1px solid #e7e4ef;
  border-radius: 9px;
  background: #fff;
  color: #111;
  padding: 9px 12px;
  font-size: 12px;
  cursor: pointer;
}

.lc-note {
  font-size: 11px;
  color: #333;
  line-height: 1.45;
  margin-top: 12px;
}
`

// ============================================
// PLATFORM DETECTION
// ============================================

function isHost(hosts: string[]): boolean {
  const hostname = location.hostname.toLowerCase()

  return hosts.some(
    (host) =>
      hostname === host ||
      hostname.endsWith(`.${host}`)
  )
}

function isSearchEngineResultsPage(): boolean {
  const hostname = location.hostname.toLowerCase()
  const pathname = location.pathname.toLowerCase()
  const params = new URLSearchParams(location.search)

  if (isHost(["search.brave.com"])) {
    return params.has("q")
  }

  if (/^(?:www\.)?google\.[a-z.]+$/.test(hostname)) {
    return pathname.startsWith("/search") && params.has("q")
  }

  if (isHost(["bing.com"])) {
    return pathname.startsWith("/search") && params.has("q")
  }

  if (isHost(["duckduckgo.com"])) {
    return (
      (pathname === "/" ||
        pathname.startsWith("/html") ||
        pathname.startsWith("/lite")) &&
      params.has("q")
    )
  }

  if (isHost(["search.yahoo.com"])) {
    return pathname.startsWith("/search") && params.has("p")
  }

  if (isHost(["ecosia.org"])) {
    return pathname.startsWith("/search") && params.has("q")
  }

  if (isHost(["startpage.com"])) {
    return pathname.startsWith("/sp/search") && params.has("query")
  }

  return false
}

function hasMountedIndicator(post: Element): boolean {
  return (
    Array.from(post.children).some((child) =>
      child.hasAttribute(HOST_ATTR)
    ) ||
    post.nextElementSibling?.hasAttribute(HOST_ATTR) === true
  )
}

function getMode(): Mode {
  if (
    isSearchEngineResultsPage() ||
    isHost([
      "youtube.com",
      "youtube-nocookie.com",
      "youtu.be",
      "chatgpt.com",
      "chat.openai.com",
      "github.com",
      "whatsapp.com",
      "meet.google.com",
      "console.cloud.google.com",
      "gemini.google.com",
      "aistudio.google.com",
      "claude.ai",
      "console.anthropic.com",
      "cursor.com",
      "windsurf.com",
      "codeium.com",
      "replit.com",
      "v0.dev",
      "bolt.new",
      "lovable.dev",
      "devin.ai",
      "sourcegraph.com",
      "tabnine.com",
      "copilot.microsoft.com",
      "coderabbit.ai",
      "vscode.dev",
      "vercel.com",
      "netlify.com",
      "render.com",
      "railway.com",
      "fly.io",
      "heroku.com",
      "cloudflare.com",
      "digitalocean.com",
      "aws.amazon.com",
      "azure.com",
      "gitlab.com",
      "bitbucket.org",
      "namecheap.com",
      "godaddy.com",
      "porkbun.com",
      "dynadot.com",
      "hover.com",
      "squarespace.com",
      "hostinger.com",
      "bluehost.com",
      "hostgator.com",
      "ionos.com"
    ])
  ) {
    return "disabled"
  }

  // X / Twitter
  if (isHost(["x.com", "twitter.com"])) {
    return "social"
  }

  // Reddit feed
  if (
    isHost(["reddit.com"]) &&
    !location.pathname.includes("/comments/")
  ) {
    return "social"
  }

  // Quora feed
  if (isHost(["quora.com"])) {
    return "social"
  }

  return "page"
}



function getSocialPostSelector(): string {
  if (isHost(["x.com", "twitter.com"])) {
    return [
      'div[role="article"][data-href*="/status/"]',
      'article[data-testid="tweet"]',
      'article[role="article"]'
    ].join(",")
  }

  if (isHost(["reddit.com"])) {
    return "shreddit-post, [data-testid='post-container']"
  }

  if (isHost(["quora.com"])) {
    return "div.puppeteer_test_tribe_post_item_feed_story"
  }

  return ""
}






function getQuoraPosts(): Element[] {
  const candidates = Array.from(
    document.querySelectorAll(
      "div.puppeteer_test_tribe_post_item_feed_story"
    )
  )

  const uniquePosts = new Set<Element>()

  for (const post of candidates) {
    // One indicator per post.
    if (hasMountedIndicator(post)) continue

    // Ignore invisible cards.
    const rect = post.getBoundingClientRect()

    if (rect.width === 0 || rect.height === 0) {
      continue
    }

    const hasText = (post.textContent || "").trim().length >= 40
    const hasMedia = post.querySelector("img, video, [role='img']")

    if (!hasText && !hasMedia) {
      continue
    }

    uniquePosts.add(post)
  }

  return Array.from(uniquePosts)
}



function getQuoraPostText(post: Element): string {
  const paragraphs = Array.from(
    post.querySelectorAll(".q-text p.q-text")
  )

  const text = paragraphs
    .map((paragraph) =>
      paragraph.textContent?.trim() || ""
    )
    .filter(Boolean)

  // Also collect meaningful image descriptions.
  const imageDescriptions = Array.from(
    post.querySelectorAll("img[alt]")
  )
    .map((image) => image.getAttribute("alt")?.trim() || "")
    .filter(Boolean)

  const extracted = [
    ...new Set([
      ...text,
      ...imageDescriptions
    ])
  ].join("\n")

  return extracted || extractText(post, 12000)
}



// ============================================
// DOCUMENT ROOT DETECTION
// ============================================

function getDocumentRoot(): Element {
  // GitHub README / rendered Markdown
  const githubMarkdown =
    document.querySelector(".markdown-body")

  if (
    githubMarkdown &&
    isHost(["github.com", "github.dev"])
  ) {
    return githubMarkdown
  }

  const candidates = [
    "main article",
    "article",
    "[role='main']",
    "main",
    "[itemprop='articleBody']",
    ".post-content",
    ".article-content",
    ".markdown-body",
    ".prose"
  ]

  for (const selector of candidates) {
    const found = Array.from(
      document.querySelectorAll(selector)
    ).find((element) => {
      const text = (element.textContent || "").trim()
      const rect = element.getBoundingClientRect()

      return (
        text.length > 250 &&
        rect.width > 0 &&
        rect.height > 0
      )
    })

    if (found) return found
  }

  return document.body
}

// ============================================
// CONTENT EXTRACTION
// ============================================

function extractText(
  root: Element,
  maxChars = 30000
): string {
  const clone = root.cloneNode(true) as Element

  clone.querySelectorAll(
    `script,style,noscript,button,nav,footer,header,[${HOST_ATTR}],#${PAGE_HOST_ID}`
  ).forEach((element) => element.remove())

  return (clone.textContent || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars)
}

function isPostMediaImage(image: HTMLImageElement): boolean {
  if (image.closest(`[${HOST_ATTR}]`)) return false

  const rect = image.getBoundingClientRect()
  const width = rect.width || image.naturalWidth
  const height = rect.height || image.naturalHeight

  return width >= 120 && height >= 120
}

function getPostImages(post: Element): ImageEvidence[] {
  const seen = new Set<string>()

  return Array.from(post.querySelectorAll("img"))
    .filter(isPostMediaImage)
    .map((image) => ({
      src: image.currentSrc || image.src,
      alt: image.alt.trim()
    }))
    .filter((image) => {
      if (!image.src || seen.has(image.src)) return false
      seen.add(image.src)
      return true
    })
}

function getAnalysisInput(post: Element, isQuora = false) {
    let content = isQuora
      ? getQuoraPostText(post)
      : extractText(post, 12000)
    const images = getPostImages(post)
    const imageDescriptions = images
      .map((image, index) =>
        image.alt ? `Image ${index + 1}: ${image.alt}` : ""
      )
      .filter(Boolean)
      .join(" ")

    if (imageDescriptions) {
      content = `${content} ${imageDescriptions}`.trim()
    }

    return { content, images }
}

function getContentFingerprint(
    content: string,
    images: ImageEvidence[]
): string {
    return JSON.stringify([
      content,
      images.map(({ src, alt }) => [src, alt])
    ])
}

function getPostFingerprint(post: Element, isQuora = false): string {
    const { content, images } = getAnalysisInput(post, isQuora)
    return getContentFingerprint(content, images)
}

function getPageAnalysisInput(root: Element) {
    const images = getPostImages(root)
    const text = extractText(root)
    const imageDescriptions = images
      .map((image, index) =>
        image.alt ? `Image ${index + 1}: ${image.alt}` : ""
      )
      .filter(Boolean)
      .join(" ")

    return {
      content: `${text} ${imageDescriptions}`.trim(),
      images
    }
}

function highlightPostImages(images: ImageEvidence[], post: Element) {
  const imageElements = Array.from(post.querySelectorAll("img"))
    .filter(isPostMediaImage)

  if (images.length > 0) {
    let style = document.getElementById("larpcheck-image-highlight-style")

    if (!style) {
      style = document.createElement("style")
      style.id = "larpcheck-image-highlight-style"
      style.textContent = `
        [data-larpcheck-image-highlight="true"] {
          outline: 3px solid ${PURPLE} !important;
          outline-offset: 2px !important;
        }
      `
      document.documentElement.appendChild(style)
    }

    imageElements.forEach((image) =>
      image.setAttribute("data-larpcheck-image-highlight", "true")
    )
  }
}

function renderImageEvidence(
  card: HTMLElement,
  images: ImageEvidence[]
) {
  const section =
    card.querySelector<HTMLElement>(".lc-image-evidence")!
  const count =
    card.querySelector<HTMLElement>(".lc-image-count")!
  const grid =
    card.querySelector<HTMLElement>(".lc-image-grid")!
  const more =
    card.querySelector<HTMLElement>(".lc-image-more")!

  section.hidden = images.length === 0
  count.textContent =
    `${images.length} image${images.length === 1 ? "" : "s"} highlighted for review.`
  grid.replaceChildren()

  images.slice(0, 4).forEach((image, index) => {
    const item = document.createElement("div")
    item.className = "lc-image-item"

    const preview = document.createElement("img")
    preview.className = "lc-image-preview"
    preview.src = image.src
    preview.alt = image.alt || `Post image ${index + 1}`
    preview.loading = "lazy"

    const caption = document.createElement("div")
    caption.className = "lc-image-caption"
    caption.textContent = image.alt || `Image ${index + 1}`

    item.append(preview, caption)
    grid.appendChild(item)
  })

  more.textContent =
    images.length > 4
      ? `And ${images.length - 4} more image${images.length === 5 ? "" : "s"}.`
      : ""
}

const MAX_IMAGES_PER_ANALYSIS = 4
const SHORT_CAPTION_FLAG =
  "Short caption (<20 words): AI-text signal excluded from overall score (low confidence)"

async function requestAnalysis(
  text: string,
  imageUrl?: string
): Promise<AnalyzeResponse> {
  const chromeApi = (globalThis as unknown as {
    chrome: {
      runtime: {
        sendMessage: <Request, Reply>(message: Request) => Promise<Reply>
      }
    }
  }).chrome

  const reply = await chromeApi.runtime.sendMessage<
    AnalyzeMessageRequest,
    AnalyzeMessageReply
  >({
    type: ANALYZE_MESSAGE_TYPE,
    text,
    imageUrl
  })

  if (reply.ok === false) {
    throw new Error(reply.error)
  }

  return reply.response
}

async function analyzeContent(
  text: string,
  images: ImageEvidence[]
): Promise<{ responses: AnalyzeResponse[]; skippedImages: number }> {
  const supportedImages = images.filter((image) =>
    isSupportedImageUrl(image.src)
  )
  const selectedImages = supportedImages.slice(0, MAX_IMAGES_PER_ANALYSIS)
  const skippedImages = images.length - selectedImages.length

  if (selectedImages.length === 0) {
    if (!text.trim()) {
      throw new Error(
        "No readable text or supported image was found for analysis."
      )
    }

    return {
      responses: [await requestAnalysis(text)],
      skippedImages
    }
  }

  const responses: AnalyzeResponse[] = []

  for (const [index, image] of selectedImages.entries()) {
    if (index > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 900))
    }

    responses.push(await requestAnalysis(text, image.src))
  }

  return {
    responses,
    skippedImages
  }
}

function getAnalysisResult(
  responses: AnalyzeResponse[],
  skippedImages: number
): AnalysisResult {
  const primary = responses.reduce((worst, response) =>
    response.authenticity_score < worst.authenticity_score
      ? response
      : worst
  )

  const textProbabilities = responses
    .map((response) => response.breakdown.text_misinfo_prob)
    .filter((probability): probability is number => probability !== null)
  const visualProbabilities = responses
    .map((response) => response.breakdown.visual_deepfake_prob)
    .filter((probability): probability is number => probability !== null)
  const mismatchProbabilities = responses
    .map((response) => response.breakdown.image_text_mismatch)
    .filter((probability): probability is number => probability !== null)
  const flags = Array.from(new Set(responses.flatMap((response) => response.flags)))
  const maxOf = (values: number[]) =>
    values.length > 0 ? Math.max(...values) : null
  const textProbability = maxOf(textProbabilities)
  const visualProbability = maxOf(visualProbabilities)
  const mismatchProbability = maxOf(mismatchProbabilities)
  const shortCaptionExcluded = responses.some((response) =>
    response.flags.includes(SHORT_CAPTION_FLAG)
  )

  const findings: Finding[] = []

  if (textProbability !== null) {
    findings.push({
      title: "AI-generated text probability",
      detail: `${Math.round(textProbability * 100)}%${
        shortCaptionExcluded
          ? " (a short-caption signal may be excluded from the overall score)"
          : ""
      }`,
      probability: textProbability,
      chartLabel: "AI text",
      severity:
        textProbability >= 0.65 && !shortCaptionExcluded ? "high" : "low"
    })
  }

  if (visualProbability !== null) {
    findings.push({
      title: "Visual manipulation probability",
      detail: `${Math.round(visualProbability * 100)}%`,
      probability: visualProbability,
      chartLabel: "Visual",
      severity: visualProbability >= 0.65 ? "high" : "low"
    })
  }

  if (mismatchProbability !== null) {
    findings.push({
      title: "Image and text mismatch",
      detail: `${Math.round(mismatchProbability * 100)}%`,
      probability: mismatchProbability,
      chartLabel: "Mismatch",
      severity:
        mismatchProbability >= 0.7
          ? "high"
          : mismatchProbability >= 0.6
            ? "medium"
            : "low"
    })
  }

  flags.forEach((flag) => {
    const lowerFlag = flag.toLowerCase()
    const severity: Finding["severity"] = lowerFlag.startsWith("provenance")
      ? "medium"
      : lowerFlag.includes("short caption")
        ? "low"
        : lowerFlag.includes("out-of-context") ||
            lowerFlag.includes("synthetic generation") ||
            lowerFlag.includes("high probability")
          ? "high"
          : "medium"

    findings.push({
      title: "Model flag",
      detail: flag,
      severity
    })
  })

  const provenanceReports = responses
    .map((response) => response.provenance)
    .filter((provenance) => provenance !== null)
  const provenanceDetails = Array.from(
    new Map(
      provenanceReports
        .filter((provenance) => provenance.status !== "none")
        .map((provenance) => [
          `${provenance.detail}:${provenance.signature_verified}`,
          {
            detail: `${provenance.detail} Signature verified: ${
              provenance.signature_verified ? "yes" : "no"
            }.`,
            verified: provenance.signature_verified
          }
        ])
    ).values()
  )

  provenanceDetails.forEach(({ detail, verified }) => {
    findings.push({
      title: verified
        ? "Verified provenance metadata"
        : "Unverified provenance metadata",
      detail,
      severity: verified ? "low" : "medium"
    })
  })

  if (skippedImages > 0) {
    findings.push({
      title: "Some images were not analyzed",
      detail: `${skippedImages} image${skippedImages === 1 ? " was" : "s were"} not submitted because the host is unsupported or the per-post request limit was reached.`,
      severity: "medium"
    })
  }

  if (findings.length === 0) {
    findings.push({
      title: "No warning signals returned",
      detail: "The analysis models did not return any warning flags for this content.",
      severity: "low"
    })
  }

  const aiGenerated = responses.some((response) => {
    const shortCaptionOnly = response.flags.includes(SHORT_CAPTION_FLAG)
    const aiText =
      !shortCaptionOnly &&
      response.breakdown.text_misinfo_prob !== null &&
      response.breakdown.text_misinfo_prob >= 0.65
    const aiMedia = response.flags.some((flag) =>
      flag.toLowerCase().includes("synthetic generation")
    )

    return aiText || aiMedia
  })
  const fake = responses.some((response) =>
    response.overall_verdict === "Likely Manipulated" ||
    (response.breakdown.image_text_mismatch !== null &&
      response.breakdown.image_text_mismatch >= 0.7) ||
    response.flags.some((flag) =>
      flag.toLowerCase().includes("out-of-context media") ||
      flag.toLowerCase().includes("synthetic generation")
    )
  )

  const analysisSummary = responses.length === 1
    ? "Analysis complete."
    : `${responses.length} media items analyzed.`

  const factCheckReports = responses
    .map((response) => response.fact_check)
    .filter((report): report is FactCheckReport => report !== null)

  const statusPriority: Record<FactCheckStatus, number> = {
    refuted: 5,
    disputed: 4,
    supported: 3,
    unverified: 2,
    skipped: 1
  }

  let mergedFactCheck: FactCheckReport | null = null
  if (factCheckReports.length > 0) {
    const primaryReport = factCheckReports.reduce((best, report) =>
      statusPriority[report.status] > statusPriority[best.status] ? report : best
    )
    const seenClaimKeys = new Set<string>()
    const mergedClaims: FactCheckClaim[] = []

    for (const report of factCheckReports) {
      for (const item of report.claims) {
        const firstUrl = item.sources[0]?.url ?? ""
        const key = `${item.claim.trim().toLowerCase()}|${firstUrl}`
        if (seenClaimKeys.has(key)) continue
        seenClaimKeys.add(key)
        mergedClaims.push(item)
      }
    }

    mergedFactCheck = {
      status: primaryReport.status,
      claims: mergedClaims,
      detail:
        primaryReport.detail ||
        factCheckReports.find((report) => Boolean(report.detail))?.detail ||
        null
    }
  }

  return {
    verdict: primary.overall_verdict,
    score: primary.authenticity_score,
    summary: analysisSummary,
    findings,
    factCheck: mergedFactCheck,
    disclaimer:
      "AI scores are model estimates, not definitive proof. Provenance markers are unverified unless the signature is verified.",
    classification: { aiGenerated, fake },
    heatmapBase64: primary.heatmap_base64
  }
}

let filterSettings: FilterSettings = DEFAULT_FILTER_SETTINGS
const postAnalysisStates = new Map<Element, PostAnalysisState>()
const analysisSequences = new WeakMap<Element, number>()
const activeAnalysisSequences = new WeakMap<Element, number>()
let postFilterStyle: HTMLStyleElement | null = null
let navigationSequence = 0

function nextAnalysisSequence(node: Element): number {
  const sequence = (analysisSequences.get(node) || 0) + 1
  analysisSequences.set(node, sequence)
  return sequence
}

function isCurrentAnalysis(
  node: Element,
  sequence: number,
  requestUrl: string,
  requestNavigationSequence: number,
  fingerprint: string,
  currentFingerprint: () => string
): boolean {
  return (
    node.isConnected &&
    location.href === requestUrl &&
    navigationSequence === requestNavigationSequence &&
    analysisSequences.get(node) === sequence &&
    currentFingerprint() === fingerprint
  )
}

function getPostAnalysisState(post: Element): PostAnalysisState {
  let state = postAnalysisStates.get(post)
  if (!state) {
    state = { classification: null, fingerprint: null }
    postAnalysisStates.set(post, state)
  }
  return state
}

function ensurePostFilterStyles() {
  if (postFilterStyle?.isConnected) return

  const style = document.createElement("style")
  style.textContent = `
    [${POST_FILTER_ATTR}="block"] {
      display: none !important;
    }

    [${POST_FILTER_ATTR}="blur"] > :not([${HOST_ATTR}]) {
      filter: blur(8px) !important;
    }

    [${POST_FILTER_ATTR}="blur-root"] {
      filter: blur(8px) !important;
    }
  `
  document.documentElement.appendChild(style)
  postFilterStyle = style
}

function updatePostFilter(post: Element) {
  const site = getFilterSite(location.hostname)
  const classification = postAnalysisStates.get(post)?.classification
  const shouldFilter =
    classification?.aiGenerated || classification?.fake

  if (
    !shouldFilter ||
    !site ||
    !filterSettings.sites[site] ||
    filterSettings.mode === "off"
  ) {
    post.removeAttribute(POST_FILTER_ATTR)
    return
  }

  ensurePostFilterStyles()
  const filterMode =
    filterSettings.mode === "blur" && site !== "x"
      ? "blur-root"
      : filterSettings.mode
  post.setAttribute(POST_FILTER_ATTR, filterMode)
}

function applyClassification(
  post: Element,
  classification: AnalysisResult["classification"],
  fingerprint: string
) {
  const state = getPostAnalysisState(post)
  state.classification = classification
  state.fingerprint = fingerprint
  updatePostFilter(post)
}

function clearPostClassification(post: Element) {
  const state = postAnalysisStates.get(post)
  if (state) {
    state.classification = null
    state.fingerprint = null
  }
  post.removeAttribute(POST_FILTER_ATTR)
}

function refreshClassifiedPosts() {
  const filteringEnabled =
    filterSettings.mode !== "off" &&
    Object.values(filterSettings.sites).some(Boolean)

  if (!filteringEnabled) {
    postFilterStyle?.remove()
    postFilterStyle = null
    for (const post of postAnalysisStates.keys()) {
      post.removeAttribute(POST_FILTER_ATTR)
    }
    return
  }

  ensurePostFilterStyles()
  for (const [post, state] of postAnalysisStates) {
    if (!post.isConnected) {
      nextAnalysisSequence(post)
      clearPostClassification(post)
      postAnalysisStates.delete(post)
      continue
    }

    if (
      state.classification &&
      state.fingerprint !== getPostFingerprint(post, isHost(["quora.com"]))
    ) {
      clearPostClassification(post)
      continue
    }

    updatePostFilter(post)
  }
}

function clearAllPostClassifications() {
  for (const post of postAnalysisStates.keys()) {
    nextAnalysisSequence(post)
    clearPostClassification(post)
  }
  postAnalysisStates.clear()
}

function refreshPostStatesForMutations(mutations: MutationRecord[]) {
  const removedPosts = new Set<Element>()
  const changedPosts = new Set<Element>()

  for (const mutation of mutations) {
    for (const removedNode of Array.from(mutation.removedNodes)) {
      for (const post of postAnalysisStates.keys()) {
        if (
          removedNode === post ||
          (removedNode instanceof Element && removedNode.contains(post))
        ) {
          removedPosts.add(post)
        }
      }
    }

    const target =
      mutation.target instanceof Element
        ? mutation.target
        : mutation.target.parentElement
    if (target) {
      for (const post of postAnalysisStates.keys()) {
        if (post === target || post.contains(target)) {
          changedPosts.add(post)
        }
      }
    }
  }

  for (const post of removedPosts) {
    nextAnalysisSequence(post)
    clearPostClassification(post)
    postAnalysisStates.delete(post)
    changedPosts.delete(post)
  }

  for (const post of changedPosts) {
    const state = postAnalysisStates.get(post)
    if (
      state?.classification &&
      state.fingerprint !== getPostFingerprint(post, isHost(["quora.com"]))
    ) {
      clearPostClassification(post)
    }
  }
}

function loadFilterSettings() {
  const chromeApi = (globalThis as unknown as {
    chrome: {
      storage: {
        local: {
          get: (
            key: string,
            callback: (stored: Record<string, unknown>) => void
          ) => void
        }
        onChanged: {
          addListener: (
            callback: (
              changes: Record<string, { newValue?: unknown }>,
              areaName: string
            ) => void
          ) => void
        }
      }
      runtime: {
        lastError?: { message?: string }
      }
    }
  }).chrome

  chromeApi.storage.local.get(FILTER_SETTINGS_KEY, (stored) => {
    const storageError = chromeApi.runtime.lastError

    if (storageError) {
      console.error(
        "[LarpCheck] Could not load filter preferences:",
        storageError.message
      )
      return
    }

    filterSettings = normalizeFilterSettings(stored[FILTER_SETTINGS_KEY])
    refreshClassifiedPosts()
  })

  chromeApi.storage.onChanged.addListener((changes, areaName) => {
    const changedSettings = changes[FILTER_SETTINGS_KEY]
    if (areaName !== "local" || !changedSettings) return

    filterSettings = normalizeFilterSettings(changedSettings.newValue)
    refreshClassifiedPosts()
  })
}

// ============================================
// SAFE HTML ESCAPING
// ============================================

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]!)
}

type ClaimReviewCard = {
  claim: string
  publisher: string | null
  rating: string | null
  title: string | null
  safeUrl: string | null
}

function getFactCheckStatusMeta(status: FactCheckStatus): {
  label: string
  tone: "" | "high" | "medium" | "low"
} {
  switch (status) {
    case "supported":
      return { label: "Supported by published reviews", tone: "low" }
    case "refuted":
      return { label: "Refuted by published reviews", tone: "high" }
    case "disputed":
      return { label: "Disputed across published reviews", tone: "medium" }
    case "skipped":
      return { label: "Fact-check skipped", tone: "" }
    case "unverified":
    default:
      return { label: "No conclusive fact-check found", tone: "" }
  }
}

function buildClaimReviewCards(claims: FactCheckClaim[]): ClaimReviewCard[] {
  const seen = new Set<string>()
  const cards: ClaimReviewCard[] = []

  for (const item of claims) {
    if (item.sources.length === 0) {
      const key = `${item.claim.trim().toLowerCase()}|`
      if (seen.has(key)) continue
      seen.add(key)
      cards.push({
        claim: item.claim,
        publisher: null,
        rating: item.verdict,
        title: null,
        safeUrl: null
      })
      continue
    }

    for (const source of item.sources) {
      const safeUrl = normalizeSafeHttpUrl(source.url)
      const key = `${item.claim.trim().toLowerCase()}|${safeUrl ?? source.title ?? source.publisher ?? ""}`
      if (seen.has(key)) continue
      seen.add(key)
      cards.push({
        claim: item.claim,
        publisher: source.publisher,
        rating: source.rating || item.verdict,
        title: source.title,
        safeUrl
      })
    }
  }

  return cards
}

function renderFactChecks(card: HTMLElement, factCheck: FactCheckReport | null) {
  const container = card.querySelector<HTMLElement>(".lc-fact-checks")
  if (!container) return

  if (!factCheck) {
    container.innerHTML = `<div class="lc-muted" style="margin-top:8px">No published ClaimReview matches found.</div>`
    return
  }

  const meta = getFactCheckStatusMeta(factCheck.status)
  const cards = buildClaimReviewCards(factCheck.claims)

  const headerParts = [
    `<div class="lc-fact-check-status ${meta.tone}">${escapeHtml(meta.label)}</div>`
  ]
  if (factCheck.detail) {
    headerParts.push(`<div class="lc-muted">${escapeHtml(factCheck.detail)}</div>`)
  }

  if (cards.length === 0) {
    headerParts.push(
      `<div class="lc-muted" style="margin-top:8px">No published ClaimReview matches found.</div>`
    )
    container.innerHTML = headerParts.join("")
    return
  }

  const cardsHtml = cards
    .map((entry) => {
      const metaParts: string[] = []
      if (entry.publisher || entry.rating) {
        metaParts.push(`<div class="lc-fact-check-meta">`)
        metaParts.push(
          entry.publisher
            ? `<span class="lc-fact-check-publisher">${escapeHtml(entry.publisher)}</span>`
            : `<span></span>`
        )
        if (entry.rating) {
          metaParts.push(
            `<span class="lc-fact-check-rating">${escapeHtml(entry.rating)}</span>`
          )
        }
        metaParts.push(`</div>`)
      }

      const bodyHtml = `
        ${metaParts.join("")}
        <div class="lc-fact-check-claim">${escapeHtml(entry.claim)}</div>
        ${
          entry.safeUrl
            ? `<span class="lc-fact-check-link">${escapeHtml(entry.title || entry.safeUrl)} ↗</span>`
            : entry.title
              ? `<div class="lc-muted">${escapeHtml(entry.title)}</div>`
              : ""
        }
      `

      if (entry.safeUrl) {
        return `<a class="lc-fact-check-card" href="${escapeHtml(entry.safeUrl)}" target="_blank" rel="noopener noreferrer">${bodyHtml}</a>`
      }
      return `<div class="lc-fact-check-card">${bodyHtml}</div>`
    })
    .join("")

  container.innerHTML = `${headerParts.join("")}<div class="lc-fact-check-list">${cardsHtml}</div>`
}

// ============================================
// RENDER ANALYSIS RESULT
// ============================================

function renderResult(
  card: HTMLElement,
  result: AnalysisResult
) {
  const status =
    card.querySelector<HTMLElement>(".lc-status")!

  status.textContent = result.verdict

  const severity = result.findings.some(
    (finding) => finding.severity === "high"
  )
    ? "high"
    : result.findings.some(
        (finding) => finding.severity === "medium"
      )
      ? "medium"
      : "low"

  status.className = `lc-status ${severity}`

  const scoreRow =
    card.querySelector<HTMLElement>(".lc-score-row")!

  scoreRow.innerHTML =
    result.score === null
      ? `
        <div class="lc-score" style="font-size:14px">—</div>
        <div>
          <div class="lc-score-title">Awaiting AI analysis</div>
          <div class="lc-muted">No score available yet</div>
        </div>
      `
      : `
        <div
          class="lc-score"
          role="img"
          aria-label="Authenticity score ${result.score} out of 100"
          style="--score-progress:${result.score}%"
        >
          ${result.score}<small>/100</small>
        </div>
        <div>
          <div class="lc-score-title">
            ${escapeHtml(result.verdict)}
          </div>
          <div class="lc-muted">Model assessment</div>
        </div>
      `

  card.querySelector<HTMLElement>(
    ".lc-summary"
  )!.textContent = result.summary

  const chartSection =
    card.querySelector<HTMLElement>(".lc-chart-section")
  const chartGrid =
    card.querySelector<HTMLElement>(".lc-chart-grid")
  const chartFindings = result.findings.filter(
    (finding): finding is Finding & { probability: number } =>
      typeof finding.probability === "number"
  )

  if (chartSection && chartGrid) {
    chartSection.hidden = chartFindings.length === 0
    chartGrid.innerHTML = chartFindings
      .map((finding) => {
        const percentage = Math.round(finding.probability * 100)
        const chartColor =
          finding.severity === "high"
            ? "#c93850"
            : finding.severity === "medium"
              ? "#a65d0b"
              : PURPLE

        return `
          <div class="lc-chart-item">
            <div
              class="lc-chart-ring"
              role="img"
              aria-label="${escapeHtml(finding.title)}: ${percentage}%"
              style="--chart-progress:${percentage}%;--chart-color:${chartColor}"
            >
              <span>${percentage}%</span>
            </div>
            <div class="lc-chart-label">${escapeHtml(finding.chartLabel || finding.title)}</div>
          </div>
        `
      })
      .join("")
  }

  const findings =
    card.querySelector<HTMLElement>(".lc-findings")!

  const additionalFindings = result.findings.filter(
    (finding) => finding.probability === undefined
  )

  findings.innerHTML = additionalFindings.length
    ? additionalFindings
    .map((finding) => `
      <div class="lc-finding">
        <div class="lc-finding-title">
          ${escapeHtml(finding.title)}
        </div>
        <div class="lc-finding-detail">
          ${escapeHtml(finding.detail)}
        </div>
      </div>
    `)
    .join("")
    : `<div class="lc-muted">No additional flags.</div>`

  renderFactChecks(card, result.factCheck)

  card.querySelector<HTMLElement>(
    ".lc-note"
  )!.textContent = result.disclaimer

  const heatmapSection =
    card.querySelector<HTMLElement>(".lc-heatmap")
  const heatmapImage =
    card.querySelector<HTMLImageElement>(".lc-heatmap-preview")

  if (heatmapSection && heatmapImage && result.heatmapBase64) {
    const dataUrlMatch = result.heatmapBase64.match(
      /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i
    )
    const isRawBase64 = /^[A-Za-z0-9+/=\s]+$/.test(result.heatmapBase64)

    if (dataUrlMatch || isRawBase64) {
      heatmapImage.src = dataUrlMatch
        ? result.heatmapBase64
        : `data:image/jpeg;base64,${result.heatmapBase64}`
      heatmapSection.hidden = false
    } else {
      heatmapImage.removeAttribute("src")
      heatmapSection.hidden = true
    }
  } else if (heatmapSection && heatmapImage) {
    heatmapImage.removeAttribute("src")
    heatmapSection.hidden = true
  }
}

function renderAnalysisLoading(card: HTMLElement, message: string) {
  const status = card.querySelector<HTMLElement>(".lc-status")!
  status.textContent = "Analyzing…"
  status.className = "lc-status"
  card.querySelector<HTMLElement>(".lc-summary")!.textContent = message
  card.querySelector<HTMLElement>(".lc-findings")!.textContent =
    "Waiting for the LarpWare response…"

  const heatmapSection =
    card.querySelector<HTMLElement>(".lc-heatmap")
  const heatmapImage =
    card.querySelector<HTMLImageElement>(".lc-heatmap-preview")
  if (heatmapSection && heatmapImage) {
    heatmapImage.removeAttribute("src")
    heatmapSection.hidden = true
  }

  const chartSection = card.querySelector<HTMLElement>(".lc-chart-section")
  const chartGrid = card.querySelector<HTMLElement>(".lc-chart-grid")
  if (chartSection && chartGrid) {
    chartSection.hidden = true
    chartGrid.replaceChildren()
  }

  const factChecks = card.querySelector<HTMLElement>(".lc-fact-checks")
  if (factChecks) {
    factChecks.innerHTML = `<div class="lc-muted" style="margin-top:8px">Checking published ClaimReview sources…</div>`
  }
}

function renderAnalysisError(card: HTMLElement, message: string) {
  const status = card.querySelector<HTMLElement>(".lc-status")!
  status.textContent = "Analysis failed"
  status.className = "lc-status high"
  card.querySelector<HTMLElement>(".lc-score-row")!.innerHTML = `
    <div class="lc-score" style="font-size:14px">—</div>
    <div>
      <div class="lc-score-title">No score available</div>
      <div class="lc-muted">Analysis did not complete</div>
    </div>
  `
  card.querySelector<HTMLElement>(".lc-summary")!.textContent =
    "LarpWare could not analyze this content."
  card.querySelector<HTMLElement>(".lc-findings")!.innerHTML = `
    <div class="lc-finding">
      <div class="lc-finding-title">Request error</div>
      <div class="lc-finding-detail">${escapeHtml(message)}</div>
    </div>
  `
  card.querySelector<HTMLElement>(".lc-note")!.textContent =
    "Check that the configured LarpWare API is reachable, then try again."

  const chartSection = card.querySelector<HTMLElement>(".lc-chart-section")
  const chartGrid = card.querySelector<HTMLElement>(".lc-chart-grid")
  if (chartSection && chartGrid) {
    chartSection.hidden = true
    chartGrid.replaceChildren()
  }

  const heatmapSection =
    card.querySelector<HTMLElement>(".lc-heatmap")
  const heatmapImage =
    card.querySelector<HTMLImageElement>(".lc-heatmap-preview")
  if (heatmapSection && heatmapImage) {
    heatmapImage.removeAttribute("src")
    heatmapSection.hidden = true
  }

  const factChecks = card.querySelector<HTMLElement>(".lc-fact-checks")
  if (factChecks) {
    factChecks.innerHTML = `<div class="lc-muted" style="margin-top:8px">Unavailable while analysis failed.</div>`
  }
}

// ============================================
// ANALYSIS CARD
// ============================================

function createAnalysisCard(title: string) {
  const host = document.createElement("div")

  host.setAttribute(HOST_ATTR, "true")

  host.style.cssText = `
    position: relative;
    display: block;
    width: 100%;
    z-index: 2;
    isolation: isolate;
  `

  const shadow = host.attachShadow({
    mode: "open"
  })

  shadow.innerHTML = `
    <style>
      ${BASE_CSS}

      .lc-popover-wrap {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        width: 100%;
      }

      .lc-card {
        position: static;
        margin-top: 8px;
      }
    </style>

    <div class="lc-popover-wrap">

      <button
        class="lc-trigger"
        aria-label="Open LarpCheck analysis"
        title="LarpCheck"
      >
        ${SHIELD}
      </button>

      <section
        class="lc-card"
        hidden
        role="dialog"
        aria-label="LarpCheck analysis"
      >

        <div class="lc-head">
          <div class="lc-brand">
            ${SHIELD}
            <span>LarpCheck</span>
          </div>

          <button
            class="lc-close"
            aria-label="Close"
          >×</button>
        </div>

        <div style="margin-top:16px">
          <span class="lc-status">Not analyzed</span>
        </div>

        <div class="lc-score-row">
          <div class="lc-score" style="font-size:14px">—</div>

          <div>
            <div class="lc-score-title">
              Ready to analyze
            </div>
            <div class="lc-muted">
              ${escapeHtml(title)}
            </div>
          </div>
        </div>

        <p class="lc-summary">
          Run an analysis to inspect this content.
        </p>

        <div class="lc-image-evidence" hidden>
          <div class="lc-divider"></div>
          <div class="lc-section">Images in this post</div>
          <div class="lc-muted lc-image-count"></div>
          <div class="lc-image-grid"></div>
          <div class="lc-muted lc-image-more"></div>
        </div>

        <div class="lc-chart-section" hidden>
          <div class="lc-section">Model Indicators</div>
          <div class="lc-chart-grid"></div>
        </div>

        <div class="lc-divider"></div>

        <div class="lc-fact-checks-section">
          <div class="lc-section">Published Fact-Checks (Google ClaimReview)</div>
          <div class="lc-fact-checks">
            <div class="lc-muted" style="margin-top:8px">
              Run an analysis to check published reviews.
            </div>
          </div>
        </div>

        <div class="lc-divider"></div>

        <div class="lc-section">
          Analysis findings
        </div>

        <div class="lc-findings">
          <div class="lc-muted" style="margin-top:10px">
            No findings yet.
          </div>
        </div>

        <div class="lc-heatmap" hidden>
          <div class="lc-section">Visual analysis heatmap</div>
          <img
            class="lc-heatmap-preview"
            alt="Visual analysis heatmap"
          />
        </div>

        <div class="lc-actions">
          <button class="lc-primary lc-analyze">
            Analyze content
          </button>
        </div>

        <p class="lc-note">
          Post text and supported images are sent to the configured LarpWare API when you analyze.
        </p>

      </section>
    </div>
  `

  const card =
    shadow.querySelector<HTMLElement>(".lc-card")!

  const trigger =
    shadow.querySelector<HTMLButtonElement>(".lc-trigger")!

  const closeButton =
    shadow.querySelector<HTMLButtonElement>(".lc-close")!

  const open = () => {
    card.hidden = false
    host.style.zIndex = "2147483646"
    window.requestAnimationFrame(() => {
      card.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "nearest"
      })
    })
  }

  const close = () => {
    card.hidden = true
    host.style.zIndex = "2"
  }

  trigger.addEventListener("click", (event) => {
    event.stopPropagation()

    if (card.hidden) {
      open()
    } else {
      close()
    }
  })

  closeButton.addEventListener("click", (event) => {
    event.stopPropagation()
    close()
  })

  return {
    host,
    card,
    open,
    close
  }
}

// ============================================
// SOCIAL MEDIA: INDIVIDUAL POST UI
// ============================================


function mountSocialPost(post: Element) {
  if (hasMountedIndicator(post)) return

  const isQuora = isHost(["quora.com"])
  const isX = isHost(["x.com", "twitter.com"])

  const title = isQuora
    ? "Quora post"
    : isX
      ? "Social post"
      : "Reddit post"

  const ui = createAnalysisCard(title)

  // Add a marker to the extension's own UI.
  ui.host.setAttribute("data-larpcheck-host", "true")

  const analyzeButton =
    ui.card.querySelector<HTMLButtonElement>(
      ".lc-analyze"
    )!

  const updatePostImages = () => {
    const images = getPostImages(post)
    highlightPostImages(images, post)
    renderImageEvidence(ui.card, images)
  }

  updatePostImages()
  post.addEventListener("load", (event) => {
    if (event.target instanceof HTMLImageElement) {
      updatePostImages()
    }
  }, true)

  const runAnalysis = async () => {
    getPostAnalysisState(post)
    const requestSequence = nextAnalysisSequence(post)
    activeAnalysisSequences.set(post, requestSequence)
    const requestUrl = location.href
    const requestNavigationSequence = navigationSequence
    clearPostClassification(post)

    const originalLabel = analyzeButton.textContent || "Analyze content"
    const { content, images } = getAnalysisInput(post, isQuora)
    const fingerprint = getContentFingerprint(content, images)
    const isCurrentRequest = () =>
      isCurrentAnalysis(
        post,
        requestSequence,
        requestUrl,
        requestNavigationSequence,
        fingerprint,
        () => getPostFingerprint(post, isQuora)
      )

    if (!content.trim() && images.length === 0) {
      activeAnalysisSequences.delete(post)
      renderAnalysisError(ui.card, "No readable post text or image was found.")
      ui.open()
      return
    }

    analyzeButton.disabled = true
    analyzeButton.textContent = "Analyzing…"
    renderAnalysisLoading(ui.card, "Sending post text and supported images to LarpWare.")
    ui.open()

    try {
      const { responses, skippedImages } = await analyzeContent(content, images)
      const result = getAnalysisResult(responses, skippedImages)
      if (!isCurrentRequest()) return

      renderResult(ui.card, result)
      updatePostImages()
      applyClassification(post, result.classification, fingerprint)
    } catch (error) {
      if (!isCurrentRequest()) return
      const detail = error instanceof Error ? error.message : String(error)
      console.error("[LarpCheck] Post analysis failed:", detail)
      renderAnalysisError(ui.card, detail)
    } finally {
      if (activeAnalysisSequences.get(post) === requestSequence) {
        activeAnalysisSequences.delete(post)
        analyzeButton.disabled = false
        analyzeButton.textContent = originalLabel
      }
    }
  }

  analyzeButton.addEventListener("click", (event) => {
    if (!event.isTrusted) return
    event.stopPropagation()
    void runAnalysis()
  })

  if (isX) {
    post.appendChild(ui.host)
  } else {
    post.insertAdjacentElement("afterend", ui.host)
  }

  console.log(
    `[LarpCheck] Mounted ${title}`
  )
}

// ============================================
// PAGE-LEVEL FLOATING WIDGET
// ============================================

function createPageWidget() {
  if (document.getElementById(PAGE_HOST_ID)) return

  const host = document.createElement("div")

  host.id = PAGE_HOST_ID

  host.style.cssText = `
    position: fixed;
    right: 22px;
    bottom: 22px;
    z-index: 2147483647;
    width: auto;
    height: auto;
  `

  const shadow = host.attachShadow({
    mode: "open"
  })

  shadow.innerHTML = `
    <style>
      ${BASE_CSS}

      .lc-fab {
        height: 46px;
        border: 0;
        border-radius: 999px;
        background: ${PURPLE};
        color: #fff;
        padding: 0 17px;
        display: flex;
        align-items: center;
        gap: 9px;
        font-size: 13px;
        font-weight: 750;
        box-shadow: 0 8px 28px #24144b38;
        cursor: pointer;
      }

      .lc-fab svg {
        width: 19px;
        height: 19px;
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      .lc-panel {
        position: absolute;
        right: 0;
        bottom: 58px;
        width: 420px;
        max-width: calc(100vw - 24px);
        max-height: calc(100vh - 90px);
        overflow-y: auto;
      }

      .lc-panel .lc-card {
        position: static;
        width: 100%;
        max-width: none;
      }

      .lc-panel[hidden] {
        display: none !important;
      }
    </style>

    <button class="lc-fab">
      ${SHIELD}
      <span>Check this page</span>
    </button>

    <div class="lc-panel" hidden>

      <section
        class="lc-card"
        role="dialog"
        aria-label="Page analysis"
      >

        <div class="lc-head">
          <div class="lc-brand">
            ${SHIELD}
            <span>LarpCheck</span>
          </div>

          <button
            class="lc-close"
            aria-label="Close"
          >×</button>
        </div>

        <div class="lc-kicker" style="margin-top:17px">
          FULL-PAGE ANALYSIS
        </div>

        <div style="margin-top:10px">
          <span class="lc-status">Ready to scan</span>
        </div>

        <div class="lc-score-row">
          <div class="lc-score" style="font-size:14px">—</div>

          <div>
            <div class="lc-score-title">
              This document
            </div>

            <div class="lc-muted">
              ${escapeHtml(document.title || location.hostname)}
            </div>
          </div>
        </div>

        <p class="lc-summary">
          Analyze the current article, README, documentation page or forum discussion as one document.
        </p>

        <div class="lc-image-evidence" hidden>
          <div class="lc-divider"></div>
          <div class="lc-section">Images in this page</div>
          <div class="lc-muted lc-image-count"></div>
          <div class="lc-image-grid"></div>
          <div class="lc-muted lc-image-more"></div>
        </div>

        <div class="lc-chart-section" hidden>
          <div class="lc-section">Model Indicators</div>
          <div class="lc-chart-grid"></div>
        </div>

        <div class="lc-divider"></div>

        <div class="lc-fact-checks-section">
          <div class="lc-section">Published Fact-Checks (Google ClaimReview)</div>
          <div class="lc-fact-checks">
            <div class="lc-muted" style="margin-top:8px">
              Run an analysis to check published reviews.
            </div>
          </div>
        </div>

        <div class="lc-divider"></div>

        <div class="lc-section">
          Page findings
        </div>

        <div class="lc-findings">
          <div class="lc-muted" style="margin-top:10px">
            No analysis has been run.
          </div>
        </div>

        <div class="lc-heatmap" hidden>
          <div class="lc-section">Visual analysis heatmap</div>
          <img
            class="lc-heatmap-preview"
            alt="Visual analysis heatmap"
          />
        </div>

        <div class="lc-actions">
          <button class="lc-primary lc-analyze">
            Analyze entire page
          </button>
        </div>

        <p class="lc-note">
          Page text and supported images are sent to the configured LarpWare API when you analyze.
        </p>

      </section>
    </div>
  `

  const panel =
    shadow.querySelector<HTMLElement>(".lc-panel")!

  const fab =
    shadow.querySelector<HTMLButtonElement>(".lc-fab")!

  const close =
    shadow.querySelector<HTMLButtonElement>(".lc-close")!

  const analyze =
    shadow.querySelector<HTMLButtonElement>(".lc-analyze")!

  const card =
    shadow.querySelector<HTMLElement>(".lc-card")!

  fab.addEventListener("click", () => {
    panel.hidden = !panel.hidden
  })

  close.addEventListener("click", () => {
    panel.hidden = true
  })

  const runAnalysis = async () => {
    const originalLabel = analyze.textContent || "Analyze entire page"
    const root = getDocumentRoot()
    const requestSequence = nextAnalysisSequence(root)
    activeAnalysisSequences.set(root, requestSequence)
    const requestUrl = location.href
    const requestNavigationSequence = navigationSequence
    const { content, images } = getPageAnalysisInput(root)
    const fingerprint = getContentFingerprint(content, images)
    const isCurrentRequest = () =>
      isCurrentAnalysis(
        root,
        requestSequence,
        requestUrl,
        requestNavigationSequence,
        fingerprint,
        () => {
          if (getDocumentRoot() !== root) return ""
          const currentInput = getPageAnalysisInput(root)
          return getContentFingerprint(currentInput.content, currentInput.images)
        }
      )

    highlightPostImages(images, root)
    renderImageEvidence(card, images)

    if (!content && images.length === 0) {
      activeAnalysisSequences.delete(root)
      renderAnalysisError(card, "No readable page text or supported image was found.")
      return
    }

    analyze.disabled = true
    analyze.textContent = "Analyzing…"
    renderAnalysisLoading(card, "Sending page text and supported images to LarpWare.")

    try {
      const { responses, skippedImages } = await analyzeContent(content, images)
      const result = getAnalysisResult(responses, skippedImages)
      if (!isCurrentRequest()) return

      renderResult(card, result)
    } catch (error) {
      if (!isCurrentRequest()) return
      const detail = error instanceof Error ? error.message : String(error)
      console.error("[LarpCheck] Page analysis failed:", detail)
      renderAnalysisError(card, detail)
    } finally {
      if (activeAnalysisSequences.get(root) === requestSequence) {
        activeAnalysisSequences.delete(root)
        analyze.disabled = false
        analyze.textContent = originalLabel
      }
    }
  }

  analyze.addEventListener("click", (event) => {
    if (!event.isTrusted) return
    event.stopPropagation()
    void runAnalysis()
  })

  document.documentElement.appendChild(host)

  console.log("[LarpCheck] Page widget mounted")
}

// ============================================
// DYNAMIC SCANNING
// ============================================

let scanQueued = false

function scheduleScan() {
  if (scanQueued) return

  scanQueued = true

  window.setTimeout(() => {
    scanQueued = false
    scan()
  }, 120)
}



function scan() {
  const mode = getMode()

  if (mode === "disabled") {
    document.getElementById(PAGE_HOST_ID)?.remove()
    document.querySelectorAll(`[${HOST_ATTR}]`).forEach((host) => host.remove())
    return
  }

  if (mode === "page") {
    createPageWidget()
    return
  }

  // Remove page-level widget on social platforms.
  document.getElementById(PAGE_HOST_ID)?.remove()

  let posts: Element[] = []

  if (isHost(["quora.com"])) {
    posts = getQuoraPosts()
  } else {
    posts = Array.from(
      document.querySelectorAll(
        getSocialPostSelector()
      )
    )
  }

  posts.forEach((post) => {
    if (!hasMountedIndicator(post)) {
      mountSocialPost(post)
    }
  })
}



// ============================================
// INITIALIZATION
// ============================================

loadFilterSettings()
scan()

const observer = new MutationObserver((mutations) => {
  refreshPostStatesForMutations(mutations)

  const addedElements = mutations.some((mutation) =>
    Array.from(mutation.addedNodes).some(
      (node) => node.nodeType === Node.ELEMENT_NODE
    )
  )

  if (addedElements) {
    scheduleScan()
  }
})

observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ["alt", "src"]
})

// Handle SPA navigation
let currentUrl = location.href

window.setInterval(() => {
  if (location.href !== currentUrl) {
    currentUrl = location.href
    navigationSequence += 1
    clearAllPostClassifications()
    document.getElementById(PAGE_HOST_ID)?.remove()
    document.querySelectorAll(`[${HOST_ATTR}]`).forEach((host) => host.remove())
    scheduleScan()
  }
}, 700)

console.log(
  `[LarpCheck] Initialized in ${getMode()} mode on ${location.hostname}`
)
