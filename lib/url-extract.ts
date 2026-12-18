import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export const MAX_HTML_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_MEDIA_BYTES = 100 * 1024 * 1024; // 100 MiB
export const HTML_TIMEOUT_MS = 10_000;
export const MEDIA_TIMEOUT_MS = 15_000;
export const MAX_REDIRECTS = 3;
export const MAX_EXTRACTED_ASSETS = 24;

export type ResolvedAddress = {
  address: string;
  family: number;
};

export type LookupFn = (hostname: string) => Promise<ResolvedAddress[]>;

export type ExtractedAssetCandidate = {
  url: string;
  kind: "image" | "video";
  label: string;
  source: "og" | "img" | "video";
};

export type ExtractedPage = {
  pageUrl: string;
  title: string | null;
  description: string | null;
  assets: ExtractedAssetCandidate[];
};

export type FetchedResource = {
  url: string;
  contentType: string;
  buffer: Buffer;
  headerOnly?: boolean;
};

export class UrlExtractError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "UrlExtractError";
    this.status = status;
  }
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isBlockedIpv4Octets(octets: number[]): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24 IETF
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function expandIpv6(ip: string): number[] | null {
  const withoutZone = ip.split("%")[0].toLowerCase();
  const halves = withoutZone.split("::");
  if (halves.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4Octets(tok);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        out.push(parseInt(tok, 16));
      }
    }
    return out;
  };

  const left = parseGroups(halves[0]);
  if (!left) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseGroups(halves[1]);
  if (!right) return null;

  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const ipVersion = net.isIP(ip);

  if (ipVersion === 4) {
    const octets = parseIpv4Octets(ip);
    return octets ? isBlockedIpv4Octets(octets) : true;
  }

  if (ipVersion === 6) {
    const groups = expandIpv6(ip);
    if (!groups) return true;

    const allZero = groups.every((g) => g === 0);
    if (allZero) return true; // :: unspecified

    const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
    if (isLoopback) return true; // ::1

    const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

    if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((g0 & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (g0 === 0x2001 && g1 === 0x0db8) return true; // 2001:db8::/32 docs

    // IPv4-mapped IPv6 ::ffff:0:0/96 (both dotted and hex forms)
    const isMapped =
      g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff;
    if (isMapped) {
      return isBlockedIpv4Octets([
        (g6 >> 8) & 0xff,
        g6 & 0xff,
        (g7 >> 8) & 0xff,
        g7 & 0xff,
      ]);
    }

    // NAT64 well-known prefix 64:ff9b::/96
    const isNat64 =
      g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
    if (isNat64) {
      return isBlockedIpv4Octets([
        (g6 >> 8) & 0xff,
        g6 & 0xff,
        (g7 >> 8) & 0xff,
        g7 & 0xff,
      ]);
    }

    return false;
  }

  return true;
}

export function validateExternalUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new UrlExtractError("URL is required.", 400);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UrlExtractError("Enter a valid http or https URL.", 400);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UrlExtractError("Only http and https URLs are allowed.", 400);
  }

  if (parsed.username || parsed.password) {
    throw new UrlExtractError("URLs containing credentials are not allowed.", 400);
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) {
    throw new UrlExtractError("URL host is missing.", 400);
  }

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local")
  ) {
    throw new UrlExtractError("Local and internal hostnames are blocked.", 400);
  }

  if (net.isIP(host) !== 0 && isBlockedIp(host)) {
    throw new UrlExtractError("Private, loopback, and link-local IPs are blocked.", 400);
  }

  return parsed;
}

async function defaultDnsLookup(hostname: string): Promise<ResolvedAddress[]> {
  const results = await dnsLookup(hostname, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
}

export async function resolveAndValidateHost(
  rawUrl: string,
  lookupFn: LookupFn = defaultDnsLookup,
): Promise<{ url: URL; address: ResolvedAddress }> {
  const url = validateExternalUrl(rawUrl);
  const host = url.hostname.replace(/^\[|\]$/g, "");

  const ipVersion = net.isIP(host);
  if (ipVersion !== 0) {
    if (isBlockedIp(host)) {
      throw new UrlExtractError("Private, loopback, and link-local IPs are blocked.", 400);
    }
    return { url, address: { address: host, family: ipVersion } };
  }

  let resolved: ResolvedAddress[];
  try {
    resolved = await lookupFn(host);
  } catch {
    throw new UrlExtractError("Could not resolve host address.", 400);
  }

  if (!resolved.length) {
    throw new UrlExtractError("Could not resolve host address.", 400);
  }

  for (const entry of resolved) {
    if (isBlockedIp(entry.address)) {
      throw new UrlExtractError("Resolved address is blocked.", 400);
    }
  }

  return { url, address: resolved[0] };
}

export function checkHeaderOnlyMedia(
  contentType: string,
  contentLengthHeader: string | string[] | undefined,
  maxMediaBytes: number,
  prefixes: readonly string[],
): { isMedia: boolean; tooLarge: boolean } {
  const isMedia = prefixes.some(
    (prefix) => contentType === prefix || contentType.startsWith(prefix),
  );
  if (!isMedia) return { isMedia: false, tooLarge: false };

  if (typeof contentLengthHeader === "string") {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxMediaBytes) {
      return { isMedia: true, tooLarge: true };
    }
  }
  return { isMedia: true, tooLarge: false };
}

function pinnedFetchOnce(
  url: URL,
  pinned: ResolvedAddress,
  options: {
    maxBytes: number;
    timeoutMs: number;
    accept: string;
    headerOnlyPrefixes?: readonly string[];
    headerOnlyMaxBytes?: number;
  },
): Promise<{
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  buffer?: Buffer;
  headerOnly?: boolean;
}> {
  const isHttps = url.protocol === "https:";
  const transport = isHttps ? https : http;
  const hostname = url.hostname.replace(/^\[|\]$/g, "");

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    // Pin the validated DNS IP to eliminate DNS-rebinding TOCTOU while keeping SNI and cert verification intact.
    const lookup: http.RequestOptions["lookup"] = (_host, opts, cb) => {
      if (typeof opts === "object" && opts !== null && opts.all) {
        cb(null, [{ address: pinned.address, family: pinned.family }]);
        return;
      }
      cb(null, pinned.address, pinned.family);
    };

    const req = transport.request(
      {
        protocol: url.protocol,
        hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        lookup,
        servername: isHttps && net.isIP(hostname) === 0 ? hostname : undefined,
        headers: {
          Host: url.host,
          Accept: options.accept,
          "User-Agent": "LarpWare/1.0 (+asset-extractor)",
          "Accept-Encoding": "identity",
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;

        if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
          res.resume();
          if (settled) return;
          settled = true;
          resolve({ statusCode, headers: res.headers });
          return;
        }

        const rawContentType =
          typeof res.headers["content-type"] === "string"
            ? res.headers["content-type"]
            : "";
        const contentType = rawContentType.split(";")[0].trim().toLowerCase();

        // Short-circuit allowed direct media URLs after header validation to avoid downloading twice.
        if (
          statusCode >= 200 &&
          statusCode < 300 &&
          options.headerOnlyPrefixes?.length
        ) {
          const mediaCap = options.headerOnlyMaxBytes ?? MAX_MEDIA_BYTES;
          const decision = checkHeaderOnlyMedia(
            contentType,
            res.headers["content-length"],
            mediaCap,
            options.headerOnlyPrefixes,
          );
          if (decision.isMedia) {
            res.destroy();
            if (decision.tooLarge) {
              finishError(
                new UrlExtractError(
                  `Remote media exceeds the ${Math.round(mediaCap / (1024 * 1024))} MiB limit.`,
                  413,
                ),
              );
              return;
            }
            if (settled) return;
            settled = true;
            resolve({
              statusCode,
              headers: res.headers,
              buffer: Buffer.alloc(0),
              headerOnly: true,
            });
            return;
          }
        }

        const contentLengthHeader = res.headers["content-length"];
        if (typeof contentLengthHeader === "string") {
          const declared = Number(contentLengthHeader);
          if (Number.isFinite(declared) && declared > options.maxBytes) {
            res.destroy();
            finishError(
              new UrlExtractError(
                `Remote response exceeds the ${Math.round(options.maxBytes / (1024 * 1024))} MiB limit.`,
                413,
              ),
            );
            return;
          }
        }

        const chunks: Buffer[] = [];
        let total = 0;

        res.on("data", (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > options.maxBytes) {
            res.destroy();
            finishError(
              new UrlExtractError(
                `Remote response exceeds the ${Math.round(options.maxBytes / (1024 * 1024))} MiB limit.`,
                413,
              ),
            );
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          if (settled) return;
          settled = true;
          resolve({
            statusCode,
            headers: res.headers,
            buffer: Buffer.concat(chunks),
          });
        });

        res.on("error", () => {
          finishError(new UrlExtractError("Failed while reading remote response.", 502));
        });
      },
    );

    req.setTimeout(options.timeoutMs, () => {
      req.destroy();
      finishError(new UrlExtractError("Remote request timed out.", 504));
    });

    req.on("error", () => {
      finishError(new UrlExtractError("Could not connect to remote host.", 502));
    });

    req.end();
  });
}

export async function safeFetchResource(
  rawUrl: string,
  options: {
    maxBytes: number;
    timeoutMs: number;
    allowedContentTypes: readonly string[];
    accept?: string;
    lookupFn?: LookupFn;
    headerOnlyPrefixes?: readonly string[];
    headerOnlyMaxBytes?: number;
  },
): Promise<FetchedResource> {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const { url, address } = await resolveAndValidateHost(currentUrl, options.lookupFn);
    const res = await pinnedFetchOnce(url, address, {
      maxBytes: options.maxBytes,
      timeoutMs: options.timeoutMs,
      accept: options.accept ?? "*/*",
      headerOnlyPrefixes: options.headerOnlyPrefixes,
      headerOnlyMaxBytes: options.headerOnlyMaxBytes,
    });

    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      if (hop === MAX_REDIRECTS) {
        throw new UrlExtractError("Too many redirects.", 400);
      }
      currentUrl = new URL(res.headers.location, url.href).href;
      continue;
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new UrlExtractError(`Remote host returned HTTP ${res.statusCode}.`, 502);
    }

    const rawContentType =
      typeof res.headers["content-type"] === "string"
        ? res.headers["content-type"]
        : "";
    const contentType = rawContentType.split(";")[0].trim().toLowerCase();

    const allowed = options.allowedContentTypes.some(
      (prefix) => contentType === prefix || contentType.startsWith(prefix),
    );
    if (!allowed) {
      throw new UrlExtractError(
        `Unsupported remote content type (${contentType || "unknown"}).`,
        422,
      );
    }

    return {
      url: url.href,
      contentType,
      buffer: res.buffer ?? Buffer.alloc(0),
      headerOnly: res.headerOnly,
    };
  }

  throw new UrlExtractError("Too many redirects.", 400);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&amp;/gi, "&")
    .trim();
}

function readAttr(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = tag.match(re);
  const raw = match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
  const decoded = decodeHtmlEntities(raw);
  return decoded || null;
}

function resolveCandidateUrl(raw: string | null, baseUrl: string): string | null {
  if (!raw) return null;
  try {
    const resolved = new URL(raw, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    if (resolved.username || resolved.password) {
      return null;
    }
    return resolved.href;
  } catch {
    return null;
  }
}

// shortcut: zero-dep regex HTML extraction handles common OG/meta/img/video tags cleanly;
// it will miss JS-rendered SPAs or malformed nested markup (upgrade to cheerio/playwright if needed).
export function extractHtmlAssets(html: string, baseUrl: string): ExtractedPage {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  let title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, " ")) : null;
  let description: string | null = null;

  const seen = new Set<string>();
  const assets: ExtractedAssetCandidate[] = [];

  const pushAsset = (
    rawUrl: string | null,
    kind: "image" | "video",
    label: string,
    source: "og" | "img" | "video",
  ) => {
    if (assets.length >= MAX_EXTRACTED_ASSETS) return;
    const resolved = resolveCandidateUrl(rawUrl, baseUrl);
    if (!resolved || seen.has(resolved)) return;
    seen.add(resolved);
    assets.push({ url: resolved, kind, label: label.slice(0, 120), source });
  };

  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = (readAttr(tag, "property") ?? readAttr(tag, "name") ?? "").toLowerCase();
    const content = readAttr(tag, "content");
    if (!key || !content) continue;

    if (key === "og:title" && !title) {
      title = content;
    } else if ((key === "og:description" || key === "description") && !description) {
      description = content;
    } else if (key === "og:image" || key === "twitter:image") {
      pushAsset(content, "image", title || "Open Graph image", "og");
    } else if (key === "og:video" || key === "og:video:url" || key === "og:video:secure_url") {
      pushAsset(content, "video", title || "Open Graph video", "og");
    }
  }

  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const src = readAttr(tag, "src") ?? readAttr(tag, "data-src");
    const alt = readAttr(tag, "alt") ?? "Page image";
    pushAsset(src, "image", alt, "img");
  }

  for (const match of html.matchAll(/<video\b[^>]*>/gi)) {
    const tag = match[0];
    const src = readAttr(tag, "src");
    if (src) pushAsset(src, "video", "Page video", "video");
    const poster = readAttr(tag, "poster");
    if (poster) pushAsset(poster, "image", "Video poster", "video");
  }

  for (const match of html.matchAll(/<source\b[^>]*>/gi)) {
    const tag = match[0];
    const src = readAttr(tag, "src");
    const type = (readAttr(tag, "type") ?? "").toLowerCase();
    if (src && type.startsWith("video/")) {
      pushAsset(src, "video", "Video source", "video");
    }
  }

  return { pageUrl: baseUrl, title, description, assets };
}
