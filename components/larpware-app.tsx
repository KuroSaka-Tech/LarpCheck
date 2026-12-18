"use client";

import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { FileText, Film, Image as ImageIcon, Upload, X } from "lucide-react";
import {
  analyzeContent,
  createLatestRequestController,
  extractUrlAssets,
  fetchHealth,
  LarpwareApiError,
  MAX_TEXT_CHARS,
  normalizeSafeHttpUrl,
  validateUploadFile,
  type AnalyzeResponse,
  type ExtractedAsset,
  type ExtractResponse,
  type HealthResponse,
} from "@/lib/larpware-api";
import { BlockedScreen } from "@/components/blocked-screen";
import { ResultPanel } from "@/components/result-panel";
import {
  MorphOrb,
  type MorphOrbStatus,
} from "@/components/ui/ai-thinking-orb-and-input";
import { RainbowButton } from "@/components/ui/rainbow-button";

const ACCEPT_MEDIA =
  "image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,video/x-matroska,video/x-msvideo";

function isHttpUrlInput(value: string): boolean {
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type LarpwareAppProps = {
  extensionDownloadUrl?: string;
};

export function LarpwareApp({ extensionDownloadUrl }: LarpwareAppProps) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<MorphOrbStatus>("idle");
  const [statusText, setStatusText] = useState<string>("");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [blockedState, setBlockedState] = useState<{
    detail: string;
    referenceId: string | null;
  } | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [longText, setLongText] = useState("");
  const [longTextError, setLongTextError] = useState<string | null>(null);
  const longTextId = useId();
  const longTextErrorId = useId();
  const longTextRef = useRef<HTMLTextAreaElement | null>(null);

  const [extracted, setExtracted] = useState<ExtractResponse | null>(null);
  const [selectedAssetUrl, setSelectedAssetUrl] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  const requestControllerRef = useRef<ReturnType<typeof createLatestRequestController> | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const getRequestController = () => {
    if (requestControllerRef.current === null) {
      requestControllerRef.current = createLatestRequestController();
    }
    return requestControllerRef.current;
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setHealth(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHealth({ status: "unreachable" });
      });

    return () => {
      controller.abort();
      requestControllerRef.current?.abort();
    };
  }, []);

  const handleApiError = (error: unknown) => {
    if (error instanceof DOMException && error.name === "AbortError") {
      return;
    }
    if (error instanceof LarpwareApiError && (error.blocked || error.status === 403)) {
      setBlockedState({
        detail: error.message,
        referenceId: error.referenceId,
      });
      setStatus("error");
      setErrorText(null);
      setStatusText("");
      return;
    }
    const message =
      error instanceof Error ? error.message : "Request failed. Try again.";
    setStatus("error");
    setErrorText(message);
    setStatusText("");
  };

  const resetAll = () => {
    requestControllerRef.current?.abort();
    setQuery("");
    setLongText("");
    setLongTextError(null);
    setSelectedFile(null);
    setExtracted(null);
    setSelectedAssetUrl(null);
    setResult(null);
    setErrorText(null);
    setStatusText("");
    setStatus("idle");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleCancel = () => {
    requestControllerRef.current?.abort();
    setStatus("idle");
    setStatusText("Canceled");
  };

  const runAnalysis = async (opts: {
    text?: string;
    file?: File;
    assetUrl?: string;
    label: string;
  }) => {
    const req = getRequestController().next();
    setBlockedState(null);
    setErrorText(null);
    setResult(null);
    setStatus("checking");
    setStatusText(opts.label);

    try {
      const response = await analyzeContent({
        text: opts.text,
        file: opts.file,
        assetUrl: opts.assetUrl,
        signal: req.signal,
      });
      if (!req.isLatest()) return;
      setResult(response);
      setStatus("result");
      setStatusText("Result ready");
    } catch (error) {
      if (!req.isLatest()) return;
      handleApiError(error);
    }
  };

  const handleOrbSubmit = async (rawValue: string) => {
    const trimmed = rawValue.trim();

    if (!trimmed && !selectedFile) {
      setStatus("error");
      setErrorText("Paste an http/https URL, enter a claim, or upload a file.");
      setStatusText("");
      return;
    }

    if (selectedFile) {
      const attachedText = longText.trim().length > 0 ? longText : trimmed || undefined;
      await runAnalysis({
        file: selectedFile,
        text: attachedText,
        label: attachedText ? "Analyzing file and text" : "Analyzing file",
      });
      return;
    }

    if (isHttpUrlInput(trimmed)) {
      const req = getRequestController().next();
      setBlockedState(null);
      setErrorText(null);
      setExtracted(null);
      setSelectedAssetUrl(null);
      setResult(null);
      setStatus("checking");
      setStatusText("Extracting assets");

      try {
        const data = await extractUrlAssets(trimmed, req.signal);
        if (!req.isLatest()) return;
        setExtracted(data);
        setStatus("idle");
        if (data.assets.length === 0) {
          setStatusText("No media found on page");
        } else if (data.assets.length === 1) {
          setStatusText("1 asset extracted");
        } else {
          setStatusText(`${data.assets.length} assets extracted`);
        }
      } catch (error) {
        if (!req.isLatest()) return;
        handleApiError(error);
      }
      return;
    }

    await runAnalysis({
      text: trimmed,
      label: "Checking claim",
    });
  };

  const handleSelectAsset = async (asset: ExtractedAsset) => {
    const safeUrl = normalizeSafeHttpUrl(asset.url);
    if (!safeUrl || status === "checking") return;
    setSelectedAssetUrl(safeUrl);
    const attachedText = longText.trim().length > 0 ? longText : undefined;
    await runAnalysis({
      assetUrl: safeUrl,
      text: attachedText,
      label:
        asset.kind === "video"
          ? attachedText
            ? "Analyzing video and text"
            : "Analyzing video"
          : attachedText
            ? "Analyzing image and text"
            : "Analyzing image",
    });
  };

  const handleLongTextSubmit = async () => {
    if (status === "checking") return;
    if (longText.trim().length === 0) {
      setLongTextError("Enter text or a caption before analyzing.");
      setStatus("error");
      setStatusText("");
      longTextRef.current?.focus();
      return;
    }
    if (longText.length > MAX_TEXT_CHARS) {
      setLongTextError(
        `Text exceeds the ${MAX_TEXT_CHARS.toLocaleString()} character limit.`,
      );
      setStatus("error");
      setStatusText("");
      longTextRef.current?.focus();
      return;
    }
    setLongTextError(null);
    await runAnalysis({
      text: longText,
      label: "Analyzing text",
    });
  };

  const handleLongTextKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void handleLongTextSubmit();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      if (status === "checking") {
        handleCancel();
      } else {
        setLongText("");
        setLongTextError(null);
        setErrorText(null);
        setStatus("idle");
        setStatusText("");
      }
    }
  };

  const acceptFile = (file: File | undefined | null) => {
    if (!file) return;
    const validationError = validateUploadFile(file);
    if (validationError) {
      setSelectedFile(null);
      setStatus("error");
      setErrorText(validationError);
      setStatusText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setExtracted(null);
    setSelectedAssetUrl(null);
    setErrorText(null);
    setStatus("idle");
    setStatusText(`Ready: ${file.name}`);
    setSelectedFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    acceptFile(file);
  };

  if (blockedState) {
    return (
      <BlockedScreen
        detail={blockedState.detail}
        referenceId={blockedState.referenceId}
        onRetry={() => {
          setBlockedState(null);
          setStatus("idle");
          setStatusText("");
          fetchHealth().then(setHealth).catch(() => setHealth({ status: "unreachable" }));
        }}
      />
    );
  }

  const healthDotClass =
    health?.status === "ok"
      ? "bg-authentic"
      : health?.status === "unconfigured"
        ? "bg-suspicious"
        : health
          ? "bg-manipulated"
          : "bg-muted";

  const healthLabel =
    health?.status === "ok"
      ? "API online"
      : health?.status === "unconfigured"
        ? "API not configured"
        : health
          ? "API offline"
          : "Checking API";

  const isChecking = status === "checking";
  const hasLongText = longText.trim().length > 0;

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      {/* Quiet top bar */}
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-4">
            <span className="text-base font-medium tracking-[-0.02em] text-foreground">
              LarpWare
            </span>
            <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
              <span
                className={`h-2 w-2 rounded-full ${healthDotClass}`}
                aria-hidden="true"
              />
              <span>{healthLabel}</span>
            </span>
          </div>

          <RainbowButton href={extensionDownloadUrl} />
        </div>
      </header>

      {/* Main inspection bench */}
      <main
        id="analyze"
        className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-12 sm:px-6 sm:py-16"
      >
        <div className="flex flex-col gap-3">
          <h1 className="text-[clamp(1.75rem,3.5vw,2.5rem)] font-medium leading-[1.15] tracking-[-0.03em] text-foreground">
            Verify media, URLs, and claims
          </h1>
          <p className="max-w-[60ch] text-sm leading-relaxed text-secondary sm:text-base">
            Inspect images, videos, webpage URLs, and written claims for synthetic signals, caption mismatch, provenance metadata, and published fact-checks.
          </p>
        </div>

        {/* Unified URL/claim MorphOrb input */}
        <div className="flex flex-col gap-5">
          <MorphOrb
            value={query}
            onChange={(val) => {
              setQuery(val);
              if (errorText) {
                setErrorText(null);
                if (status === "error") setStatus("idle");
              }
            }}
            onSubmit={handleOrbSubmit}
            onCancel={handleCancel}
            onReset={resetAll}
            status={status}
            statusText={statusText}
            errorText={errorText}
          />

          {/* Direct file upload dropzone + native file picker */}
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!isDragging) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col gap-3 rounded-[14px] border border-dashed p-4 transition-colors duration-150 sm:flex-row sm:items-center sm:justify-between ${
              isDragging
                ? "border-foreground bg-surface-raised"
                : "border-border-strong bg-surface/60"
            }`}
          >
            <div className="flex items-start gap-3">
              <Upload
                className="mt-0.5 h-4 w-4 shrink-0 text-secondary"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <p className="text-sm text-foreground">
                  {selectedFile ? selectedFile.name : "Upload image or video"}
                </p>
                <p className="font-mono text-xs tabular-nums text-muted">
                  {selectedFile
                    ? `${formatBytes(selectedFile.size)}${hasLongText ? ` · caption attached (${longText.length.toLocaleString()} chars)` : ""}`
                    : hasLongText
                      ? `Text attached on upload (${longText.length.toLocaleString()} chars)`
                      : "JPG, PNG, WebP, MP4, MOV, WebM, MKV, or AVI up to 100 MiB"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="media-file-input"
                className="inline-flex h-10 cursor-pointer items-center rounded-[8px] border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-raised has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground"
              >
                <input
                  ref={fileInputRef}
                  id="media-file-input"
                  type="file"
                  accept={ACCEPT_MEDIA}
                  className="sr-only"
                  onChange={(event) => acceptFile(event.target.files?.[0])}
                />
                <span>Choose file</span>
              </label>

              {selectedFile ? (
                <>
                  <button
                    type="button"
                    disabled={isChecking}
                    onClick={() =>
                      runAnalysis({
                        file: selectedFile,
                        text: hasLongText ? longText : query.trim() || undefined,
                        label:
                          hasLongText || query.trim()
                            ? "Analyzing file and text"
                            : "Analyzing file",
                      })
                    }
                    className="inline-flex h-10 items-center rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-[#d4d4d8] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Analyze file
                  </button>
                  <button
                    type="button"
                    aria-label="Clear selected file"
                    onClick={() => {
                      setSelectedFile(null);
                      setStatusText("");
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-border text-secondary transition-colors duration-150 hover:bg-surface-raised hover:text-foreground"
                  >
                    <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {/* Multi-line text or optional media caption card */}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleLongTextSubmit();
            }}
            noValidate
            className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface/60 p-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText
                  className="h-4 w-4 shrink-0 text-secondary"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <label
                  htmlFor={longTextId}
                  className="text-sm font-medium text-foreground"
                >
                  Text or media caption
                </label>
              </div>
              <span className="font-mono text-xs tabular-nums text-muted">
                {longText.length.toLocaleString()}/{MAX_TEXT_CHARS.toLocaleString()}
              </span>
            </div>

            <textarea
              ref={longTextRef}
              id={longTextId}
              name="text"
              rows={4}
              maxLength={MAX_TEXT_CHARS}
              value={longText}
              onChange={(event) => {
                setLongText(event.target.value);
                if (longTextError) {
                  setLongTextError(null);
                  if (status === "error") setStatus("idle");
                }
              }}
              onKeyDown={handleLongTextKeyDown}
              placeholder="Paste an article excerpt, multi-paragraph claim, or optional caption to pair with an upload or extracted asset"
              aria-invalid={longTextError ? "true" : undefined}
              aria-describedby={longTextError ? longTextErrorId : undefined}
              className="min-h-28 w-full resize-y rounded-[8px] border border-border bg-background px-3 py-2.5 text-base leading-relaxed text-foreground placeholder:text-muted transition-colors duration-150 focus-visible:border-border-strong sm:text-sm"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-h-5">
                {longTextError ? (
                  <p
                    id={longTextErrorId}
                    role="alert"
                    className="text-xs text-manipulated"
                  >
                    {longTextError}
                  </p>
                ) : (
                  <p className="font-mono text-xs text-muted">
                    Enter adds a newline · Cmd/Ctrl+Enter submits · Escape clears
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {longText.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLongText("");
                      setLongTextError(null);
                      if (status === "error") setStatus("idle");
                    }}
                    className="inline-flex h-10 items-center rounded-[8px] border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-raised"
                  >
                    Clear
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={isChecking}
                  className="inline-flex h-10 items-center rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-[#d4d4d8] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Analyze text
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Extracted assets picker */}
        {extracted ? (
          <section
            aria-label="Extracted assets"
            className="flex flex-col gap-4 rounded-[14px] border border-border bg-surface p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-medium text-foreground">
                  {extracted.title || "Extracted page assets"}
                </h2>
                {extracted.description ? (
                  <p className="mt-1 max-w-[65ch] text-xs text-secondary">
                    {extracted.description}
                  </p>
                ) : null}
              </div>
              <span className="font-mono text-xs tabular-nums text-muted">
                {extracted.assets.length} found
                {hasLongText
                  ? ` · text attached (${longText.length.toLocaleString()} chars)`
                  : ""}
              </span>
            </div>

            {extracted.assets.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-background/60 p-4">
                <p className="text-sm text-secondary">
                  No candidate images or videos were found at that URL. Try uploading a file or pasting a written claim directly.
                </p>
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex h-10 items-center rounded-[8px] border border-border-strong bg-surface-raised px-3.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-[#27272b]"
                >
                  Clear URL
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {extracted.assets.map((asset, idx) => {
                  const safeUrl = normalizeSafeHttpUrl(asset.url);
                  if (!safeUrl) return null;
                  const isSelected = selectedAssetUrl === safeUrl;
                  return (
                    <button
                      key={`${idx}-${safeUrl}`}
                      type="button"
                      disabled={isChecking}
                      onClick={() => handleSelectAsset(asset)}
                      className={`group flex flex-col overflow-hidden rounded-[8px] border text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${
                        isSelected
                          ? "border-foreground bg-surface-raised"
                          : "border-border bg-background/60 hover:border-border-strong hover:bg-surface-raised"
                      }`}
                    >
                      <div className="flex h-32 w-full items-center justify-center overflow-hidden border-b border-border bg-background">
                        {asset.kind === "image" ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={safeUrl}
                            alt={asset.label || "Extracted image candidate"}
                            className="h-full w-full object-cover"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <Film
                            className="h-6 w-6 text-muted"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-2 px-3 py-2.5">
                        {asset.kind === "video" ? (
                          <Film
                            className="h-3.5 w-3.5 shrink-0 text-muted"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <ImageIcon
                            className="h-3.5 w-3.5 shrink-0 text-muted"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate text-xs text-secondary group-hover:text-foreground">
                          {asset.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        {/* Result panel */}
        {result ? <ResultPanel result={result} onReset={resetAll} /> : null}
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-4 font-mono text-xs text-muted sm:px-6">
          <span>LarpWare forensic bench</span>
          <span>Rate limit: 30 req/min · Max upload: 100 MiB</span>
        </div>
      </footer>
    </div>
  );
}
