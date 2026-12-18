import assert from "node:assert/strict";
import {
  checkHeaderOnlyMedia,
  extractHtmlAssets,
  isBlockedIp,
  MAX_MEDIA_BYTES,
  resolveAndValidateHost,
  UrlExtractError,
  validateExternalUrl,
} from "../lib/url-extract.ts";
import {
  normalizeHeatmapDataUrl,
  normalizeSafeHttpUrl,
  parseAnalyzeResponse,
  validateUploadFile,
} from "../lib/larpware-api.ts";

let passed = 0;

function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function checkAsync(name, fn) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

const blockedUrls = [
  "http://127.0.0.1",
  "http://localhost",
  "http://2130706433",
  "http://0x7f000001",
  "http://169.254.169.254",
  "http://10.0.0.1",
  "http://100.64.0.1",
  "http://[::1]",
  "http://[::ffff:127.0.0.1]",
  "http://[::ffff:a9fe:a9fe]",
  "http://user:pass@example.com",
  "file:///etc/passwd",
  "javascript:alert(1)",
];

for (const badUrl of blockedUrls) {
  check(`blocks ${badUrl}`, () => {
    assert.throws(
      () => validateExternalUrl(badUrl),
      (err) => err instanceof UrlExtractError && err.status === 400,
      `Expected ${badUrl} to be blocked`,
    );
  });
}

check("blocks IP ranges directly", () => {
  assert.equal(isBlockedIp("127.0.0.1"), true);
  assert.equal(isBlockedIp("172.16.5.4"), true);
  assert.equal(isBlockedIp("192.168.1.1"), true);
  assert.equal(isBlockedIp("100.64.0.1"), true);
  assert.equal(isBlockedIp("fe80::1"), true);
  assert.equal(isBlockedIp("fc00::1"), true);
  assert.equal(isBlockedIp("ff02::1"), true);
  assert.equal(isBlockedIp("::ffff:a9fe:a9fe"), true);
  assert.equal(isBlockedIp("93.184.216.34"), false);
  assert.equal(isBlockedIp("2606:2800:220:1:248:1893:25c8:1946"), false);
});

check("allows valid public https URL", () => {
  const parsed = validateExternalUrl("https://example.com/article?id=42");
  assert.equal(parsed.protocol, "https:");
  assert.equal(parsed.hostname, "example.com");
});

await checkAsync("blocks domain resolving to private IP", async () => {
  await assert.rejects(
    () =>
      resolveAndValidateHost("https://rebind.example", async () => [
        { address: "10.0.0.5", family: 4 },
      ]),
    (err) => err instanceof UrlExtractError && err.status === 400,
  );
});

await checkAsync("allows domain resolving to public IP", async () => {
  const res = await resolveAndValidateHost("https://example.com", async () => [
    { address: "93.184.216.34", family: 4 },
  ]);
  assert.equal(res.address.address, "93.184.216.34");
});

check("extractHtmlAssets parses safe OG/img/video and drops javascript:", () => {
  const html = `
    <html>
      <head>
        <title>Sample Report</title>
        <meta name="description" content="Verification test page" />
        <meta property="og:image" content="/hero.jpg" />
      </head>
      <body>
        <img src="https://cdn.example.com/a.png" alt="Photo A" />
        <img src="javascript:alert(1)" alt="Bad" />
        <video src="/clip.mp4" poster="/poster.webp"></video>
      </body>
    </html>
  `;
  const extracted = extractHtmlAssets(html, "https://example.com/story");
  assert.equal(extracted.title, "Sample Report");
  assert.equal(extracted.description, "Verification test page");
  assert.equal(extracted.assets.length, 4);
  assert.equal(extracted.assets[0].url, "https://example.com/hero.jpg");
  assert.equal(extracted.assets[1].url, "https://cdn.example.com/a.png");
  assert.equal(extracted.assets[2].url, "https://example.com/clip.mp4");
  assert.equal(extracted.assets[3].url, "https://example.com/poster.webp");
});

check("parseAnalyzeResponse accepts payload without fact_check", () => {
  const parsed = parseAnalyzeResponse({
    media_type: "image",
    overall_verdict: "Authentic",
    authenticity_score: 91,
    breakdown: {
      visual_deepfake_prob: 0.08,
      text_misinfo_prob: null,
      image_text_mismatch: null,
    },
    flags: [],
    provenance: { status: "verified", signature_verified: true },
    heatmap_base64: null,
    frame_timeline: null,
  });
  assert.equal(parsed.authenticity_score, 91);
  assert.equal(parsed.fact_check, null);
  assert.equal(parsed.provenance?.signature_verified, true);
});

check("parseAnalyzeResponse accepts payload with fact_check and drops bad source URLs", () => {
  const parsed = parseAnalyzeResponse({
    overall_verdict: "Suspicious",
    authenticity_score: 69,
    breakdown: {
      visual_deepfake_prob: null,
      text_misinfo_prob: 0.62,
      image_text_mismatch: null,
    },
    flags: ["Claim matched prior fact-check"],
    provenance: null,
    fact_check: {
      status: "refuted",
      claims: [
        {
          claim: "5G mobile networks cause COVID-19",
          verdict: "False",
          sources: [
            {
              title: "Fact check",
              url: "https://example.org/check",
              publisher: "Example Check",
              rating: "False",
            },
            {
              title: "Bad link",
              url: "javascript:alert(1)",
              publisher: "Bad",
              rating: "False",
            },
          ],
        },
      ],
      detail: "Matched 1 ClaimReview entry.",
    },
    heatmap_base64: null,
    frame_timeline: null,
  });
  assert.equal(parsed.fact_check?.status, "refuted");
  assert.equal(parsed.fact_check?.claims[0].sources[0].url, "https://example.org/check");
  assert.equal(parsed.fact_check?.claims[0].sources[1].url, null);
});

check("parseAnalyzeResponse rejects malformed payloads", () => {
  assert.throws(() => parseAnalyzeResponse({ overall_verdict: "Fake" }));
  assert.throws(() =>
    parseAnalyzeResponse({
      overall_verdict: "Authentic",
      authenticity_score: 120,
      breakdown: {
        visual_deepfake_prob: 0,
        text_misinfo_prob: 0,
        image_text_mismatch: 0,
      },
      flags: [],
      provenance: null,
    }),
  );
});

check("header-only media short-circuit validates MIME and 100 MiB cap", () => {
  const allowed = ["image/jpeg", "image/png", "video/mp4"];
  assert.deepEqual(
    checkHeaderOnlyMedia("image/png", String(20 * 1024 * 1024), MAX_MEDIA_BYTES, allowed),
    { isMedia: true, tooLarge: false },
  );
  assert.deepEqual(
    checkHeaderOnlyMedia("video/mp4", String(101 * 1024 * 1024), MAX_MEDIA_BYTES, allowed),
    { isMedia: true, tooLarge: true },
  );
  assert.deepEqual(
    checkHeaderOnlyMedia("text/html", String(1024), MAX_MEDIA_BYTES, allowed),
    { isMedia: false, tooLarge: false },
  );
});

check("validators handle safe URLs, heatmaps, and uploads", () => {
  assert.equal(normalizeSafeHttpUrl("javascript:alert(1)"), null);
  assert.equal(normalizeSafeHttpUrl("https://example.com"), "https://example.com/");
  assert.equal(
    normalizeHeatmapDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD="),
    "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=",
  );
  assert.equal(normalizeHeatmapDataUrl("javascript:alert(1)"), null);
  assert.equal(validateUploadFile({ size: 1024, type: "image/png" }), null);
  assert.notEqual(validateUploadFile({ size: 1024, type: "application/pdf" }), null);
  assert.notEqual(
    validateUploadFile({ size: 101 * 1024 * 1024, type: "image/jpeg" }),
    null,
  );
});

console.log(`\nAll ${passed} assertions passed.`);
