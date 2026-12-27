"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  Dumbbell,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { ExerciseAnimation, useExerciseVideo } from "./ExerciseAnimation";
import { Realistic2DCharacterCanvas } from "./Realistic2DCharacterCanvas";

export interface ExerciseModalItem {
  id?: string;
  exerciseName: string;
  category?: string | null;
  muscleGroup?: string | null;
  focusAreas?: string[] | null;
  equipment?: string | null;
  difficulty?: string | null;
  instructions?: string | null;
  sets?: number | null;
  repetitions?: string | null;
  restSeconds?: number | null;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
  animationKey?: string | null;
  animationUrl?: string | null;
  completedToday?: boolean;
}

const KNOWN_ANIMATION_KEYS = new Set([
  "mountain_climber",
  "bench_press",
  "incline_dumbbell_press",
  "chest_fly",
  "triceps_pushdown",
  "triceps_extension",
  "lat_pulldown",
  "seated_cable_row",
  "dumbbell_row",
  "biceps_curl",
  "hammer_curl",
  "squats",
  "bodyweight_squats",
  "leg_press",
  "leg_extension",
  "leg_curl",
  "plank",
  "shoulder_press",
  "lateral_raises",
  "front_raises",
  "shrugs",
  "push_ups",
  "dumbbell_bench_press",
  "lunges",
  "treadmill_walking",
  "jumping_jacks",
  "burpees",
  "walking_lunges",
  "high_knees",
  "bicycle_crunches",
  "calf_raises",
  "barbell_squats",
  "deadlifts",
  "overhead_press",
  "barbell_rows",
  "pull_ups",
  "romanian_deadlifts",
  "treadmill_running",
  "cycling",
  "jump_rope",
  "step_ups",
  "glute_bridges",
  "hip_thrusts",
]);

export function resolveAnimationKeyFromName(name: string): string | null {
  const norm = name
    .trim()
    .toLowerCase()
    .replace(/[-/]/g, " ")
    .replace(/\s+/g, "_");
  if (KNOWN_ANIMATION_KEYS.has(norm)) return norm;
  const aliases: Record<string, string> = {
    mountain_climbers: "mountain_climber",
    barbell_bench_press: "bench_press",
    barbell_back_squat: "barbell_squats",
    squat: "squats",
    pushup: "push_ups",
    push_up: "push_ups",
    cable_row: "seated_cable_row",
    rows: "seated_cable_row",
    bicep_curl: "biceps_curl",
    biceps_curls: "biceps_curl",
    bicep_curls: "biceps_curl",
    dumbbell_shoulder_press: "shoulder_press",
    dumbbell_rows: "dumbbell_row",
    dumbbell_press: "dumbbell_bench_press",
    lateral_raise: "lateral_raises",
    front_raise: "front_raises",
    tricep_pushdown: "triceps_pushdown",
    tricep_extension: "triceps_extension",
    triceps_extensions: "triceps_extension",
    planks: "plank",
  };
  return aliases[norm] ?? null;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function formatClock(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

/**
 * Clean 2D articulated human exercise animator using smooth trigonometric
 * kinematics on a white canvas. Never pretends a static image is animated:
 * unknown exercises without animationKey/animationUrl render an explicit placeholder.
 */
export function ExerciseAnimationCanvas({
  animationKey,
  animationUrl,
  exerciseName,
  size = "lg",
}: {
  animationKey?: string | null;
  animationUrl?: string | null;
  exerciseName: string;
  size?: "sm" | "lg";
}) {
  const [phase, setPhase] = useState(0);

  const normalizedKey = animationKey?.trim().toLowerCase() ?? "";
  const isKnownKey = normalizedKey.length > 0 && KNOWN_ANIMATION_KEYS.has(normalizedKey);

  useEffect(() => {
    if (!isKnownKey) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      setPhase(elapsed * 2.4); // smooth ~2.6s movement cycle
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isKnownKey, normalizedKey]);

  if (animationUrl) {
    return (
      <div
        className={`relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-[#E4EAE5] bg-white ${
          size === "sm" ? "h-28" : "h-64 sm:h-72"
        }`}
      >
        <video
          src={animationUrl}
          autoPlay
          loop
          muted
          playsInline
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  if (!isKnownKey) {
    return (
      <div
        className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBD7CE] bg-[#F8FAF7] px-4 text-center ${
          size === "sm" ? "h-28" : "h-64 sm:h-72"
        }`}
      >
        <Dumbbell className="h-7 w-7 text-[#6B7A74]" />
        <p className="text-xs font-semibold text-[#202C2B]">Animation asset not yet added</p>
        <p className="max-w-xs text-[11px] text-[#6B7A74]">
          2D demonstration for &ldquo;{exerciseName}&rdquo; can be attached later in the Exercise Library.
        </p>
      </div>
    );
  }

  const s = Math.sin(phase);
  const t = (s + 1) / 2; // 0..1 smooth cycle
  const altT = (Math.sin(phase + Math.PI) + 1) / 2;

  const TEAL = "#075B55";
  const MINT = "#12A05C";
  const DARK = "#1E2927";
  const EQUIP = "#64748B";
  const MAT = "#E6EFEA";

  const renderPose = () => {
    switch (normalizedKey) {
      case "mountain_climber": {
        // High plank facing right; alternating knee drive
        const rKneeX = lerp(95, 165, t);
        const rKneeY = lerp(142, 126, t);
        const rFootX = lerp(60, 148, t);
        const rFootY = lerp(152, 146, t);
        const lKneeX = lerp(95, 165, altT);
        const lKneeY = lerp(142, 126, altT);
        const lFootX = lerp(60, 148, altT);
        const lFootY = lerp(152, 146, altT);
        return (
          <g>
            <rect x="40" y="154" width="200" height="6" rx="3" fill={MAT} />
            {/* Back leg */}
            <polyline points={`120,115 ${lKneeX},${lKneeY} ${lFootX},${lFootY}`} fill="none" stroke="#94A3B8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            {/* Torso */}
            <line x1="120" y1="115" x2="190" y2="95" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            {/* Arms */}
            <line x1="190" y1="95" x2="198" y2="152" stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            {/* Front driving leg */}
            <polyline points={`120,115 ${rKneeX},${rKneeY} ${rFootX},${rFootY}`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            {/* Head */}
            <circle cx="208" cy="86" r="12" fill={DARK} />
          </g>
        );
      }

      case "plank": {
        const breathY = lerp(0, 2, t);
        return (
          <g>
            <rect x="40" y="154" width="200" height="6" rx="3" fill={MAT} />
            {/* Legs */}
            <line x1="65" y1="150" x2="132" y2={116 + breathY} stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            {/* Torso */}
            <line x1="132" y1={116 + breathY} x2="196" y2={110 + breathY} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            {/* Forearms */}
            <polyline points={`196,${110 + breathY} 196,150 220,150`} fill="none" stroke={DARK} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="212" cy={98 + breathY} r="12" fill={DARK} />
          </g>
        );
      }

      case "push_ups": {
        const drop = lerp(0, 28, t);
        return (
          <g>
            <rect x="40" y="154" width="200" height="6" rx="3" fill={MAT} />
            <line x1="62" y1="150" x2="128" y2={112 + drop * 0.6} stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1="128" y1={112 + drop * 0.6} x2="194" y2={92 + drop} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <polyline points={`194,${92 + drop} ${204 + drop * 0.25},${122 + drop * 0.5} 196,150`} fill="none" stroke={DARK} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="212" cy={84 + drop} r="12" fill={DARK} />
          </g>
        );
      }

      case "bench_press":
      case "dumbbell_bench_press":
      case "incline_dumbbell_press":
      case "chest_fly": {
        const isIncline = normalizedKey === "incline_dumbbell_press";
        const isFly = normalizedKey === "chest_fly";
        const armReach = lerp(18, 56, t);
        const shoulderX = 158;
        const shoulderY = isIncline ? 105 : 122;
        const hipX = 104;
        const hipY = 128;
        return (
          <g>
            {/* Bench */}
            <rect x="75" y="132" width="120" height="7" rx="3" fill={EQUIP} />
            <line x1="92" y1="139" x2="92" y2="158" stroke={EQUIP} strokeWidth="6" strokeLinecap="round" />
            <line x1="176" y1="139" x2="176" y2="158" stroke={EQUIP} strokeWidth="6" strokeLinecap="round" />
            {/* Legs */}
            <polyline points={`${hipX},${hipY} 75,128 65,156`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            {/* Torso */}
            <line x1={hipX} y1={hipY} x2={shoulderX} y2={shoulderY} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx={shoulderX + 18} cy={shoulderY - 6} r="11" fill={DARK} />
            {/* Arms + weight */}
            {isFly ? (
              <>
                <polyline
                  points={`${shoulderX},${shoulderY} ${shoulderX - lerp(28, 8, t)},${shoulderY - lerp(12, 46, t)}`}
                  fill="none"
                  stroke={DARK}
                  strokeWidth="7"
                  strokeLinecap="round"
                />
                <circle cx={shoulderX - lerp(28, 8, t)} cy={shoulderY - lerp(12, 46, t)} r="6" fill={MINT} />
              </>
            ) : (
              <>
                <line x1={shoulderX} y1={shoulderY} x2={shoulderX - 6} y2={shoulderY - armReach} stroke={DARK} strokeWidth="7" strokeLinecap="round" />
                <line x1={shoulderX - 24} y1={shoulderY - armReach} x2={shoulderX + 12} y2={shoulderY - armReach} stroke={MINT} strokeWidth="5" strokeLinecap="round" />
                <circle cx={shoulderX - 22} cy={shoulderY - armReach} r="5" fill={DARK} />
                <circle cx={shoulderX + 10} cy={shoulderY - armReach} r="5" fill={DARK} />
              </>
            )}
          </g>
        );
      }

      case "squats":
      case "bodyweight_squats": {
        const depth = lerp(0, 38, t);
        const hipY = 98 + depth;
        const hipX = 132 - depth * 0.35;
        const shoulderY = 58 + depth * 0.9;
        const shoulderX = 140 + depth * 0.12;
        return (
          <g>
            <rect x="65" y="158" width="150" height="5" rx="2.5" fill={MAT} />
            {/* Legs */}
            <polyline points={`${hipX},${hipY} ${156 + depth * 0.25},${128 + depth * 0.18} 138,158`} fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            {/* Torso */}
            <line x1={hipX} y1={hipY} x2={shoulderX} y2={shoulderY} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx={shoulderX + 3} cy={shoulderY - 15} r="11" fill={DARK} />
            {/* Arms */}
            {normalizedKey === "squats" ? (
              <>
                <line x1={shoulderX - 22} y1={shoulderY - 2} x2={shoulderX + 26} y2={shoulderY - 2} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
                <circle cx={shoulderX - 22} cy={shoulderY - 2} r="6" fill={DARK} />
                <circle cx={shoulderX + 26} cy={shoulderY - 2} r="6" fill={DARK} />
              </>
            ) : (
              <line x1={shoulderX} y1={shoulderY + 4} x2={shoulderX + 36} y2={shoulderY + 6} stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            )}
          </g>
        );
      }

      case "lunges": {
        const drop = lerp(0, 26, t);
        return (
          <g>
            <rect x="55" y="158" width="170" height="5" rx="2.5" fill={MAT} />
            {/* Back leg */}
            <polyline points={`135,${100 + drop} 102,${134 + drop * 0.6} 85,158`} fill="none" stroke="#94A3B8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            {/* Front leg */}
            <polyline points={`135,${100 + drop} 172,${124 + drop * 0.3} 172,158`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            {/* Torso */}
            <line x1="135" y1={100 + drop} x2="138" y2={58 + drop} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="140" cy={43 + drop} r="11" fill={DARK} />
            <line x1="138" y1={66 + drop} x2="138" y2={98 + drop} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "biceps_curl":
      case "hammer_curl": {
        const handX = lerp(144, 154, t);
        const handY = lerp(104, 62, t);
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <line x1="136" y1="102" x2="136" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="136" y1="102" x2="136" y2="58" stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="138" cy="42" r="11" fill={DARK} />
            <polyline points={`136,64 140,90 ${handX},${handY}`} fill="none" stroke={DARK} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={handX} cy={handY} r="6" fill={MINT} />
          </g>
        );
      }

      case "shoulder_press": {
        const handY = lerp(60, 24, t);
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <line x1="140" y1="102" x2="140" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="140" y1="102" x2="140" y2="58" stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy="42" r="11" fill={DARK} />
            <polyline points={`122,60 112,${handY + 12} 116,${handY}`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <polyline points={`158,60 168,${handY + 12} 164,${handY}`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <circle cx="116" cy={handY} r="5" fill={MINT} />
            <circle cx="164" cy={handY} r="5" fill={MINT} />
          </g>
        );
      }

      case "lateral_raises": {
        const armAngle = lerp(0.15, 1.45, t);
        const dx = Math.sin(armAngle) * 42;
        const dy = Math.cos(armAngle) * 42;
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <line x1="140" y1="102" x2="140" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="140" y1="102" x2="140" y2="58" stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy="42" r="11" fill={DARK} />
            <line x1="130" y1="62" x2={130 - dx} y2={62 + dy} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <line x1="150" y1="62" x2={150 + dx} y2={62 + dy} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <circle cx={130 - dx} cy={62 + dy} r="5" fill={MINT} />
            <circle cx={150 + dx} cy={62 + dy} r="5" fill={MINT} />
          </g>
        );
      }

      case "front_raises": {
        const raise = lerp(0, 44, t);
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <line x1="128" y1="102" x2="128" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="128" y1="102" x2="128" y2="58" stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="130" cy="42" r="11" fill={DARK} />
            <line x1="128" y1="62" x2={134 + raise} y2={100 - raise * 0.9} stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            <circle cx={134 + raise} cy={100 - raise * 0.9} r="6" fill={MINT} />
          </g>
        );
      }

      case "shrugs": {
        const lift = lerp(0, 10, t);
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <line x1="140" y1="102" x2="140" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="140" y1="102" x2="140" y2={58 - lift} stroke={TEAL} strokeWidth="12" strokeLinecap="round" />
            <circle cx="140" cy="40" r="11" fill={DARK} />
            <line x1="124" y1={62 - lift} x2="120" y2={98 - lift} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <line x1="156" y1={62 - lift} x2="160" y2={98 - lift} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <circle cx="120" cy={100 - lift} r="6" fill={MINT} />
            <circle cx="160" cy={100 - lift} r="6" fill={MINT} />
          </g>
        );
      }

      case "lat_pulldown": {
        const barY = lerp(28, 66, t);
        return (
          <g>
            {/* Machine frame */}
            <line x1="140" y1="18" x2="140" y2={barY} stroke={EQUIP} strokeWidth="2.5" />
            <rect x="108" y="118" width="64" height="7" rx="3" fill={EQUIP} />
            {/* Seated body */}
            <polyline points="140,116 116,120 116,156" fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="140" y1="116" x2="140" y2="70" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="140" cy="54" r="11" fill={DARK} />
            {/* Arms + bar */}
            <polyline points={`128,72 114,${barY + 12} 116,${barY}`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <polyline points={`152,72 166,${barY + 12} 164,${barY}`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <line x1="106" y1={barY} x2="174" y2={barY} stroke={MINT} strokeWidth="5" strokeLinecap="round" />
          </g>
        );
      }

      case "seated_cable_row": {
        const pullX = lerp(168, 128, t);
        return (
          <g>
            <rect x="85" y="132" width="110" height="7" rx="3" fill={EQUIP} />
            <line x1="210" y1="112" x2={pullX} y2="104" stroke={EQUIP} strokeWidth="2.5" />
            <line x1="116" y1="128" x2="188" y2="128" stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1="116" y1="128" x2="112" y2="82" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="112" cy="66" r="11" fill={DARK} />
            <polyline points={`114,88 ${pullX - 12},110 ${pullX},104`} fill="none" stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            <circle cx={pullX} cy={104} r="5" fill={MINT} />
          </g>
        );
      }

      case "dumbbell_row": {
        const handY = lerp(128, 92, t);
        return (
          <g>
            <rect x="75" y="128" width="90" height="7" rx="3" fill={EQUIP} />
            <line x1="102" y1="96" x2="88" y2="154" stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1="102" y1="96" x2="164" y2="88" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="178" cy="82" r="11" fill={DARK} />
            <line x1="160" y1="92" x2="160" y2="128" stroke="#94A3B8" strokeWidth="6" strokeLinecap="round" />
            <polyline points={`154,92 146,${handY - 8} 150,${handY}`} fill="none" stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            <circle cx="150" cy={handY} r="6" fill={MINT} />
          </g>
        );
      }

      case "triceps_pushdown": {
        const handY = lerp(74, 114, t);
        return (
          <g>
            <line x1="172" y1="22" x2="172" y2={handY} stroke={EQUIP} strokeWidth="2.5" />
            <line x1="128" y1="102" x2="128" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="128" y1="102" x2="132" y2="58" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="134" cy="42" r="11" fill={DARK} />
            <polyline points={`132,64 136,88 168,${handY}`} fill="none" stroke={DARK} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="168" cy={handY} r="5" fill={MINT} />
          </g>
        );
      }

      case "triceps_extension": {
        const handY = lerp(42, 16, t);
        return (
          <g>
            <line x1="140" y1="102" x2="140" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="140" y1="102" x2="140" y2="58" stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy="42" r="11" fill={DARK} />
            <polyline points={`138,60 138,32 138,${handY}`} fill="none" stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            <circle cx="138" cy={handY} r="6" fill={MINT} />
          </g>
        );
      }

      case "leg_press": {
        const sledOffset = lerp(0, 34, t);
        return (
          <g>
            <line x1="78" y1="138" x2="140" y2="108" stroke={EQUIP} strokeWidth="7" strokeLinecap="round" />
            <line x1="100" y1="126" x2="100" y2="86" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="96" cy="70" r="11" fill={DARK} />
            <polyline points={`102,124 ${132 + sledOffset * 0.4},${104 - sledOffset * 0.25} ${156 + sledOffset},${76 - sledOffset * 0.45}`} fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <line x1={154 + sledOffset} y1={62 - sledOffset * 0.45} x2={166 + sledOffset} y2={92 - sledOffset * 0.45} stroke={EQUIP} strokeWidth="8" strokeLinecap="round" />
          </g>
        );
      }

      case "leg_extension": {
        const footX = lerp(152, 198, t);
        const footY = lerp(146, 112, t);
        return (
          <g>
            <rect x="92" y="114" width="66" height="7" rx="3" fill={EQUIP} />
            <line x1="104" y1="114" x2="104" y2="70" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="104" cy="54" r="11" fill={DARK} />
            <polyline points={`106,112 150,112 ${footX},${footY}`} fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={footX} cy={footY} r="5" fill={EQUIP} />
          </g>
        );
      }

      case "leg_curl": {
        const heelX = lerp(96, 146, t);
        const heelY = lerp(124, 92, t);
        return (
          <g>
            <rect x="92" y="128" width="108" height="7" rx="3" fill={EQUIP} />
            <line x1="142" y1="124" x2="192" y2="122" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="206" cy="116" r="11" fill={DARK} />
            <polyline points={`142,124 102,124 ${heelX},${heelY}`} fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      }

      case "treadmill_walking":
      case "treadmill_running": {
        const isRun = normalizedKey === "treadmill_running";
        const stride = Math.sin(phase * (isRun ? 1.5 : 1)) * (isRun ? 28 : 20);
        const bounce = isRun ? Math.abs(Math.sin(phase * 1.5)) * 6 : 0;
        return (
          <g>
            <line x1="82" y1="154" x2="196" y2="146" stroke={EQUIP} strokeWidth="7" strokeLinecap="round" />
            <line x1="186" y1="146" x2="176" y2="92" stroke={EQUIP} strokeWidth="5" strokeLinecap="round" />
            <line x1="134" y1={100 - bounce} x2={134 + stride} y2="148" stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1="134" y1={100 - bounce} x2={134 - stride} y2="148" stroke="#94A3B8" strokeWidth="8" strokeLinecap="round" />
            <line x1="134" y1={100 - bounce} x2={isRun ? 142 : 138} y2={56 - bounce} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx={isRun ? 144 : 140} cy={40 - bounce} r="11" fill={DARK} />
            <line x1={isRun ? 142 : 138} y1={66 - bounce} x2="164" y2={90 - bounce} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "jumping_jacks": {
        const legSpread = lerp(4, 28, t);
        const armY = lerp(96, 22, t);
        const armSpread = lerp(16, 36, t);
        const jumpY = lerp(0, 10, t);
        return (
          <g>
            <rect x="65" y="158" width="150" height="5" rx="2.5" fill={MAT} />
            <line x1="140" y1={100 - jumpY} x2={140 - legSpread} y2={156 - jumpY} stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1="140" y1={100 - jumpY} x2={140 + legSpread} y2={156 - jumpY} stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1="140" y1={100 - jumpY} x2="140" y2={56 - jumpY} stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy={40 - jumpY} r="11" fill={DARK} />
            <line x1="132" y1={60 - jumpY} x2={140 - armSpread} y2={armY - jumpY} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <line x1="148" y1={60 - jumpY} x2={140 + armSpread} y2={armY - jumpY} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "high_knees": {
        const lKneeY = lerp(132, 92, t);
        const rKneeY = lerp(132, 92, altT);
        return (
          <g>
            <rect x="70" y="158" width="140" height="5" rx="2.5" fill={MAT} />
            <polyline points={`136,102 158,${lKneeY} 148,${lKneeY + 26}`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points={`136,102 118,${rKneeY} 118,${rKneeY + 26}`} fill="none" stroke="#94A3B8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="136" y1="102" x2="138" y2="56" stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy="40" r="11" fill={DARK} />
            <line x1="138" y1="64" x2="158" y2="86" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "burpees": {
        // Cycles between plank/pushup and standing jump
        const stand = t;
        const hipX = lerp(118, 140, stand);
        const hipY = lerp(128, 96, stand);
        const shoulderX = lerp(182, 140, stand);
        const shoulderY = lerp(110, 52, stand);
        return (
          <g>
            <rect x="45" y="156" width="190" height="5" rx="2.5" fill={MAT} />
            <line x1={hipX} y1={hipY} x2={lerp(66, 134, stand)} y2={lerp(152, 150, stand)} stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1={hipX} y1={hipY} x2={shoulderX} y2={shoulderY} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx={shoulderX + lerp(16, 0, stand)} cy={shoulderY - lerp(8, 16, stand)} r="11" fill={DARK} />
            <line x1={shoulderX} y1={shoulderY} x2={lerp(188, 148, stand)} y2={lerp(152, 24, stand)} stroke={DARK} strokeWidth="7" strokeLinecap="round" />
          </g>
        );
      }

      case "walking_lunges": {
        const step = Math.sin(phase) * 28;
        const drop = Math.abs(Math.sin(phase)) * 18;
        return (
          <g>
            <rect x="45" y="158" width="190" height="5" rx="2.5" fill={MAT} />
            <polyline points={`140,${102 + drop} ${140 - step * 0.7},${132 + drop * 0.4} ${140 - step},158`} fill="none" stroke="#94A3B8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points={`140,${102 + drop} ${140 + step * 0.8},${128 + drop * 0.4} ${140 + step},158`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="140" y1={102 + drop} x2="142" y2={58 + drop} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="144" cy={42 + drop} r="11" fill={DARK} />
          </g>
        );
      }

      case "bicycle_crunches": {
        const rKneeX = lerp(116, 152, t);
        const lKneeX = lerp(116, 152, altT);
        return (
          <g>
            <rect x="45" y="154" width="190" height="6" rx="3" fill={MAT} />
            <line x1="120" y1="142" x2="176" y2={lerp(122, 110, t)} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="190" cy={lerp(116, 102, t)} r="11" fill={DARK} />
            <polyline points={`120,142 ${rKneeX},118 ${rKneeX - 24},120`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points={`120,142 ${lKneeX},126 ${lKneeX - 32},136`} fill="none" stroke="#94A3B8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      }

      case "calf_raises": {
        const lift = lerp(0, 14, t);
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <line x1="140" y1={102 - lift} x2="140" y2={152 - lift} stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="140" y1="158" x2="152" y2="158" stroke={MINT} strokeWidth="6" strokeLinecap="round" />
            <line x1="140" y1={102 - lift} x2="140" y2={58 - lift} stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy={42 - lift} r="11" fill={DARK} />
            <line x1="138" y1={64 - lift} x2="138" y2={104 - lift} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "barbell_squats": {
        const depth = lerp(0, 38, t);
        const hipY = 98 + depth;
        const hipX = 130 - depth * 0.35;
        const shoulderY = 58 + depth * 0.9;
        const shoulderX = 140 + depth * 0.12;
        return (
          <g>
            <rect x="65" y="158" width="150" height="5" rx="2.5" fill={MAT} />
            <polyline points={`${hipX},${hipY} ${156 + depth * 0.25},${128 + depth * 0.18} 138,158`} fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <line x1={hipX} y1={hipY} x2={shoulderX} y2={shoulderY} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx={shoulderX + 3} cy={shoulderY - 15} r="11" fill={DARK} />
            <line x1={shoulderX - 28} y1={shoulderY - 2} x2={shoulderX + 30} y2={shoulderY - 2} stroke={EQUIP} strokeWidth="4.5" strokeLinecap="round" />
            <circle cx={shoulderX - 28} cy={shoulderY - 2} r="7" fill={DARK} />
            <circle cx={shoulderX + 30} cy={shoulderY - 2} r="7" fill={DARK} />
          </g>
        );
      }

      case "deadlifts":
      case "romanian_deadlifts": {
        const hinge = t; // 0 = bent, 1 = standing tall
        const barY = lerp(136, 98, hinge);
        const shoulderX = lerp(164, 140, hinge);
        const shoulderY = lerp(90, 56, hinge);
        const hipX = lerp(112, 136, hinge);
        const hipY = lerp(102, 98, hinge);
        return (
          <g>
            <rect x="65" y="158" width="150" height="5" rx="2.5" fill={MAT} />
            <polyline points={`${hipX},${hipY} 142,130 142,158`} fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <line x1={hipX} y1={hipY} x2={shoulderX} y2={shoulderY} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx={shoulderX + 12} cy={shoulderY - 12} r="11" fill={DARK} />
            <line x1={shoulderX} y1={shoulderY + 4} x2="152" y2={barY} stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            <line x1="126" y1={barY} x2="178" y2={barY} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
            <circle cx="126" cy={barY} r="7" fill={DARK} />
            <circle cx="178" cy={barY} r="7" fill={DARK} />
          </g>
        );
      }

      case "overhead_press": {
        const barY = lerp(56, 18, t);
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <line x1="140" y1="102" x2="140" y2="158" stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="140" y1="102" x2="140" y2="58" stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy="42" r="11" fill={DARK} />
            <polyline points={`122,60 112,${barY + 14} 116,${barY}`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <polyline points={`158,60 168,${barY + 14} 164,${barY}`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <line x1="102" y1={barY} x2="178" y2={barY} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
            <circle cx="102" cy={barY} r="6" fill={DARK} />
            <circle cx="178" cy={barY} r="6" fill={DARK} />
          </g>
        );
      }

      case "barbell_rows": {
        const barY = lerp(124, 92, t);
        return (
          <g>
            <rect x="65" y="158" width="150" height="5" rx="2.5" fill={MAT} />
            <polyline points="116,104 128,132 128,158" fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="116" y1="104" x2="168" y2="86" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="182" cy="80" r="11" fill={DARK} />
            <line x1="162" y1="90" x2="156" y2={barY} stroke={DARK} strokeWidth="7" strokeLinecap="round" />
            <line x1="132" y1={barY} x2="180" y2={barY} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
            <circle cx="132" cy={barY} r="6" fill={DARK} />
            <circle cx="180" cy={barY} r="6" fill={DARK} />
          </g>
        );
      }

      case "pull_ups": {
        const pull = lerp(0, 32, t);
        return (
          <g>
            <line x1="88" y1="24" x2="192" y2="24" stroke={EQUIP} strokeWidth="6" strokeLinecap="round" />
            <line x1="140" y1={116 - pull} x2="140" y2={156 - pull} stroke={MINT} strokeWidth="8" strokeLinecap="round" />
            <line x1="140" y1={116 - pull} x2="140" y2={72 - pull} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="140" cy={56 - pull} r="11" fill={DARK} />
            <polyline points={`128,${74 - pull} 112,${48 - pull * 0.5} 114,24`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <polyline points={`152,${74 - pull} 168,${48 - pull * 0.5} 166,24`} fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "cycling": {
        const pedalAngle = phase * 2;
        const px = 152 + Math.cos(pedalAngle) * 14;
        const py = 136 + Math.sin(pedalAngle) * 14;
        return (
          <g>
            <circle cx="152" cy="136" r="16" fill="none" stroke={EQUIP} strokeWidth="4" />
            <line x1="108" y1="126" x2="108" y2="156" stroke={EQUIP} strokeWidth="5" strokeLinecap="round" />
            <line x1="168" y1="90" x2="164" y2="156" stroke={EQUIP} strokeWidth="5" strokeLinecap="round" />
            <polyline points={`108,116 134,122 ${px},${py}`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="108" y1="116" x2="132" y2="74" stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="138" cy="58" r="11" fill={DARK} />
            <line x1="132" y1="78" x2="166" y2="90" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "jump_rope": {
        const jump = Math.abs(Math.sin(phase * 1.5)) * 12;
        const ropeY = 100 + Math.sin(phase * 3) * 60;
        return (
          <g>
            <rect x="75" y="158" width="130" height="5" rx="2.5" fill={MAT} />
            <path d={`M 106,${94 - jump} Q 140,${ropeY} 174,${94 - jump}`} fill="none" stroke={EQUIP} strokeWidth="2.5" />
            <line x1="140" y1={102 - jump} x2="140" y2={154 - jump} stroke={MINT} strokeWidth="9" strokeLinecap="round" />
            <line x1="140" y1={102 - jump} x2="140" y2={58 - jump} stroke={TEAL} strokeWidth="11" strokeLinecap="round" />
            <circle cx="140" cy={42 - jump} r="11" fill={DARK} />
            <line x1="128" y1={66 - jump} x2="106" y2={94 - jump} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
            <line x1="152" y1={66 - jump} x2="174" y2={94 - jump} stroke={DARK} strokeWidth="6" strokeLinecap="round" />
          </g>
        );
      }

      case "step_ups": {
        const lift = lerp(0, 28, t);
        return (
          <g>
            <rect x="134" y="130" width="54" height="28" rx="4" fill={EQUIP} />
            <polyline points={`116,${102 - lift} 142,${114 - lift * 0.5} 152,${130}`} fill="none" stroke={MINT} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="116" y1={102 - lift} x2="106" y2={158 - lift} stroke="#94A3B8" strokeWidth="8" strokeLinecap="round" />
            <line x1="116" y1={102 - lift} x2="122" y2={58 - lift} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="124" cy={42 - lift} r="11" fill={DARK} />
          </g>
        );
      }

      case "glute_bridges":
      case "hip_thrusts": {
        const isThrust = normalizedKey === "hip_thrusts";
        const lift = lerp(0, 26, t);
        const shoulderY = isThrust ? 112 : 148;
        return (
          <g>
            <rect x="45" y="154" width="190" height="6" rx="3" fill={MAT} />
            {isThrust && <rect x="176" y="114" width="42" height="40" rx="4" fill={EQUIP} />}
            <polyline points={`82,150 104,122 136,${144 - lift}`} fill="none" stroke={MINT} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="136" y1={144 - lift} x2="186" y2={shoulderY} stroke={TEAL} strokeWidth="10" strokeLinecap="round" />
            <circle cx="200" cy={shoulderY - 8} r="11" fill={DARK} />
            {isThrust && <circle cx="136" cy={140 - lift} r="7" fill={DARK} />}
          </g>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div
      className={`relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-[#E4EAE5] bg-white ${
        size === "sm" ? "h-28" : "h-64 sm:h-72"
      }`}
    >
      <svg viewBox="0 0 280 180" className="h-full w-full max-w-[340px]" aria-label={`${exerciseName} 2D animation`}>
        {renderPose()}
      </svg>
    </div>
  );
}

export function ExerciseDetailModal({
  exercises,
  initialIndex = 0,
  onClose,
  onToggleComplete,
  savingProgress = false,
}: {
  exercises: ExerciseModalItem[];
  initialIndex?: number;
  onClose: () => void;
  onToggleComplete?: (item: ExerciseModalItem, targetSets: number, targetReps: string) => Promise<void> | void;
  savingProgress?: boolean;
}) {
  const [index, setIndex] = useState(Math.max(0, Math.min(initialIndex, exercises.length - 1)));
  const [tab, setTab] = useState<"animation" | "muscles" | "howto">("animation");

  const current = exercises[index];
  const { videoUrl, hasVideo, markVideoUnavailable } = useExerciseVideo(
    current?.exerciseName,
    current?.animationUrl
  );

  const defaultDuration = current?.durationSeconds ?? (current?.durationMinutes ? current.durationMinutes * 60 : 30);
  const [durationSec, setDurationSec] = useState<number>(defaultDuration);
  const [setsCount, setSetsCount] = useState<number>(current?.sets ?? 3);

  useEffect(() => {
    if (!current) return;
    setDurationSec(current.durationSeconds ?? (current.durationMinutes ? current.durationMinutes * 60 : 30));
    setSetsCount(current.sets ?? 3);
  }, [index, current]);

  const instructionSteps = useMemo(() => {
    if (!current?.instructions) return [];
    return current.instructions
      .split(/\.\s+|\n+/)
      .map((s) => s.trim().replace(/\.$/, ""))
      .filter(Boolean);
  }, [current?.instructions]);

  const focusAreas = useMemo(() => {
    if (current?.focusAreas && current.focusAreas.length > 0) return current.focusAreas;
    if (current?.muscleGroup) return [current.muscleGroup];
    return [];
  }, [current]);

  if (!current) return null;

  const isTimed = Boolean(current.durationSeconds || current.durationMinutes);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E4EAE5] px-5 py-4">
          <div className="min-w-0 pr-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#075B55]">
              {current.category || "Exercise"} {current.equipment ? `• ${current.equipment}` : ""}
            </p>
            <h2 className="truncate text-lg font-extrabold uppercase tracking-tight text-[#202C2B]">
              {current.exerciseName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close exercise modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4EAE5] bg-[#F8FAF7] text-[#202C2B] hover:bg-[#EEF2EA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F4F5E9] p-1">
            {(
              [
                { id: "animation", label: hasVideo ? "3D Animation" : "2D Animation" },
                { id: "muscles", label: "Muscle Groups" },
                { id: "howto", label: "How to Do" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? "bg-[#075B55] text-white shadow-xs"
                    : "text-[#51605A] hover:text-[#202C2B]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "animation" && (
            <>
              <ExerciseAnimation
                exerciseName={current.exerciseName}
                animationKey={current.animationKey}
                animationUrl={current.animationUrl}
                resolvedVideoUrl={videoUrl}
                videoProbeReady
                onVideoUnavailable={markVideoUnavailable}
                size="lg"
                fallbackCanvas={
                  <Realistic2DCharacterCanvas
                    animationKey={current.animationKey}
                    exerciseName={current.exerciseName}
                    size="lg"
                  />
                }
              />

              {/* Duration / Sets & Reps with +/- controls */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#E4EAE5] bg-[#F8FAF7] p-3.5">
                <div className="flex flex-col justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7A74]">
                    {isTimed ? "Duration" : "Sets"}
                  </span>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        isTimed
                          ? setDurationSec((v) => Math.max(5, v - 5))
                          : setSetsCount((v) => Math.max(1, v - 1))
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4DDD6] bg-white text-[#202C2B] hover:bg-[#EEF2EA]"
                      aria-label="Decrease"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[56px] text-center text-base font-bold text-[#202C2B]">
                      {isTimed ? formatClock(durationSec) : `${setsCount} sets`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        isTimed
                          ? setDurationSec((v) => Math.min(3600, v + 5))
                          : setSetsCount((v) => Math.min(20, v + 1))
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4DDD6] bg-white text-[#202C2B] hover:bg-[#EEF2EA]"
                      aria-label="Increase"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between border-l border-[#E4EAE5] pl-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7A74]">
                    {isTimed ? "Sets • Rest" : "Reps • Rest"}
                  </span>
                  <p className="mt-1.5 text-sm font-bold text-[#075B55]">
                    {isTimed
                      ? `${setsCount} sets • ${current.restSeconds ?? 45}s rest`
                      : `${current.repetitions || "12 reps"} • ${current.restSeconds ?? 60}s rest`}
                  </p>
                </div>
              </div>

              {/* Instructions preview */}
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7A74]">Instructions</h3>
                <p className="text-sm leading-relaxed text-[#202C2B]">
                  {current.instructions || "Follow controlled form and steady breathing throughout each repetition."}
                </p>
              </div>

              {/* Focus Areas */}
              {focusAreas.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7A74]">Focus Areas</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {focusAreas.map((area) => (
                      <span
                        key={area}
                        className="rounded-full border border-[#CBE0D6] bg-[#EEF6F2] px-3 py-1 text-xs font-semibold text-[#075B55]"
                      >
                        {area}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "muscles" && (
            <div className="space-y-4 rounded-2xl border border-[#E4EAE5] bg-[#F8FAF7] p-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#6B7A74]">Primary Muscle Group</p>
                <p className="mt-1 text-base font-bold text-[#202C2B]">
                  {current.muscleGroup || focusAreas[0] || "Full Body"}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#6B7A74]">Target Focus Areas</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {focusAreas.map((area) => (
                    <span
                      key={area}
                      className="rounded-xl border border-[#CBE0D6] bg-white px-3 py-1.5 text-xs font-semibold text-[#075B55]"
                    >
                      {area}
                    </span>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                <div className="rounded-xl bg-white p-3">
                  <p className="text-[#6B7A74]">Equipment</p>
                  <p className="mt-0.5 font-semibold text-[#202C2B]">{current.equipment || "Bodyweight"}</p>
                </div>
                <div className="rounded-xl bg-white p-3">
                  <p className="text-[#6B7A74]">Difficulty</p>
                  <p className="mt-0.5 font-semibold text-[#202C2B]">{current.difficulty || "Intermediate"}</p>
                </div>
              </div>
            </div>
          )}

          {tab === "howto" && (
            <div className="space-y-3 rounded-2xl border border-[#E4EAE5] bg-[#F8FAF7] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#075B55]">
                <Clock className="h-4 w-4" />
                Step-by-step Execution
              </div>
              {instructionSteps.length > 0 ? (
                <ol className="space-y-2.5">
                  {instructionSteps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-[#202C2B]">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#075B55] text-[11px] font-bold text-white">
                        {i + 1}
                      </span>
                      <span>{step}.</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-[#51605A]">
                  Maintain a neutral spine, control the eccentric phase, and rest {current.restSeconds ?? 60} seconds
                  between sets.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer: Prev / Position / Next + Optional Mark Completed */}
        <div className="border-t border-[#E4EAE5] bg-[#FAFBF7] px-5 py-3.5">
          {onToggleComplete && (
            <button
              type="button"
              disabled={savingProgress}
              onClick={() => onToggleComplete(current, setsCount, current.repetitions || "12")}
              className={`mb-3 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                current.completedToday
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "bg-[#075B55] text-white hover:bg-[#0B7168]"
              } disabled:opacity-60`}
            >
              {current.completedToday ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Completed Today (Tap to Undo)
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  {savingProgress ? "Saving..." : "Mark Exercise Completed"}
                </>
              )}
            </button>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={index <= 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E4EAE5] bg-white px-3.5 py-2 text-xs font-semibold text-[#202C2B] hover:bg-[#EEF2EA] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            <span className="text-xs font-bold text-[#6B7A74]">
              {index + 1} / {exercises.length}
            </span>
            <button
              type="button"
              disabled={index >= exercises.length - 1}
              onClick={() => setIndex((i) => Math.min(exercises.length - 1, i + 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E4EAE5] bg-white px-3.5 py-2 text-xs font-semibold text-[#202C2B] hover:bg-[#EEF2EA] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
