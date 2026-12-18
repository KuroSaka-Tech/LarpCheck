"use client";

import Link from "next/link";
import { Home, RotateCw } from "lucide-react";

export type BlockedScreenProps = {
  detail?: string;
  referenceId?: string | null;
  onRetry?: () => void;
};

export function BlockedScreen({
  detail = "Access from this device or IP address is blocked by LarpWare.",
  referenceId = null,
  onRetry,
}: BlockedScreenProps) {
  return (
    <main className="hairline-grid w-full bg-background text-foreground">
      {/* Row 1 */}
      <div className="hairline-grid-cell border-b border-r" aria-hidden="true" />
      <div className="hairline-grid-cell border-b border-r" aria-hidden="true" />
      <div className="hairline-grid-cell border-b" aria-hidden="true" />

      {/* Row 2 */}
      <div className="hairline-grid-cell border-b border-r" aria-hidden="true" />
      <section
        aria-labelledby="blocked-heading"
        className="hairline-grid-cell flex flex-col items-center justify-center border-b border-r px-6 py-16 text-center sm:px-10 sm:py-20"
      >
        <h1
          id="blocked-heading"
          className="font-mono text-[clamp(4.5rem,12vw,7rem)] font-semibold leading-none tracking-[-0.04em] tabular-nums text-foreground"
        >
          403
        </h1>

        <p className="mt-6 max-w-[38ch] text-sm leading-relaxed text-secondary sm:text-base">
          {detail}
        </p>

        {referenceId ? (
          <p className="mt-3 font-mono text-xs tabular-nums text-muted">
            Ref {referenceId}
          </p>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-[#d4d4d8]"
            >
              <RotateCw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : null}

          <Link
            href="/"
            className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-raised"
          >
            <Home className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Go Home</span>
          </Link>
        </div>
      </section>
      <div className="hairline-grid-cell border-b" aria-hidden="true" />

      {/* Row 3 */}
      <div className="hairline-grid-cell border-r" aria-hidden="true" />
      <div className="hairline-grid-cell border-r" aria-hidden="true" />
      <div className="hairline-grid-cell" aria-hidden="true" />
    </main>
  );
}
