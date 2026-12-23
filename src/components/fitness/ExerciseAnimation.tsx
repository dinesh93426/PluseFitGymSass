"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const;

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

export function ExerciseAnimation({
  exerciseName,
  animationKey,
  animationUrl,
  size = "lg",
  fallbackCanvas,
}: ExerciseAnimationProps) {
  const lottieRef = useRef<LottieHandle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [animationData, setAnimationData] = useState<Record<string, unknown> | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [showKinematicsFallback, setShowKinematicsFallback] = useState(false);

  const resolvedUrl = useMemo(() => {
    if (animationUrl?.trim()) return animationUrl.trim();
    return getExpectedLottiePath(animationKey);
  }, [animationUrl, animationKey]);

  useEffect(() => {
    setShowKinematicsFallback(false);
    setIsPlaying(true);
    setSpeed(1);

    if (!resolvedUrl) {
      setAnimationData(null);
      setStatus("missing");
      return;
    }

    const controller = new AbortController();
    setStatus("loading");

    fetch(resolvedUrl, { signal: controller.signal })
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
  }, [resolvedUrl]);

  const togglePlay = () => {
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
              onClick={togglePlay}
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

  // Missing Lottie JSON asset: show honest asset integration placeholder, with optional kinematics preview toggle
  if (showKinematicsFallback && fallbackCanvas) {
    return (
      <div className="space-y-2">
        {fallbackCanvas}
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
          <span>2D Kinematics preview (Lottie asset pending: {resolvedUrl || "unmapped"})</span>
          <button
            type="button"
            onClick={() => setShowKinematicsFallback(false)}
            className="font-semibold underline"
          >
            Show placeholder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBD7CE] bg-[#F8FAF7] px-4 text-center ${containerHeight}`}
    >
      <AlertCircle className="h-6 w-6 text-amber-600" />
      <p className="text-xs font-bold text-[#202C2B]">Lottie animation asset not added yet</p>
      <p className="max-w-xs text-[11px] text-[#6B7A74]">
        {resolvedUrl ? (
          <>
            Expected asset: <code className="rounded bg-white px-1 py-0.5 text-[10px]">{resolvedUrl}</code>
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
