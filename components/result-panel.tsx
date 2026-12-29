"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Film,
  Info,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";
import {
  normalizeHeatmapDataUrl,
  normalizeSafeHttpUrl,
  type AnalyzeResponse,
  type FactCheckClaim,
  type FactCheckStatus,
  type Verdict,
} from "@/lib/larpware-api";

export type ResultPanelProps = {
  result: AnalyzeResponse;
  onReset?: () => void;
};

function getVerdictMeta(verdict: Verdict) {
  if (verdict === "Authentic") {
    return {
      icon: ShieldCheck,
      colorClass: "text-authentic",
      barClass: "bg-authentic",
    };
  }
  if (verdict === "Suspicious") {
    return {
      icon: AlertTriangle,
      colorClass: "text-suspicious",
      barClass: "bg-suspicious",
    };
  }
  return {
    icon: ShieldAlert,
    colorClass: "text-manipulated",
    barClass: "bg-manipulated",
  };
}

function getFactCheckMeta(status: FactCheckStatus) {
  switch (status) {
    case "supported":
      return {
        label: "Supported by published reviews",
        icon: CheckCircle2,
        colorClass: "text-authentic",
      };
    case "refuted":
      return {
        label: "Refuted by published reviews",
        icon: ShieldAlert,
        colorClass: "text-manipulated",
      };
    case "disputed":
      return {
        label: "Disputed across published reviews",
        icon: AlertTriangle,
        colorClass: "text-suspicious",
      };
    case "skipped":
      return {
        label: "Fact-check skipped",
        icon: Info,
        colorClass: "text-secondary",
      };
    case "unverified":
    default:
      return {
        label: "No conclusive fact-check found",
        icon: ShieldQuestion,
        colorClass: "text-secondary",
      };
  }
}

function deduplicateClaims(claims: FactCheckClaim[]): FactCheckClaim[] {
  const seen = new Set<string>();
  const out: FactCheckClaim[] = [];
  for (const item of claims) {
    const firstUrl = item.sources[0]?.url ?? "";
    const key = `${item.claim.trim().toLowerCase()}|${firstUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

type ClaimReviewCard = {
  claim: string;
  publisher: string | null;
  rating: string | null;
  title: string | null;
  safeUrl: string | null;
};

function buildClaimReviewCards(claims: FactCheckClaim[]): ClaimReviewCard[] {
  const seen = new Set<string>();
  const cards: ClaimReviewCard[] = [];

  for (const item of claims) {
    if (item.sources.length === 0) {
      const key = `${item.claim.trim().toLowerCase()}|`;
      if (seen.has(key)) continue;
      seen.add(key);
      cards.push({
        claim: item.claim,
        publisher: null,
        rating: item.verdict,
        title: null,
        safeUrl: null,
      });
      continue;
    }

    for (const src of item.sources) {
      const safeUrl = normalizeSafeHttpUrl(src.url);
      const key = `${item.claim.trim().toLowerCase()}|${safeUrl ?? src.title ?? src.publisher ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cards.push({
        claim: item.claim,
        publisher: src.publisher,
        rating: src.rating || item.verdict,
        title: src.title,
        safeUrl,
      });
    }
  }

  return cards;
}

function formatFrameEntry(entry: unknown, index: number): {
  label: string;
  value: string;
} {
  if (typeof entry === "number" && Number.isFinite(entry)) {
    const pct = entry >= 0 && entry <= 1 ? `${(entry * 100).toFixed(1)}%` : String(entry);
    return { label: `Frame ${index + 1}`, value: pct };
  }
  if (typeof entry === "object" && entry !== null && !Array.isArray(entry)) {
    const rec = entry as Record<string, unknown>;
    const ts =
      typeof rec.timestamp === "number"
        ? `${rec.timestamp.toFixed(1)}s`
        : typeof rec.time === "number"
          ? `${rec.time.toFixed(1)}s`
          : typeof rec.frame === "number"
            ? `Frame ${rec.frame}`
            : `Frame ${index + 1}`;
    const score =
      typeof rec.score === "number" && Number.isFinite(rec.score)
        ? rec.score <= 1 && rec.score >= 0
          ? `${(rec.score * 100).toFixed(1)}%`
          : rec.score.toFixed(1)
        : typeof rec.prob === "number" && Number.isFinite(rec.prob)
          ? `${(rec.prob * 100).toFixed(1)}%`
          : typeof rec.label === "string"
            ? rec.label
            : JSON.stringify(rec);
    return { label: ts, value: score };
  }
  return { label: `Frame ${index + 1}`, value: String(entry) };
}

function BreakdownRow({
  label,
  value,
  note,
}: {
  label: string;
  value: number | null;
  note?: string;
}) {
  const clamped =
    value !== null && Number.isFinite(value)
      ? Math.min(1, Math.max(0, value))
      : null;

  const toneClass =
    clamped === null
      ? "bg-border"
      : clamped >= 0.7
        ? "bg-manipulated"
        : clamped >= 0.35
          ? "bg-suspicious"
          : "bg-authentic";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5">
      <span className="text-sm text-secondary">{label}</span>
      <span className="text-right font-mono text-sm tabular-nums text-foreground">
        {clamped === null ? "N/A" : `${(clamped * 100).toFixed(1)}%`}
      </span>
      <div className="col-span-2 h-1.5 w-full overflow-hidden rounded-[4px] bg-surface-raised">
        {clamped !== null ? (
          <div
            className={`h-full w-full origin-left ${toneClass} transition-transform duration-300`}
            style={{
              transform: `scaleX(${clamped})`,
              transitionTimingFunction: "var(--ease-out)",
            }}
          />
        ) : null}
      </div>
      {note ? (
        <p className="col-span-2 text-xs text-muted">{note}</p>
      ) : null}
    </div>
  );
}

export function ResultPanel({ result, onReset }: ResultPanelProps) {
  const verdictMeta = getVerdictMeta(result.overall_verdict);
  const VerdictIcon = verdictMeta.icon;
  const safeHeatmap = normalizeHeatmapDataUrl(result.heatmap_base64);
  const dedupedClaims = result.fact_check
    ? deduplicateClaims(result.fact_check.claims)
    : [];
  const frames = result.frame_timeline ?? [];

  return (
    <section
      aria-label="Analysis result"
      className="w-full rounded-[14px] border border-border bg-surface p-5 sm:p-6"
    >
      {/* Header: verdict + score */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <VerdictIcon
              className={`h-5 w-5 shrink-0 ${verdictMeta.colorClass}`}
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h2 className="text-lg font-medium tracking-[-0.01em] text-foreground">
              {result.overall_verdict}
            </h2>
            {result.media_type ? (
              <span className="rounded-[6px] border border-border px-2 py-0.5 font-mono text-xs text-muted">
                {result.media_type}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-secondary">
            Authenticity score combines visual, text, caption, provenance, and fact-check signals.
          </p>
        </div>

        <div className="flex items-baseline gap-1 font-mono tabular-nums">
          <span className="text-4xl font-medium leading-none tracking-[-0.03em] text-foreground">
            {Math.round(result.authenticity_score)}
          </span>
          <span className="text-sm text-muted">/100</span>
        </div>
      </div>

      {/* Model Indicators */}
      <div className="mt-6 flex flex-col gap-4">
        <div>
          <h3 className="text-sm font-medium text-foreground">Model Indicators</h3>
          <p className="mt-1 text-xs text-muted">
            Probabilistic estimates from AI text, vision, and CLIP models.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <BreakdownRow
            label="Visual manipulation probability"
            value={result.breakdown.visual_deepfake_prob}
          />
          <BreakdownRow
            label="Text analysis score (text_misinfo_prob)"
            value={result.breakdown.text_misinfo_prob}
            note={
              result.breakdown.text_misinfo_prob !== null
                ? "Single combined backend field; no separate AI-authorship score is returned."
                : undefined
            }
          />
          <BreakdownRow
            label="Image–text mismatch"
            value={result.breakdown.image_text_mismatch}
          />
        </div>
      </div>

      {/* Flags */}
      <div className="mt-6 border-t border-border pt-5">
        <h3 className="text-sm font-medium text-foreground">Flags</h3>
        {result.flags.length > 0 ? (
          <ul className="mt-3 flex flex-col gap-2">
            {result.flags.map((flag, idx) => (
              <li
                key={`${idx}-${flag}`}
                className="flex items-start gap-2.5 text-sm text-secondary"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-suspicious"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{flag}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">No automated flags reported.</p>
        )}
      </div>

      {/* Published Fact-Checks (Google ClaimReview) */}
      <div className="mt-6 border-t border-border pt-5">
        <h3 className="text-sm font-medium text-foreground">
          Published Fact-Checks (Google ClaimReview)
        </h3>

        {result.fact_check ? (() => {
          const meta = getFactCheckMeta(result.fact_check.status);
          const FactIcon = meta.icon;
          const cards = buildClaimReviewCards(dedupedClaims);

          return (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <FactIcon
                  className={`h-4 w-4 shrink-0 ${meta.colorClass}`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="text-xs text-secondary">{meta.label}</span>
              </div>

              {result.fact_check.detail ? (
                <p className="mt-2 text-sm text-secondary">{result.fact_check.detail}</p>
              ) : null}

              {cards.length > 0 ? (
                <ul className="mt-4 flex flex-col gap-3">
                  {cards.map((card, idx) => {
                    const content = (
                      <>
                        {(card.publisher || card.rating) ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {card.publisher ? (
                              <span className="font-mono text-xs text-secondary">
                                {card.publisher}
                              </span>
                            ) : <span />}
                            {card.rating ? (
                              <span className="rounded-[6px] border border-border-strong bg-surface px-2 py-0.5 font-mono text-xs text-foreground">
                                {card.rating}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        <p className="mt-2 text-sm text-foreground">{card.claim}</p>
                        {card.safeUrl ? (
                          <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-foreground underline decoration-border-strong underline-offset-4 transition-colors duration-150 group-hover:decoration-foreground">
                            <span className="break-all">
                              {card.title || card.safeUrl}
                            </span>
                            <ExternalLink
                              className="h-3.5 w-3.5 shrink-0 text-muted"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          </div>
                        ) : card.title ? (
                          <p className="mt-2 text-xs text-muted">{card.title}</p>
                        ) : null}
                      </>
                    );

                    return (
                      <li key={`${idx}-${card.safeUrl ?? card.claim.slice(0, 40)}`}>
                        {card.safeUrl ? (
                          <a
                            href={card.safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group block rounded-[8px] border border-border bg-background/60 p-3.5 transition-colors duration-150 hover:border-border-strong hover:bg-surface-raised"
                          >
                            {content}
                          </a>
                        ) : (
                          <div className="rounded-[8px] border border-border bg-background/60 p-3.5">
                            {content}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted">
                  No published ClaimReview matches found.
                </p>
              )}
            </>
          );
        })() : (
          <p className="mt-2 text-sm text-muted">
            No published ClaimReview matches found.
          </p>
        )}
      </div>

      {/* Provenance */}
      {result.provenance ? (
        <div className="mt-6 border-t border-border pt-5">
          <div className="flex items-center gap-2">
            <FileCheck2
              className="h-4 w-4 shrink-0 text-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h3 className="text-sm font-medium text-foreground">Provenance</h3>
          </div>

          <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2">
              <dt className="text-muted">Status</dt>
              <dd className="font-mono text-foreground">{result.provenance.status}</dd>
            </div>
            <div className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2">
              <dt className="text-muted">Signature</dt>
              <dd className="font-mono text-foreground">
                {result.provenance.signature_verified ? "Verified" : "Not verified"}
              </dd>
            </div>
            {typeof result.provenance.has_c2pa_container === "boolean" ? (
              <div className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2">
                <dt className="text-muted">C2PA container</dt>
                <dd className="font-mono text-foreground">
                  {result.provenance.has_c2pa_container ? "Present" : "None"}
                </dd>
              </div>
            ) : null}
            {result.provenance.containers && result.provenance.containers.length > 0 ? (
              <div className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2">
                <dt className="text-muted">Containers</dt>
                <dd className="font-mono text-foreground">
                  {result.provenance.containers.join(", ")}
                </dd>
              </div>
            ) : null}
          </dl>

          {result.provenance.markers && result.provenance.markers.length > 0 ? (
            <p className="mt-2 font-mono text-xs text-muted">
              Markers: {result.provenance.markers.join(", ")}
            </p>
          ) : null}

          {result.provenance.detail ? (
            <p className="mt-2 text-sm text-secondary">{result.provenance.detail}</p>
          ) : null}
        </div>
      ) : null}

      {/* Heatmap */}
      {safeHeatmap ? (
        <div className="mt-6 border-t border-border pt-5">
          <h3 className="text-sm font-medium text-foreground">Manipulation heatmap</h3>
          <p className="mt-1 text-xs text-muted">
            Highlighted regions indicate where visual artifacts contributed to the score.
          </p>
          <div className="mt-3 overflow-hidden rounded-[8px] border border-border bg-background p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeHeatmap}
              alt="Forensic manipulation heatmap overlay"
              className="mx-auto max-h-96 w-auto max-w-full rounded-[4px] object-contain"
            />
          </div>
        </div>
      ) : null}

      {/* Frame timeline (defensive rendering for video responses) */}
      {frames.length > 0 ? (
        <div className="mt-6 border-t border-border pt-5">
          <div className="flex items-center gap-2">
            <Film
              className="h-4 w-4 shrink-0 text-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h3 className="text-sm font-medium text-foreground">Frame timeline</h3>
          </div>
          <div className="mt-3 overflow-x-auto rounded-[8px] border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted">
                  <th className="px-3 py-2 font-normal">Frame</th>
                  <th className="px-3 py-2 text-right font-normal">Reading</th>
                </tr>
              </thead>
              <tbody>
                {frames.slice(0, 50).map((entry, idx) => {
                  const row = formatFrameEntry(entry, idx);
                  return (
                    <tr
                      key={`${idx}-${row.label}`}
                      className="border-b border-border last:border-b-0"
                    >
                      <td className="px-3 py-2 font-mono text-secondary">{row.label}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                        {row.value}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {onReset ? (
        <div className="mt-6 flex justify-end border-t border-border pt-4">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-border-strong bg-surface-raised px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-[#27272b]"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>New check</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
