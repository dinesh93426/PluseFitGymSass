"use client";

import React, { useEffect, useState } from "react";
import { Dumbbell, Pause, Play } from "lucide-react";
import { CHARACTER_PALETTE } from "./FlatVectorCharacter";
import { FLAT_VECTOR_SCENE_KEYS, FlatVectorExerciseScene } from "./exerciseScenes";

const KNOWN_KEYS = new Set([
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

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

/** Smooth ease-in-out sine curve 0..1 */
function smoothCycle(phase: number, offset = 0) {
  return (Math.sin(phase + offset) + 1) / 2;
}

/** Renders a tapered anatomical limb segment between two joints */
function Limb({
  x1,
  y1,
  x2,
  y2,
  r1,
  r2,
  fill,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  r1: number;
  r2: number;
  fill: string;
}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const p1x = x1 + nx * r1;
  const p1y = y1 + ny * r1;
  const p2x = x2 + nx * r2;
  const p2y = y2 + ny * r2;
  const p3x = x2 - nx * r2;
  const p3y = y2 - ny * r2;
  const p4x = x1 - nx * r1;
  const p4y = y1 - ny * r1;
  return (
    <g>
      <polygon points={`${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y} ${p4x},${p4y}`} fill={fill} />
      <circle cx={x1} cy={y1} r={r1} fill={fill} />
      <circle cx={x2} cy={y2} r={r2} fill={fill} />
    </g>
  );
}

/** Renders a realistic 2D athletic sneaker */
function Sneaker({ x, y, dir = 1, fill = "#12A05C" }: { x: number; y: number; dir?: 1 | -1; fill?: string }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${dir}, 1)`}>
      <path d="M -5,-4 L 5,-4 L 11,1 C 12,2 12,4 10,4 L -6,4 C -7,4 -7,0 -5,-4 Z" fill={fill} />
      <rect x="-6.5" y="2.5" width="18" height="2.2" rx="1.1" fill="#FFFFFF" />
    </g>
  );
}

/** Renders a realistic 2D athletic head with hair and neck */
function Head({ cx, cy, facing = 1 }: { cx: number; cy: number; facing?: 1 | -1 | 0 }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="10.5" fill="#F1C29B" />
      {facing === 0 ? (
        <path d={`M ${cx - 10.5},${cy - 2} C ${cx - 11},${cy - 13} ${cx + 11},${cy - 13} ${cx + 10.5},${cy - 2} C ${cx + 7},${cy - 7} ${cx - 7},${cy - 7} ${cx - 10.5},${cy - 2} Z`} fill="#1E293B" />
      ) : (
        <path
          d={
            facing > 0
              ? `M ${cx - 10.5},${cy + 1} C ${cx - 12},${cy - 12} ${cx + 9},${cy - 14} ${cx + 10},${cy - 3} C ${cx + 3},${cy - 6} ${cx - 4},${cy - 5} ${cx - 10.5},${cy + 1} Z`
              : `M ${cx + 10.5},${cy + 1} C ${cx + 12},${cy - 12} ${cx - 9},${cy - 14} ${cx - 10},${cy - 3} C ${cx - 3},${cy - 6} ${cx + 4},${cy - 5} ${cx + 10.5},${cy + 1} Z`
          }
          fill="#1E293B"
        />
      )}
    </g>
  );
}

/** Renders a hex dumbbell */
function DumbbellProp({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-8" y="-2" width="16" height="4" rx="1.5" fill="#475569" />
      <rect x="-10" y="-5" width="4.5" height="10" rx="1.5" fill="#1E293B" />
      <rect x="5.5" y="-5" width="4.5" height="10" rx="1.5" fill="#1E293B" />
    </g>
  );
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const;

export function Realistic2DCharacterCanvas({
  animationKey,
  exerciseName,
  size = "lg",
}: {
  animationKey?: string | null;
  exerciseName: string;
  size?: "sm" | "lg";
}) {
  const [phase, setPhase] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);

  const normalizedNameKey = exerciseName.trim().toLowerCase().replace(/[-/]/g, " ").replace(/\s+/g, "_");
  const key = animationKey?.trim().toLowerCase() || (KNOWN_KEYS.has(normalizedNameKey) ? normalizedNameKey : "");
  const isKnown = key.length > 0 && KNOWN_KEYS.has(key);
  const useFlatVectorScene = FLAT_VECTOR_SCENE_KEYS.has(key);

  useEffect(() => {
    setPhase(0);
    setIsPlaying(true);
  }, [key]);

  useEffect(() => {
    if (!isKnown || !isPlaying) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPhase((p) => p + dt * 2.5 * speed);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isKnown, isPlaying, speed]);

  if (!isKnown) {
    return (
      <div
        className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBD7CE] bg-[#F8FAF7] px-4 text-center ${
          size === "sm" ? "h-28" : "h-64 sm:h-72"
        }`}
      >
        <Dumbbell className="h-7 w-7 text-[#6B7A74]" />
        <p className="text-xs font-semibold text-[#202C2B]">Animation asset not yet added</p>
        <p className="max-w-xs text-[11px] text-[#6B7A74]">
          2D demonstration for &ldquo;{exerciseName}&rdquo; is not available yet.
        </p>
      </div>
    );
  }

  const t = smoothCycle(phase);
  const altT = smoothCycle(phase, Math.PI);

  // Consistent VYQORA athletic character palette
  const SKIN = "#F1C29B";
  const SKIN_BACK = "#DCA77F";
  const TOP = "#075B55";
  const TOP_BACK = "#05443F";
  const SHORTS = "#1E293B";
  const SHORTS_BACK = "#334155";
  const EQUIP = "#475569";
  const PLATE = "#1E293B";
  const MAT = "#DCE8E2";
  const SHADOW = "rgba(15, 23, 42, 0.08)";

  const renderCharacter = () => {
    switch (key) {
      case "mountain_climber": {
        const rKneeX = lerp(96, 166, t);
        const rKneeY = lerp(136, 122, t);
        const rFootX = lerp(58, 152, t);
        const rFootY = lerp(152, 146, t);
        const lKneeX = lerp(96, 166, altT);
        const lKneeY = lerp(136, 122, altT);
        const lFootX = lerp(58, 152, altT);
        const lFootY = lerp(152, 146, altT);
        return (
          <g>
            <ellipse cx="140" cy="158" rx="95" ry="5" fill={SHADOW} />
            <rect x="38" y="155" width="204" height="5" rx="2.5" fill={MAT} />
            {/* Far arm & leg */}
            <Limb x1={186} y1={98} x2={192} y2={125} r1={5} r2={4} fill={SKIN_BACK} />
            <Limb x1={192} y1={125} x2={194} y2={153} r1={4} r2={3.5} fill={SKIN_BACK} />
            <Limb x1={116} y1={116} x2={lKneeX} y2={lKneeY} r1={7} r2={5.5} fill={SHORTS_BACK} />
            <Limb x1={lKneeX} y1={lKneeY} x2={lFootX} y2={lFootY} r1={5.5} r2={4} fill={SKIN_BACK} />
            <Sneaker x={lFootX} y={lFootY} fill="#64748B" />
            {/* Torso */}
            <Limb x1={116} y1={116} x2={188} y2={95} r1={9} r2={11} fill={TOP} />
            {/* Near leg */}
            <Limb x1={116} y1={116} x2={rKneeX} y2={rKneeY} r1={7.5} r2={5.5} fill={SHORTS} />
            <Limb x1={rKneeX} y1={rKneeY} x2={rFootX} y2={rFootY} r1={5.5} r2={4} fill={SKIN} />
            <Sneaker x={rFootX} y={rFootY} />
            {/* Near arm */}
            <Limb x1={188} y1={95} x2={198} y2={124} r1={5.5} r2={4.5} fill={SKIN} />
            <Limb x1={198} y1={124} x2={200} y2={153} r1={4.5} r2={3.5} fill={SKIN} />
            <Head cx={208} cy={86} facing={1} />
          </g>
        );
      }

      case "plank": {
        const breath = lerp(0, 1.8, t);
        return (
          <g>
            <ellipse cx="140" cy="158" rx="95" ry="5" fill={SHADOW} />
            <rect x="38" y="155" width="204" height="5" rx="2.5" fill={MAT} />
            <Limb x1={126} y1={118 + breath} x2={94} y2={134 + breath * 0.5} r1={7.5} r2={5.5} fill={SHORTS} />
            <Limb x1={94} y1={134 + breath * 0.5} x2={64} y2={152} r1={5.5} r2={4} fill={SKIN} />
            <Sneaker x={64} y={152} />
            <Limb x1={126} y1={118 + breath} x2={194} y2={108 + breath} r1={9} r2={11} fill={TOP} />
            <Limb x1={194} y1={108 + breath} x2={194} y2={150} r1={5.5} r2={4.5} fill={SKIN} />
            <Limb x1={194} y1={150} x2={220} y2={151} r1={4.5} r2={3.5} fill={SKIN} />
            <Head cx={213} cy={97 + breath} facing={1} />
          </g>
        );
      }

      case "push_ups": {
        const drop = lerp(0, 26, t);
        return (
          <g>
            <ellipse cx="140" cy="158" rx="95" ry="5" fill={SHADOW} />
            <rect x="38" y="155" width="204" height="5" rx="2.5" fill={MAT} />
            <Limb x1={126} y1={114 + drop * 0.55} x2={94} y2={133 + drop * 0.3} r1={7.5} r2={5.5} fill={SHORTS} />
            <Limb x1={94} y1={133 + drop * 0.3} x2={62} y2={152} r1={5.5} r2={4} fill={SKIN} />
            <Sneaker x={62} y={152} />
            <Limb x1={126} y1={114 + drop * 0.55} x2={192} y2={92 + drop} r1={9} r2={11} fill={TOP} />
            <Limb x1={192} y1={92 + drop} x2={206 + drop * 0.25} y2={122 + drop * 0.45} r1={5.5} r2={4.5} fill={SKIN} />
            <Limb x1={206 + drop * 0.25} y1={122 + drop * 0.45} x2={196} y2={153} r1={4.5} r2={3.5} fill={SKIN} />
            <Head cx={212} cy={84 + drop} facing={1} />
          </g>
        );
      }

      case "bench_press":
      case "dumbbell_bench_press":
      case "incline_dumbbell_press":
      case "chest_fly": {
        const isIncline = key === "incline_dumbbell_press";
        const isFly = key === "chest_fly";
        const reach = lerp(18, 54, t);
        const sX = 158;
        const sY = isIncline ? 102 : 122;
        const hX = 104;
        const hY = 126;
        return (
          <g>
            <ellipse cx="140" cy="160" rx="85" ry="4" fill={SHADOW} />
            {/* Padded Bench */}
            <rect x="74" y="132" width="122" height="8" rx="4" fill={EQUIP} />
            {isIncline && <line x1="138" y1="132" x2="178" y2="104" stroke={EQUIP} strokeWidth="9" strokeLinecap="round" />}
            <line x1="92" y1="140" x2="92" y2="159" stroke={PLATE} strokeWidth="6" strokeLinecap="round" />
            <line x1="176" y1="140" x2="176" y2="159" stroke={PLATE} strokeWidth="6" strokeLinecap="round" />
            {/* Legs */}
            <Limb x1={hX} y1={hY} x2={72} y2={128} r1={7.5} r2={6} fill={SHORTS} />
            <Limb x1={72} y1={128} x2={64} y2={156} r1={5.5} r2={4} fill={SKIN} />
            <Sneaker x={64} y={156} dir={-1} />
            {/* Torso & Head */}
            <Limb x1={hX} y1={hY} x2={sX} y2={sY} r1={9} r2={11} fill={TOP} />
            <Head cx={sX + 18} cy={sY - 6} facing={1} />
            {/* Arm & Weights */}
            {isFly ? (
              <>
                <Limb x1={sX} y1={sY} x2={sX - lerp(26, 6, t)} y2={sY - lerp(12, 46, t)} r1={5.5} r2={4} fill={SKIN} />
                <DumbbellProp x={sX - lerp(26, 6, t)} y={sY - lerp(12, 46, t)} />
              </>
            ) : (
              <>
                <Limb x1={sX} y1={sY} x2={sX - 6} y2={sY - reach * 0.5} r1={5.5} r2={4.5} fill={SKIN} />
                <Limb x1={sX - 6} y1={sY - reach * 0.5} x2={sX - 4} y2={sY - reach} r1={4.5} r2={3.5} fill={SKIN} />
                {key === "bench_press" ? (
                  <g>
                    <line x1={sX - 24} y1={sY - reach} x2={sX + 14} y2={sY - reach} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
                    <circle cx={sX - 22} cy={sY - reach} r="6.5" fill={PLATE} />
                    <circle cx={sX + 12} cy={sY - reach} r="6.5" fill={PLATE} />
                  </g>
                ) : (
                  <DumbbellProp x={sX - 4} y={sY - reach} />
                )}
              </>
            )}
          </g>
        );
      }

      case "squats":
      case "bodyweight_squats":
      case "barbell_squats": {
        const depth = lerp(0, 38, t);
        const hX = 128 - depth * 0.35;
        const hY = 98 + depth;
        const sX = 140 + depth * 0.14;
        const sY = 58 + depth * 0.9;
        const kneeX = 154 + depth * 0.28;
        const kneeY = 128 + depth * 0.16;
        return (
          <g>
            <ellipse cx="140" cy="159" rx="44" ry="4.5" fill={SHADOW} />
            {/* Far leg */}
            <Limb x1={hX - 4} y1={hY} x2={kneeX - 6} y2={kneeY} r1={7.5} r2={5.5} fill={SHORTS_BACK} />
            <Limb x1={kneeX - 6} y1={kneeY} x2={132} y2={156} r1={5.5} r2={4} fill={SKIN_BACK} />
            <Sneaker x={132} y={156} fill="#64748B" />
            {/* Torso */}
            <Limb x1={hX} y1={hY} x2={sX} y2={sY} r1={9.5} r2={11.5} fill={TOP} />
            <Head cx={sX + 3} cy={sY - 15} facing={1} />
            {/* Near leg */}
            <Limb x1={hX} y1={hY} x2={kneeX} y2={kneeY} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={kneeX} y1={kneeY} x2={140} y2={156} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={140} y={156} />
            {/* Arms + Barbell */}
            {key === "bodyweight_squats" ? (
              <Limb x1={sX} y1={sY + 4} x2={sX + 36} y2={sY + 6} r1={5} r2={3.5} fill={SKIN} />
            ) : (
              <g>
                <Limb x1={sX} y1={sY + 4} x2={sX - 8} y2={sY + 18} r1={5} r2={4} fill={SKIN} />
                <Limb x1={sX - 8} y1={sY + 18} x2={sX - 2} y2={sY} r1={4} r2={3.5} fill={SKIN} />
                <line x1={sX - 28} y1={sY - 2} x2={sX + 28} y2={sY - 2} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
                <circle cx={sX - 28} cy={sY - 2} r="7.5" fill={PLATE} />
                <circle cx={sX + 28} cy={sY - 2} r="7.5" fill={PLATE} />
              </g>
            )}
          </g>
        );
      }

      case "shoulder_press":
      case "overhead_press": {
        const handY = lerp(56, 18, t);
        const isBarbell = key === "overhead_press";
        return (
          <g>
            <ellipse cx="140" cy="159" rx="34" ry="4.5" fill={SHADOW} />
            <Limb x1={131} y1={102} x2={130} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Limb x1={149} y1={102} x2={150} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={130} y={156} dir={-1} />
            <Sneaker x={150} y={156} dir={1} />
            {/* Athletic Torso */}
            <Limb x1={140} y1={102} x2={140} y2={58} r1={11} r2={14} fill={TOP} />
            <Head cx={140} cy={41} facing={0} />
            {/* Arms */}
            <Limb x1={124} y1={60} x2={112} y2={lerp(72, 38, t)} r1={5} r2={4} fill={SKIN} />
            <Limb x1={112} y1={lerp(72, 38, t)} x2={116} y2={handY} r1={4} r2={3.5} fill={SKIN} />
            <Limb x1={156} y1={60} x2={168} y2={lerp(72, 38, t)} r1={5} r2={4} fill={SKIN} />
            <Limb x1={168} y1={lerp(72, 38, t)} x2={164} y2={handY} r1={4} r2={3.5} fill={SKIN} />
            {isBarbell ? (
              <g>
                <line x1="100" y1={handY} x2="180" y2={handY} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
                <circle cx="100" cy={handY} r="6.5" fill={PLATE} />
                <circle cx="180" cy={handY} r="6.5" fill={PLATE} />
              </g>
            ) : (
              <>
                <DumbbellProp x={116} y={handY} />
                <DumbbellProp x={164} y={handY} />
              </>
            )}
          </g>
        );
      }

      case "lateral_raises": {
        const angle = lerp(0.18, 1.45, t);
        const dx = Math.sin(angle) * 40;
        const dy = Math.cos(angle) * 40;
        return (
          <g>
            <ellipse cx="140" cy="159" rx="34" ry="4.5" fill={SHADOW} />
            <Limb x1={131} y1={102} x2={130} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Limb x1={149} y1={102} x2={150} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={130} y={156} dir={-1} />
            <Sneaker x={150} y={156} dir={1} />
            <Limb x1={140} y1={102} x2={140} y2={58} r1={11} r2={14} fill={TOP} />
            <Head cx={140} cy={41} facing={0} />
            <Limb x1={124} y1={60} x2={124 - dx} y2={60 + dy} r1={5} r2={3.5} fill={SKIN} />
            <Limb x1={156} y1={60} x2={156 + dx} y2={60 + dy} r1={5} r2={3.5} fill={SKIN} />
            <DumbbellProp x={124 - dx} y={60 + dy} />
            <DumbbellProp x={156 + dx} y={60 + dy} />
          </g>
        );
      }

      case "front_raises": {
        const raise = lerp(0, 42, t);
        return (
          <g>
            <ellipse cx="132" cy="159" rx="30" ry="4.5" fill={SHADOW} />
            <Limb x1={128} y1={102} x2={128} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={128} y={156} />
            <Limb x1={128} y1={102} x2={128} y2={58} r1={10} r2={11.5} fill={TOP} />
            <Head cx={130} cy={41} facing={1} />
            <Limb x1={128} y1={62} x2={134 + raise} y2={100 - raise * 0.9} r1={5} r2={3.5} fill={SKIN} />
            <DumbbellProp x={134 + raise} y={100 - raise * 0.9} />
          </g>
        );
      }

      case "shrugs": {
        const lift = lerp(0, 9, t);
        return (
          <g>
            <ellipse cx="140" cy="159" rx="34" ry="4.5" fill={SHADOW} />
            <Limb x1={131} y1={102} x2={130} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Limb x1={149} y1={102} x2={150} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={130} y={156} dir={-1} />
            <Sneaker x={150} y={156} dir={1} />
            <Limb x1={140} y1={102} x2={140} y2={58 - lift} r1={11} r2={14.5} fill={TOP} />
            <Head cx={140} cy={40} facing={0} />
            <Limb x1={123} y1={60 - lift} x2={118} y2={98 - lift} r1={5} r2={3.5} fill={SKIN} />
            <Limb x1={157} y1={60 - lift} x2={162} y2={98 - lift} r1={5} r2={3.5} fill={SKIN} />
            <DumbbellProp x={118} y={100 - lift} />
            <DumbbellProp x={162} y={100 - lift} />
          </g>
        );
      }

      case "biceps_curl":
      case "hammer_curl": {
        const handX = lerp(142, 152, t);
        const handY = lerp(102, 62, t);
        return (
          <g>
            <ellipse cx="136" cy="159" rx="30" ry="4.5" fill={SHADOW} />
            <Limb x1={134} y1={102} x2={134} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={134} y={156} />
            <Limb x1={134} y1={102} x2={136} y2={58} r1={10} r2={11.5} fill={TOP} />
            <Head cx={138} cy={41} facing={1} />
            <Limb x1={136} y1={62} x2={138} y2={88} r1={5.5} r2={4.5} fill={SKIN} />
            <Limb x1={138} y1={88} x2={handX} y2={handY} r1={4.5} r2={3.5} fill={SKIN} />
            <DumbbellProp x={handX} y={handY} />
          </g>
        );
      }

      case "lunges":
      case "walking_lunges": {
        const drop = lerp(0, 24, t);
        return (
          <g>
            <ellipse cx="136" cy="159" rx="54" ry="4.5" fill={SHADOW} />
            {/* Back leg */}
            <Limb x1={132} y1={100 + drop} x2={102} y2={134 + drop * 0.6} r1={7.5} r2={5.5} fill={SHORTS_BACK} />
            <Limb x1={102} y1={134 + drop * 0.6} x2={84} y2={156} r1={5.5} r2={4} fill={SKIN_BACK} />
            <Sneaker x={84} y={156} fill="#64748B" />
            {/* Torso */}
            <Limb x1={132} y1={100 + drop} x2={136} y2={58 + drop} r1={9.5} r2={11} fill={TOP} />
            <Head cx={138} cy={42 + drop} facing={1} />
            {/* Front leg */}
            <Limb x1={132} y1={100 + drop} x2={170} y2={124 + drop * 0.3} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={170} y1={124 + drop * 0.3} x2={170} y2={156} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={170} y={156} />
            <Limb x1={136} y1={64 + drop} x2={136} y2={98 + drop} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "jumping_jacks": {
        const legSpread = lerp(6, 28, t);
        const armY = lerp(98, 22, t);
        const armSpread = lerp(18, 36, t);
        const jump = lerp(0, 10, t);
        return (
          <g>
            <ellipse cx="140" cy="159" rx={lerp(24, 38, t)} ry="4.5" fill={SHADOW} />
            <Limb x1={134} y1={100 - jump} x2={140 - legSpread} y2={154 - jump} r1={7.5} r2={4.5} fill={SHORTS} />
            <Limb x1={146} y1={100 - jump} x2={140 + legSpread} y2={154 - jump} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={140 - legSpread} y={154 - jump} dir={-1} />
            <Sneaker x={140 + legSpread} y={154 - jump} dir={1} />
            <Limb x1={140} y1={100 - jump} x2={140} y2={56 - jump} r1={10.5} r2={13} fill={TOP} />
            <Head cx={140} cy={40 - jump} facing={0} />
            <Limb x1={127} y1={59 - jump} x2={140 - armSpread} y2={armY - jump} r1={5} r2={3.5} fill={SKIN} />
            <Limb x1={153} y1={59 - jump} x2={140 + armSpread} y2={armY - jump} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "high_knees": {
        const lKneeY = lerp(132, 92, t);
        const rKneeY = lerp(132, 92, altT);
        return (
          <g>
            <ellipse cx="138" cy="159" rx="30" ry="4.5" fill={SHADOW} />
            <Limb x1={136} y1={102} x2={118} y2={rKneeY} r1={7.5} r2={5.5} fill={SHORTS_BACK} />
            <Limb x1={118} y1={rKneeY} x2={118} y2={rKneeY + 26} r1={5.5} r2={4} fill={SKIN_BACK} />
            <Sneaker x={118} y={rKneeY + 26} fill="#64748B" />
            <Limb x1={136} y1={102} x2={138} y2={56} r1={10} r2={11.5} fill={TOP} />
            <Head cx={140} cy={40} facing={1} />
            <Limb x1={136} y1={102} x2={158} y2={lKneeY} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={158} y1={lKneeY} x2={148} y2={lKneeY + 26} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={148} y={lKneeY + 26} />
            <Limb x1={138} y1={62} x2={156} y2={84} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "burpees": {
        const stand = t;
        const hX = lerp(118, 140, stand);
        const hY = lerp(128, 96, stand);
        const sX = lerp(182, 140, stand);
        const sY = lerp(108, 52, stand);
        return (
          <g>
            <ellipse cx="140" cy="158" rx={lerp(85, 32, stand)} ry="4.5" fill={SHADOW} />
            <Limb x1={hX} y1={hY} x2={lerp(66, 134, stand)} y2={lerp(152, 150, stand)} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={lerp(66, 134, stand)} y={lerp(152, 150, stand)} />
            <Limb x1={hX} y1={hY} x2={sX} y2={sY} r1={9.5} r2={11.5} fill={TOP} />
            <Head cx={sX + lerp(16, 0, stand)} cy={sY - lerp(8, 16, stand)} facing={stand > 0.7 ? 0 : 1} />
            <Limb x1={sX} y1={sY} x2={lerp(188, 148, stand)} y2={lerp(152, 22, stand)} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "bicycle_crunches": {
        const rKneeX = lerp(114, 152, t);
        const lKneeX = lerp(114, 152, altT);
        return (
          <g>
            <rect x="42" y="154" width="196" height="5" rx="2.5" fill={MAT} />
            <Limb x1={120} y1={142} x2={lKneeX} y2={126} r1={7.5} r2={5.5} fill={SHORTS_BACK} />
            <Limb x1={lKneeX} y1={126} x2={lKneeX - 30} y2={134} r1={5.5} r2={4} fill={SKIN_BACK} />
            <Limb x1={120} y1={142} x2={176} y2={lerp(122, 110, t)} r1={9.5} r2={11} fill={TOP} />
            <Head cx={190} cy={lerp(116, 102, t)} facing={-1} />
            <Limb x1={120} y1={142} x2={rKneeX} y2={118} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={rKneeX} y1={118} x2={rKneeX - 24} y2={120} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={rKneeX - 24} y={120} dir={-1} />
          </g>
        );
      }

      case "calf_raises": {
        const lift = lerp(0, 14, t);
        return (
          <g>
            <ellipse cx="140" cy="159" rx="28" ry="4" fill={SHADOW} />
            <Limb x1={134} y1={102 - lift} x2={134} y2={152 - lift} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={134} y={154 - lift} />
            <Limb x1={134} y1={102 - lift} x2={136} y2={58 - lift} r1={10} r2={12} fill={TOP} />
            <Head cx={138} cy={41 - lift} facing={1} />
            <Limb x1={136} y1={62 - lift} x2={136} y2={102 - lift} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "deadlifts":
      case "romanian_deadlifts": {
        const hinge = t;
        const barY = lerp(136, 98, hinge);
        const sX = lerp(164, 140, hinge);
        const sY = lerp(90, 56, hinge);
        const hX = lerp(112, 136, hinge);
        const hY = lerp(102, 98, hinge);
        return (
          <g>
            <ellipse cx="140" cy="159" rx="44" ry="4.5" fill={SHADOW} />
            <Limb x1={hX} y1={hY} x2={142} y2={130} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={142} y1={130} x2={142} y2={156} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={142} y={156} />
            <Limb x1={hX} y1={hY} x2={sX} y2={sY} r1={9.5} r2={11.5} fill={TOP} />
            <Head cx={sX + 12} cy={sY - 12} facing={1} />
            <Limb x1={sX} y1={sY + 4} x2={152} y2={barY} r1={5} r2={3.5} fill={SKIN} />
            <line x1="122" y1={barY} x2="182" y2={barY} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
            <circle cx="122" cy={barY} r="8" fill={PLATE} />
            <circle cx="182" cy={barY} r="8" fill={PLATE} />
          </g>
        );
      }

      case "barbell_rows":
      case "dumbbell_row": {
        const barY = lerp(124, 92, t);
        return (
          <g>
            <ellipse cx="140" cy="159" rx="44" ry="4.5" fill={SHADOW} />
            <Limb x1={114} y1={104} x2={128} y2={132} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={128} y1={132} x2={128} y2={156} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={128} y={156} />
            <Limb x1={114} y1={104} x2={168} y2={86} r1={9.5} r2={11.5} fill={TOP} />
            <Head cx={182} cy={80} facing={1} />
            <Limb x1={162} y1={90} x2={156} y2={barY} r1={5} r2={3.5} fill={SKIN} />
            {key === "barbell_rows" ? (
              <g>
                <line x1="130" y1={barY} x2="182" y2={barY} stroke={EQUIP} strokeWidth="4" strokeLinecap="round" />
                <circle cx="130" cy={barY} r="7" fill={PLATE} />
                <circle cx="182" cy={barY} r="7" fill={PLATE} />
              </g>
            ) : (
              <DumbbellProp x={156} y={barY} />
            )}
          </g>
        );
      }

      case "lat_pulldown": {
        const barY = lerp(28, 66, t);
        return (
          <g>
            <line x1="140" y1="16" x2="140" y2={barY} stroke={EQUIP} strokeWidth="2.5" />
            <rect x="106" y="118" width="68" height="8" rx="4" fill={EQUIP} />
            <Limb x1={140} y1={116} x2={116} y2={120} r1={7.5} r2={5.5} fill={SHORTS} />
            <Limb x1={116} y1={120} x2={116} y2={156} r1={5.5} r2={4} fill={SKIN} />
            <Sneaker x={116} y={156} dir={-1} />
            <Limb x1={140} y1={116} x2={140} y2={70} r1={10.5} r2={13} fill={TOP} />
            <Head cx={140} cy={53} facing={0} />
            <Limb x1={127} y1={72} x2={114} y2={barY} r1={5} r2={3.5} fill={SKIN} />
            <Limb x1={153} y1={72} x2={166} y2={barY} r1={5} r2={3.5} fill={SKIN} />
            <line x1="102" y1={barY} x2="178" y2={barY} stroke={PLATE} strokeWidth="4.5" strokeLinecap="round" />
          </g>
        );
      }

      case "pull_ups": {
        const pull = lerp(0, 32, t);
        return (
          <g>
            <line x1="86" y1="22" x2="194" y2="22" stroke={PLATE} strokeWidth="6" strokeLinecap="round" />
            <Limb x1={134} y1={116 - pull} x2={134} y2={154 - pull} r1={7} r2={4.5} fill={SHORTS} />
            <Limb x1={146} y1={116 - pull} x2={146} y2={154 - pull} r1={7} r2={4.5} fill={SHORTS} />
            <Sneaker x={134} y={154 - pull} dir={-1} />
            <Sneaker x={146} y={154 - pull} dir={1} />
            <Limb x1={140} y1={116 - pull} x2={140} y2={72 - pull} r1={10.5} r2={13} fill={TOP} />
            <Head cx={140} cy={55 - pull} facing={0} />
            <Limb x1={127} y1={74 - pull} x2={112} y2={22} r1={5} r2={3.5} fill={SKIN} />
            <Limb x1={153} y1={74 - pull} x2={168} y2={22} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "seated_cable_row": {
        const pullX = lerp(168, 128, t);
        return (
          <g>
            <rect x="85" y="132" width="110" height="8" rx="4" fill={EQUIP} />
            <line x1="212" y1="112" x2={pullX} y2="104" stroke={EQUIP} strokeWidth="2.5" />
            <Limb x1={116} y1={128} x2={184} y2={128} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={184} y={128} />
            <Limb x1={116} y1={128} x2={112} y2={82} r1={10} r2={11.5} fill={TOP} />
            <Head cx={112} cy={65} facing={1} />
            <Limb x1={114} y1={88} x2={pullX} y2={104} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "triceps_pushdown": {
        const handY = lerp(74, 114, t);
        return (
          <g>
            <line x1="172" y1="22" x2="172" y2={handY} stroke={EQUIP} strokeWidth="2.5" />
            <Limb x1={128} y1={102} x2={128} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={128} y={156} />
            <Limb x1={128} y1={102} x2={132} y2={58} r1={10} r2={11.5} fill={TOP} />
            <Head cx={134} cy={41} facing={1} />
            <Limb x1={132} y1={62} x2={136} y2={88} r1={5} r2={4} fill={SKIN} />
            <Limb x1={136} y1={88} x2={168} y2={handY} r1={4} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "triceps_extension": {
        const handY = lerp(42, 16, t);
        return (
          <g>
            <Limb x1={136} y1={102} x2={136} y2={156} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={136} y={156} />
            <Limb x1={136} y1={102} x2={138} y2={58} r1={10} r2={12} fill={TOP} />
            <Head cx={138} cy={41} facing={1} />
            <Limb x1={138} y1={60} x2={138} y2={handY} r1={5} r2={3.5} fill={SKIN} />
            <DumbbellProp x={138} y={handY} />
          </g>
        );
      }

      case "leg_press": {
        const sled = lerp(0, 34, t);
        return (
          <g>
            <line x1="78" y1="138" x2="140" y2="108" stroke={EQUIP} strokeWidth="8" strokeLinecap="round" />
            <Limb x1={100} y1={126} x2={100} y2={86} r1={10} r2={11} fill={TOP} />
            <Head cx={96} cy={70} facing={1} />
            <Limb x1={102} y1={124} x2={132 + sled * 0.4} y2={104 - sled * 0.25} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={132 + sled * 0.4} y1={104 - sled * 0.25} x2={156 + sled} y2={76 - sled * 0.45} r1={6} r2={4} fill={SKIN} />
            <line x1={154 + sled} y1={62 - sled * 0.45} x2={166 + sled} y2={92 - sled * 0.45} stroke={PLATE} strokeWidth="8" strokeLinecap="round" />
          </g>
        );
      }

      case "leg_extension": {
        const footX = lerp(152, 198, t);
        const footY = lerp(146, 112, t);
        return (
          <g>
            <rect x="92" y="114" width="66" height="8" rx="4" fill={EQUIP} />
            <Limb x1={104} y1={114} x2={104} y2={70} r1={10} r2={11} fill={TOP} />
            <Head cx={104} cy={53} facing={1} />
            <Limb x1={106} y1={112} x2={150} y2={112} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={150} y1={112} x2={footX} y2={footY} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={footX} y={footY} />
          </g>
        );
      }

      case "leg_curl": {
        const heelX = lerp(96, 146, t);
        const heelY = lerp(124, 92, t);
        return (
          <g>
            <rect x="92" y="128" width="108" height="8" rx="4" fill={EQUIP} />
            <Limb x1={142} y1={124} x2={192} y2={122} r1={9.5} r2={11} fill={TOP} />
            <Head cx={206} cy={116} facing={1} />
            <Limb x1={142} y1={124} x2={102} y2={124} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={102} y1={124} x2={heelX} y2={heelY} r1={6} r2={4} fill={SKIN} />
          </g>
        );
      }

      case "treadmill_walking":
      case "treadmill_running": {
        const isRun = key === "treadmill_running";
        const stride = Math.sin(phase * (isRun ? 1.5 : 1)) * (isRun ? 26 : 18);
        const bounce = isRun ? Math.abs(Math.sin(phase * 1.5)) * 5 : 0;
        return (
          <g>
            <line x1="80" y1="154" x2="198" y2="146" stroke={PLATE} strokeWidth="8" strokeLinecap="round" />
            <line x1="186" y1="146" x2="176" y2="90" stroke={EQUIP} strokeWidth="5" strokeLinecap="round" />
            <Limb x1={134} y1={100 - bounce} x2={134 - stride} y2={148} r1={7.5} r2={4.5} fill={SHORTS_BACK} />
            <Sneaker x={134 - stride} y={148} fill="#64748B" />
            <Limb x1={134} y1={100 - bounce} x2={134 + stride} y2={148} r1={8} r2={4.5} fill={SHORTS} />
            <Sneaker x={134 + stride} y={148} />
            <Limb x1={134} y1={100 - bounce} x2={isRun ? 142 : 138} y2={56 - bounce} r1={10} r2={11.5} fill={TOP} />
            <Head cx={isRun ? 144 : 140} cy={40 - bounce} facing={1} />
            <Limb x1={isRun ? 142 : 138} y1={64 - bounce} x2={162} y2={88 - bounce} r1={5} r2={3.5} fill={SKIN} />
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
            <line x1="108" y1="126" x2="108" y2="156" stroke={PLATE} strokeWidth="5" strokeLinecap="round" />
            <line x1="168" y1="90" x2="164" y2="156" stroke={PLATE} strokeWidth="5" strokeLinecap="round" />
            <Limb x1={108} y1={116} x2={134} y2={122} r1={7.5} r2={5.5} fill={SHORTS} />
            <Limb x1={134} y1={122} x2={px} y2={py} r1={5.5} r2={4} fill={SKIN} />
            <Limb x1={108} y1={116} x2={132} y2={74} r1={10} r2={11} fill={TOP} />
            <Head cx={138} cy={58} facing={1} />
            <Limb x1={132} y1={78} x2={166} y2={90} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "jump_rope": {
        const jump = Math.abs(Math.sin(phase * 1.5)) * 12;
        const ropeY = 100 + Math.sin(phase * 3) * 58;
        return (
          <g>
            <ellipse cx="140" cy="159" rx="28" ry="4" fill={SHADOW} />
            <path d={`M 106,${94 - jump} Q 140,${ropeY} 174,${94 - jump}`} fill="none" stroke={EQUIP} strokeWidth="2.5" />
            <Limb x1={134} y1={102 - jump} x2={134} y2={152 - jump} r1={7.5} r2={4.5} fill={SHORTS} />
            <Limb x1={146} y1={102 - jump} x2={146} y2={152 - jump} r1={7.5} r2={4.5} fill={SHORTS} />
            <Sneaker x={134} y={152 - jump} dir={-1} />
            <Sneaker x={146} y={152 - jump} dir={1} />
            <Limb x1={140} y1={102 - jump} x2={140} y2={58 - jump} r1={10.5} r2={13} fill={TOP} />
            <Head cx={140} cy={41 - jump} facing={0} />
            <Limb x1={127} y1={64 - jump} x2={106} y2={94 - jump} r1={5} r2={3.5} fill={SKIN} />
            <Limb x1={153} y1={64 - jump} x2={174} y2={94 - jump} r1={5} r2={3.5} fill={SKIN} />
          </g>
        );
      }

      case "step_ups": {
        const lift = lerp(0, 28, t);
        return (
          <g>
            <rect x="134" y="130" width="54" height="28" rx="4" fill={EQUIP} />
            <Limb x1={116} y1={102 - lift} x2={106} y2={156 - lift} r1={7.5} r2={4.5} fill={SHORTS_BACK} />
            <Sneaker x={106} y={156 - lift} fill="#64748B" />
            <Limb x1={116} y1={102 - lift} x2={142} y2={114 - lift * 0.5} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={142} y1={114 - lift * 0.5} x2={152} y2={128} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={152} y={128} />
            <Limb x1={116} y1={102 - lift} x2={122} y2={58 - lift} r1={10} r2={11.5} fill={TOP} />
            <Head cx={124} cy={42 - lift} facing={1} />
          </g>
        );
      }

      case "glute_bridges":
      case "hip_thrusts": {
        const isThrust = key === "hip_thrusts";
        const lift = lerp(0, 26, t);
        const shoulderY = isThrust ? 112 : 148;
        return (
          <g>
            <rect x="42" y="155" width="196" height="5" rx="2.5" fill={MAT} />
            {isThrust && <rect x="176" y="114" width="42" height="40" rx="4" fill={EQUIP} />}
            <Limb x1={136} y1={144 - lift} x2={104} y2={122} r1={8} r2={6} fill={SHORTS} />
            <Limb x1={104} y1={122} x2={82} y2={152} r1={6} r2={4} fill={SKIN} />
            <Sneaker x={82} y={152} dir={-1} />
            <Limb x1={136} y1={144 - lift} x2={186} y2={shoulderY} r1={9.5} r2={11} fill={TOP} />
            <Head cx={200} cy={shoulderY - 8} facing={-1} />
            {isThrust && <circle cx={136} cy={140 - lift} r="7.5" fill={PLATE} />}
          </g>
        );
      }

      default:
        return null;
    }
  };

  const progress = (phase / 7) % 1;

  return (
    <div className="space-y-2">
      <div
        className={`relative flex w-full items-center justify-center overflow-hidden rounded-2xl border ${
          useFlatVectorScene
            ? "border-[#D7E2EC] bg-[#EBF1F6]"
            : "border-[#E4EAE5] bg-gradient-to-b from-white to-[#F7FAF8]"
        } ${size === "sm" ? "h-28" : "h-64 sm:h-72"}`}
        style={useFlatVectorScene ? { backgroundColor: CHARACTER_PALETTE.bg } : undefined}
      >
        {useFlatVectorScene ? (
          <FlatVectorExerciseScene
            animationKey={key}
            exerciseName={exerciseName}
            progress={progress}
          />
        ) : (
          <svg viewBox="0 0 280 180" className="h-full w-full max-w-[340px]" aria-label={`${exerciseName} 2D animation`}>
            {renderCharacter()}
          </svg>
        )}
      </div>

      {size === "lg" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] px-3 py-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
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
