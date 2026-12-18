import Link from "next/link";
import { Compass, Home } from "lucide-react";

export default function NotFound() {
  return (
    <main className="hairline-grid w-full bg-background text-foreground">
      {/* Row 1 */}
      <div className="hairline-grid-cell border-b border-r" aria-hidden="true" />
      <div className="hairline-grid-cell border-b border-r" aria-hidden="true" />
      <div className="hairline-grid-cell border-b" aria-hidden="true" />

      {/* Row 2 */}
      <div className="hairline-grid-cell border-b border-r" aria-hidden="true" />
      <section
        aria-labelledby="not-found-heading"
        className="hairline-grid-cell flex flex-col items-center justify-center border-b border-r px-6 py-16 text-center sm:px-10 sm:py-20"
      >
        <h1
          id="not-found-heading"
          className="font-mono text-[clamp(4.5rem,12vw,7rem)] font-semibold leading-none tracking-[-0.04em] tabular-nums text-foreground"
        >
          404
        </h1>

        <p className="mt-6 max-w-[36ch] text-sm leading-relaxed text-secondary sm:text-base">
          The page you&apos;re looking for might have been moved or doesn&apos;t exist.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-[#d4d4d8]"
          >
            <Home className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Go Home</span>
          </Link>

          <Link
            href="/#analyze"
            className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-raised"
          >
            <Compass className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Explore</span>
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
