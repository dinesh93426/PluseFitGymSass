"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lottie, LottieHandle } from "lottie-react";
import { AlertCircle, Loader2, Pause, Play, Sparkles } from "lucide-react";

export interface ExerciseAnimationProps {
  exerciseName: string;
  animationKey?: string | null;
  animationUrl?: string | null;
  animationType?: string | null;
  animationStatus?: string | null;
  size?: "sm" | "lg";
  fallbackCanvas?: React.ReactNode;
  /** Optional pre-resolved video URL from parent modal so tab label & player share one probe */
  resolvedVideoUrl?: string | null;
  videoProbeReady?: boolean;
  onVideoUnavailable?: () => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const;

export function toExerciseVideoSlug(exerciseName: string): string {
  return exerciseName
    .trim()
    .toLowerCase()
    .replace(/[_/\s]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function getExerciseVideoPath(exerciseName: string, animationUrl?: string | null): string | null {
  const trimmedUrl = animationUrl?.trim();
  if (trimmedUrl && /\.(mp4|webm)(\?.*)?$/i.test(trimmedUrl)) {
    return trimmedUrl;
  }
  const slug = toExerciseVideoSlug(exerciseName);
  return slug ? `/videos/${slug}.mp4` : null;
}

export function getExpectedLottiePath(animationKey?: string | null): string | null {
  if (!animationKey?.trim()) return null;
  const slug = animationKey.trim().toLowerCase().replace(/_/g, "-");
  return `/animations/exercises/${slug}.json`;
}

function isValidLottieJson(data: unknown): data is Record<string, unknown> {
  if (!data || typeof data !== "object") return false;
  const rec = data as Record<string, unknown>;
  return (
    typeof rec.v === "string" &&
    typeof rec.fr === "number" &&
    Array.isArray(rec.layers) &&
    rec.layers.length > 0
  );
}

/**
 * Probes `/videos/<exercise-slug>.mp4` cleanly and guarantees stale results from
 * a previous exercise never leak onto another exercise during navigation.
 */
export function useExerciseVideo(exerciseName?: string | null, animationUrl?: string | null) {
  const safeName = exerciseName?.trim() ?? "";
  const candidateUrl = useMemo(
    () => (safeName ? getExerciseVideoPath(safeName, animationUrl) : null),
    [safeName, animationUrl]
  );

  const [probeState, setProbeState] = useState<{
    forName: string;
    forUrl: string | null;
    available: boolean;
    checked: boolean;
  }>({ forName: "", forUrl: null, available: false, checked: false });

  useEffect(() => {
    if (!safeName || !candidateUrl) {
      setProbeState({ forName: safeName, forUrl: null, available: false, checked: true });
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    fetch(candidateUrl, { method: "HEAD", signal: controller.signal, cache: "no-store" })
      .then((res) => {
        if (cancelled) return;
        const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
        const isValid = res.ok && !contentType.includes("text/html");
        setProbeState({
          forName: safeName,
          forUrl: candidateUrl,
          available: isValid,
          checked: true,
        });
      })
      .catch((err) => {
        if (cancelled || (err as { name?: string })?.name === "AbortError") return;
        setProbeState({
          forName: safeName,
          forUrl: candidateUrl,
          available: false,
          checked: true,
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [safeName, candidateUrl]);

  const matchesCurrent =
    probeState.forName === safeName && probeState.forUrl === candidateUrl;

  const hasVideo = matchesCurrent && probeState.available;
  const videoUrl = hasVideo ? candidateUrl : null;
  const checked = matchesCurrent ? probeState.checked : false;

  const markVideoUnavailable = useCallback(() => {
    setProbeState({
      forName: safeName,
      forUrl: candidateUrl,
      available: false,
      checked: true,
    });
  }, [safeName, candidateUrl]);

  return { videoUrl, hasVideo, checked, markVideoUnavailable };
}

export function ExerciseAnimation({
  exerciseName,
  animationKey,
  animationUrl,
  size = "lg",
  fallbackCanvas,
  resolvedVideoUrl,
  videoProbeReady,
  onVideoUnavailable,
}: ExerciseAnimationProps) {
  const internalVideo = useExerciseVideo(
    videoProbeReady ? undefined : exerciseName,
    videoProbeReady ? undefined : animationUrl
  );

  const activeVideoUrl = videoProbeReady ? resolvedVideoUrl ?? null : internalVideo.videoUrl;
  const isVideoReady = Boolean(activeVideoUrl);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lottieRef = useRef<LottieHandle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [animationData, setAnimationData] = useState<Record<string, unknown> | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [showKinematicsFallback, setShowKinematicsFallback] = useState(false);

  const resolvedLottieUrl = useMemo(() => {
    if (animationUrl?.trim() && !/\.(mp4|webm)(\?.*)?$/i.test(animationUrl.trim())) {
      return animationUrl.trim();
    }
    return getExpectedLottiePath(animationKey);
  }, [animationUrl, animationKey]);

  // Reset controls whenever exercise or media source changes (never carry over state across Previous/Next)
  useEffect(() => {
    setIsPlaying(true);
    setSpeed(1);
  }, [exerciseName, activeVideoUrl, resolvedLottieUrl]);

  // Sync playbackRate onto the <video> element whenever speed or video URL changes
  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.playbackRate = speed;
  }, [speed, activeVideoUrl]);

  useEffect(() => {
    if (isVideoReady) {
      setStatus("ready");
      return;
    }

    setShowKinematicsFallback(false);

    if (!resolvedLottieUrl) {
      setAnimationData(null);
      setStatus("missing");
      return;
    }

    const controller = new AbortController();
    setStatus("loading");

    fetch(resolvedLottieUrl, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: unknown = await res.json();
        if (!isValidLottieJson(json)) {
          throw new Error("Invalid Lottie JSON structure");
        }
        setAnimationData(json);
        setStatus("ready");
      })
      .catch((err) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setAnimationData(null);
        setStatus("missing");
      });

    return () => controller.abort();
  }, [isVideoReady, resolvedLottieUrl]);

  const toggleVideoPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.playbackRate = speed;
      el.play().catch(() => undefined);
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleLottiePlay = () => {
    if (!lottieRef.current) return;
    if (isPlaying) {
      lottieRef.current.pause();
      setIsPlaying(false);
    } else {
      lottieRef.current.play();
      setIsPlaying(true);
    }
  };

  const containerHeight = size === "sm" ? "h-28" : "h-64 sm:h-72";

  if (isVideoReady && activeVideoUrl) {
    return (
      <div className="space-y-2">
        <div
          className={`relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-[#D7E2EC] bg-[#EBF1F6] p-2 ${containerHeight}`}
        >
          <video
            key={`${exerciseName}::${activeVideoUrl}`}
            ref={videoRef}
            src={activeVideoUrl}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = speed;
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => {
              if (videoProbeReady) {
                onVideoUnavailable?.();
              } else {
                internalVideo.markVideoUnavailable();
              }
            }}
            className="h-full w-full object-contain"
            aria-label={`${exerciseName} 3D exercise video`}
          />
        </div>

        {size === "lg" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] px-3 py-2">
            <button
              type="button"
              onClick={toggleVideoPlay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD6] bg-white px-3 py-1.5 text-xs font-semibold text-[#202C2B] hover:bg-[#EEF2EA]"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? "Pause" : "Play"}
            </button>

            <div className="flex items-center gap-1">
              <span className="mr-1 text-[11px] font-semibold text-[#6B7A74]">Speed:</span>
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSpeed(opt)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    speed === opt
                      ? "bg-[#075B55] text-white"
                      : "bg-white text-[#51605A] hover:bg-[#EEF2EA]"
                  }`}
                >
                  {opt}x
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div
        className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-[#E4EAE5] bg-[#F8FAF7] ${containerHeight}`}
      >
        <Loader2 className="h-6 w-6 animate-spin text-[#075B55]" />
        <p className="text-xs font-medium text-[#6B7A74]">Loading 2D animation...</p>
      </div>
    );
  }

  if (status === "ready" && animationData) {
    return (
      <div className="space-y-2">
        <div
          className={`relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-[#E4EAE5] bg-white p-3 ${containerHeight}`}
        >
          <Lottie
            lottieRef={lottieRef}
            src={animationData}
            speed={speed}
            loop
            autoplay
            className="h-full w-full max-w-[320px]"
            aria-label={`${exerciseName} Lottie animation`}
          />
        </div>

        {size === "lg" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] px-3 py-2">
            <button
              type="button"
              onClick={toggleLottiePlay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD6] bg-white px-3 py-1.5 text-xs font-semibold text-[#202C2B] hover:bg-[#EEF2EA]"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? "Pause" : "Play"}
            </button>

            <div className="flex items-center gap-1">
              <span className="mr-1 text-[11px] font-semibold text-[#6B7A74]">Speed:</span>
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSpeed(opt)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    speed === opt
                      ? "bg-[#075B55] text-white"
                      : "bg-white text-[#51605A] hover:bg-[#EEF2EA]"
                  }`}
                >
                  {opt}x
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // If Lottie JSON is not yet placed, immediately render the 2D anatomical character animation when available
  if (fallbackCanvas) {
    return <>{fallbackCanvas}</>;
  }

  return (
    <div
      className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBD7CE] bg-[#F8FAF7] px-4 text-center ${containerHeight}`}
    >
      <AlertCircle className="h-6 w-6 text-amber-600" />
      <p className="text-xs font-bold text-[#202C2B]">Lottie animation asset not added yet</p>
      <p className="max-w-xs text-[11px] text-[#6B7A74]">
        {resolvedLottieUrl ? (
          <>
            Expected asset: <code className="rounded bg-white px-1 py-0.5 text-[10px]">{resolvedLottieUrl}</code>
          </>
        ) : (
          `No Lottie animation URL configured for "${exerciseName}".`
        )}
      </p>
      {fallbackCanvas && size === "lg" && (
        <button
          type="button"
          onClick={() => setShowKinematicsFallback(true)}
          className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#075B55]/30 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#075B55] hover:bg-[#EEF6F2]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Preview 2D Vector Kinematics
        </button>
      )}
    </div>
  );
}
