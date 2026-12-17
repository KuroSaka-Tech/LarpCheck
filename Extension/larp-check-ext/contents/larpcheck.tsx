
export const config = {
  matches: ["http://*/*", "https://*/*"],
  all_frames: false
}

const PURPLE = "#7655E8"
const HOST_ATTR = "data-larpcheck-host"
const PAGE_HOST_ID = "larpcheck-page-widget"

type Mode = "social" | "page"

type Finding = {
  title: string
  detail: string
  severity: "low" | "medium" | "high"
}

type AnalysisResult = {
  verdict: string
  score: number | null
  summary: string
  findings: Finding[]
  disclaimer: string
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
  color: #171923;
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
  width: 340px;
  max-width: calc(100vw - 32px);
  background: #fff;
  border: 1px solid #e8e7ee;
  border-radius: 16px;
  padding: 18px;
  box-shadow: 0 14px 45px #1414282b;
  color: #171923;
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
  color: #777;
  font-size: 23px;
  cursor: pointer;
}

.lc-kicker {
  font-size: 10px;
  color: #999;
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
  color: #555;
  margin: 12px 0 0;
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
  border: 5px solid #eee9ff;
  border-top-color: ${PURPLE};
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 19px;
  font-weight: 750;
}

.lc-score small {
  font-size: 10px;
  color: #999;
}

.lc-score-title {
  font-size: 14px;
  font-weight: 750;
}

.lc-muted {
  font-size: 11px;
  color: #888;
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
  font-size: 11px;
  color: #777;
  line-height: 1.45;
  margin-top: 4px;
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

.lc-secondary {
  border: 1px solid #e7e4ef;
  border-radius: 9px;
  background: #fff;
  color: #555;
  padding: 9px 12px;
  font-size: 12px;
  cursor: pointer;
}

.lc-note {
  font-size: 10px;
  color: #999;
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

function hasMountedIndicator(post: Element): boolean {
  return (
    Array.from(post.children).some((child) =>
      child.hasAttribute(HOST_ATTR)
    ) ||
    post.nextElementSibling?.hasAttribute(HOST_ATTR) === true
  )
}

function getMode(): Mode {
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

// ============================================
// TEMPORARY DEMO ANALYSIS
// ============================================

// Replace this function with your teammate's API integration.
// This function DOES NOT detect fake content.

function analyzeWithDemo(text: string): AnalysisResult {
  const wordCount = text
    .split(/\s+/)
    .filter(Boolean).length

  return {
    verdict: "Analysis API not connected",
    score: null,

    summary: `The page content was collected (${wordCount.toLocaleString()} words). Connect the LarpCheck analysis API to receive a real authenticity assessment.`,

    findings: [
      {
        title: "Content captured",
        detail: "The frontend successfully extracted readable page content for analysis.",
        severity: "low"
      },
      {
        title: "Awaiting model response",
        detail: "No authenticity, misinformation or deepfake verdict has been generated yet.",
        severity: "medium"
      }
    ],

    disclaimer:
      "Frontend integration preview only. This is not a real fact-check or authenticity verdict."
  }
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
        <div class="lc-score">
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

  const findings =
    card.querySelector<HTMLElement>(".lc-findings")!

  findings.innerHTML = result.findings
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

  card.querySelector<HTMLElement>(
    ".lc-note"
  )!.textContent = result.disclaimer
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

        <div class="lc-divider"></div>

        <div class="lc-section">
          Analysis findings
        </div>

        <div class="lc-findings">
          <div class="lc-muted" style="margin-top:10px">
            No findings yet.
          </div>
        </div>

        <div class="lc-actions">
          <button class="lc-primary lc-analyze">
            Analyze content
          </button>
        </div>

        <p class="lc-note">
          Analysis will be provided by the LarpCheck AI service when connected.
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

  analyzeButton.addEventListener("click", (event) => {
    event.stopPropagation()
    let content = ""

    if (isQuora) {
      content = getQuoraPostText(post)
    } else {
      content = extractText(post, 12000)
    }

    if (!content.trim()) {
      console.warn(
        "[LarpCheck] No post content found."
      )
      return
    }

    // Temporary frontend demo.
    // Replace with your teammate's API integration.
    const result = analyzeWithDemo(content)

    renderResult(ui.card, result)

    ui.open()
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
        width: 365px;
        max-width: calc(100vw - 28px);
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

        <div class="lc-divider"></div>

        <div class="lc-section">
          Page findings
        </div>

        <div class="lc-findings">
          <div class="lc-muted" style="margin-top:10px">
            No analysis has been run.
          </div>
        </div>

        <div class="lc-actions">
          <button class="lc-primary lc-analyze">
            Analyze entire page
          </button>
        </div>

        <p class="lc-note">
          The frontend preview does not determine whether claims are true or false. A connected analysis service is required.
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

  analyze.addEventListener("click", () => {
    const root = getDocumentRoot()

    const content = extractText(root)

    const result = analyzeWithDemo(content)

    renderResult(card, result)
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

scan()

const observer = new MutationObserver((mutations) => {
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
  subtree: true
})

// Handle SPA navigation
let currentUrl = location.href

window.setInterval(() => {
  if (location.href !== currentUrl) {
    currentUrl = location.href
    scheduleScan()
  }
}, 700)

console.log(
  `[LarpCheck] Initialized in ${getMode()} mode on ${location.hostname}`
)
