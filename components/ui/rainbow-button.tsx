import { Download } from "lucide-react";
import { cn } from "@/lib/utils";

function getSafeHttpUrl(raw: string | undefined): string | null {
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

export type RainbowButtonProps = {
  href?: string;
  label?: string;
  disabledNote?: string;
  className?: string;
};

/**
 * Isolated single extension-download CTA.
 * Validates http:/https: before rendering an anchor; renders a quiet disabled
 * button with optional adjacent caption when the download URL is unset.
 */
export function RainbowButton({
  href = process.env.NEXT_PUBLIC_EXTENSION_DOWNLOAD_URL,
  label = "Download extension",
  disabledNote = "Extension release URL not configured",
  className,
}: RainbowButtonProps) {
  const safeUrl = getSafeHttpUrl(href);

  if (!safeUrl) {
    return (
      <div className="flex flex-col items-start gap-1">
        <button
          type="button"
          disabled
          className={cn(
            "inline-flex h-10 cursor-not-allowed items-center gap-2 rounded-[10px] border border-border bg-surface px-4 text-sm font-medium text-muted opacity-70",
            className,
          )}
        >
          <Download className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{label}</span>
        </button>
        {disabledNote ? (
          <span className="text-xs text-muted">{disabledNote}</span>
        ) : null}
      </div>
    );
  }

  return (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "rainbow-cta inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-medium text-foreground transition-colors duration-150",
        className,
      )}
    >
      <Download className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>{label}</span>
    </a>
  );
}
