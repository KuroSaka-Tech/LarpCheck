"use client";

import { useEffect, useId, useRef, type FormEvent, type KeyboardEvent } from "react";
import { ArrowRight, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type MorphOrbStatus = "idle" | "checking" | "result" | "error";

export type MorphOrbProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onCancel?: () => void;
  onReset?: () => void;
  status?: MorphOrbStatus;
  statusText?: string;
  errorText?: string | null;
  label?: string;
  placeholder?: string;
  maxLength?: number;
  className?: string;
};

const ORB_SIZE = 28;
const DOT_COORDS: ReadonlyArray<readonly [number, number]> = [
  [14, 14],
  [14, 6],
  [21, 10],
  [21, 18],
  [14, 22],
  [7, 18],
  [7, 10],
];

function drawOrb(
  ctx: CanvasRenderingContext2D,
  status: MorphOrbStatus,
  phase: number,
) {
  ctx.clearRect(0, 0, ORB_SIZE, ORB_SIZE);

  for (let i = 0; i < DOT_COORDS.length; i++) {
    const [x, y] = DOT_COORDS[i];
    const isCenter = i === 0;
    const wave =
      status === "checking"
        ? 0.5 + 0.5 * Math.sin(phase - (isCenter ? 0 : i * 0.75))
        : 1;

    const radius = isCenter ? 2.1 : 1.5 + (status === "checking" ? wave * 0.55 : 0);

    if (status === "checking") {
      ctx.fillStyle = `rgba(74, 222, 128, ${(0.35 + wave * 0.65).toFixed(3)})`;
    } else if (status === "result") {
      ctx.fillStyle = isCenter ? "rgba(237, 237, 237, 0.9)" : "rgba(161, 161, 170, 0.45)";
    } else if (status === "error") {
      ctx.fillStyle = isCenter ? "rgba(248, 113, 113, 0.9)" : "rgba(248, 113, 113, 0.4)";
    } else {
      ctx.fillStyle = isCenter ? "rgba(237, 237, 237, 0.72)" : "rgba(139, 139, 148, 0.36)";
    }

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function MorphOrb({
  value,
  onChange,
  onSubmit,
  onCancel,
  onReset,
  status = "idle",
  statusText,
  errorText = null,
  label = "URL or claim",
  placeholder = "Paste URL or claim",
  maxLength = 2048,
  className,
}: MorphOrbProps) {
  const inputId = useId();
  const errorId = useId();
  const statusId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isChecking = status === "checking";
  const hasError = Boolean(errorText);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = ORB_SIZE * dpr;
    canvas.height = ORB_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let rafId: number | null = null;
    let startTime = 0;

    const renderFrame = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const phase = ((timestamp - startTime) / 1000) * 5.2;
      drawOrb(ctx, status, phase);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const syncAnimation = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }

      if (status === "checking" && !mediaQuery.matches) {
        startTime = 0;
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        drawOrb(ctx, status, 0);
      }
    };

    syncAnimation();
    mediaQuery.addEventListener("change", syncAnimation);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      mediaQuery.removeEventListener("change", syncAnimation);
    };
  }, [status]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isChecking) return;
    onSubmit(value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (isChecking) {
      onCancel?.();
    } else {
      onReset?.();
    }
  };

  const liveMessage =
    statusText ??
    (status === "checking"
      ? "Checking"
      : status === "result"
        ? "Result ready"
        : "");

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={cn("flex w-full flex-col gap-2", className)}
    >
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          {label}
        </label>
        <span className="font-mono text-xs tabular-nums text-muted">
          {value.length}/{maxLength}
        </span>
      </div>

      <div
        className="mo-shell flex min-h-12 items-center gap-2"
        data-state={status}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="mo-orb-canvas ml-1"
        />

        <input
          id={inputId}
          name="query"
          type="text"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={maxLength}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-invalid={hasError ? "true" : undefined}
          aria-describedby={hasError ? errorId : statusId}
          className="min-w-0 flex-1 bg-transparent px-2 py-2 text-base text-foreground placeholder:text-muted focus-visible:outline-none sm:text-sm"
        />

        {isChecking ? (
          <button
            type="button"
            onClick={onCancel}
            className="mo-control inline-flex h-10 shrink-0 items-center gap-1.5 border border-border-strong bg-surface-raised px-3 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-[#27272b]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Cancel</span>
          </button>
        ) : status === "result" && onReset ? (
          <button
            type="button"
            onClick={onReset}
            className="mo-control inline-flex h-10 shrink-0 items-center gap-1.5 border border-border-strong bg-surface-raised px-3 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-[#27272b]"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>New check</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={isChecking}
            className="mo-control inline-flex h-10 shrink-0 items-center gap-1.5 bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-[#d4d4d8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>Check content</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex min-h-5 items-center justify-between gap-4">
        <p
          id={errorId}
          role={hasError ? "alert" : undefined}
          className="text-xs text-manipulated"
        >
          {errorText ?? ""}
        </p>

        <p
          id={statusId}
          role="status"
          aria-live="polite"
          className="font-mono text-xs text-muted"
        >
          {liveMessage}
        </p>
      </div>
    </form>
  );
}
