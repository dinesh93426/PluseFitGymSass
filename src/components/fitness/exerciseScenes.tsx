"use client";

import React from "react";
import {
  CHARACTER_PALETTE,
  CharacterPose,
  FlatVectorCharacter,
  JointPoint,
  solveTwoBoneIK,
} from "./FlatVectorCharacter";

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function easeInOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Asymmetric press envelope for progress in [0, 1):
 * Starts beside upper chest (0), presses smoothly up to soft lockout (1),
 * pauses briefly at top, then lowers slowly and settles cleanly at 0 (no loop jump).
 */
function inclinePressEnvelope(progress: number): number {
  const p = ((progress % 1) + 1) % 1;
  if (p < 0.06) return 0;
  if (p < 0.42) return easeInOutCubic((p - 0.06) / 0.36);
  if (p < 0.52) return 1;
  if (p < 0.95) return 1 - easeInOutCubic((p - 0.52) / 0.43);
  return 0;
}

/** Shaped flat-vector dumbbell rendered centered at the gripping hand. */
function DumbbellShape({
  center,
  angleDeg = 0,
  isFar = false,
}: {
  center: JointPoint;
  angleDeg?: number;
  isFar?: boolean;
}) {
  const plateMain = isFar ? "#1E293B" : "#0F172A";
  const plateAccent = isFar ? "#334155" : "#334155";
  const barFill = isFar ? "#64748B" : "#94A3B8";

  return (
    <g transform={`translate(${center.x.toFixed(2)}, ${center.y.toFixed(2)}) rotate(${angleDeg})`}>
      {/* Knurled handle bar */}
      <path d="M -11,-1.8 L 11,-1.8 C 12,-1.8 12,1.8 11,1.8 L -11,1.8 C -12,1.8 -12,-1.8 -11,-1.8 Z" fill={barFill} />
      {/* Left hex plate */}
      <path d="M -14,-7.2 L -8.5,-7.2 C -7.5,-7.2 -7,-6.5 -7,-5.5 L -7,5.5 C -7,6.5 -7.5,7.2 -8.5,7.2 L -14,7.2 C -15,7.2 -15.5,6.5 -15.5,5.5 L -15.5,-5.5 C -15.5,-6.5 -15,-7.2 -14,-7.2 Z" fill={plateMain} />
      <path d="M -13.2,-5.4 L -9.8,-5.4 L -9.8,5.4 L -13.2,5.4 Z" fill={plateAccent} opacity="0.45" />
      {/* Right hex plate */}
      <path d="M 8.5,-7.2 L 14,-7.2 C 15,-7.2 15.5,-6.5 15.5,-5.5 L 15.5,5.5 C 15.5,6.5 15,7.2 14,7.2 L 8.5,7.2 C 7.5,7.2 7,6.5 7,5.5 L 7,-5.5 C 7,-6.5 7.5,-7.2 8.5,-7.2 Z" fill={plateMain} />
      <path d="M 9.8,-5.4 L 13.2,-5.4 L 13.2,5.4 L 9.8,5.4 Z" fill={plateAccent} opacity="0.45" />
    </g>
  );
}

/** Light blue rounded floor mat centered under the character/equipment. */
function FloorMat() {
  return (
    <g>
      <ellipse cx="155" cy="191" rx="116" ry="5" fill={CHARACTER_PALETTE.matShadow} />
      <path
        d="M 28,185 C 24,185 22,187 22,190 C 22,193 24,195 28,195 L 282,195 C 286,195 288,193 288,190 C 288,187 286,185 282,185 Z"
        fill={CHARACTER_PALETTE.mat}
      />
      <path
        d="M 30,185.5 L 280,185.5 C 283,185.5 285,186.5 285,187.5 L 25,187.5 C 25,186.5 27,185.5 30,185.5 Z"
        fill={CHARACTER_PALETTE.matTop}
      />
    </g>
  );
}

/** Incline weight bench (~38 degree backrest) planted securely on the mat. */
function InclineBenchProp() {
  const frameDark = "#334155";
  const frameMid = "#475569";
  const padMain = "#1E293B";
  const padBevel = "#334155";

  return (
    <g>
      {/* Rear leg & inclined backrest support strut resting on mat y=188 */}
      <path d="M 88,113 L 71,187 L 78,187 L 95,116 Z" fill={frameDark} />
      {/* Base floor runner */}
      <path d="M 65,185 C 65,183.5 66.5,182.5 68,182.5 L 188,182.5 C 190,182.5 191,183.5 191,185 L 191,188.5 L 65,188.5 Z" fill={frameDark} />
      {/* Rubber floor caps */}
      <path d="M 63,184 L 78,184 L 78,189 L 63,189 Z" fill="#0F172A" />
      <path d="M 177,184 L 192,184 L 192,189 L 177,189 Z" fill="#0F172A" />
      {/* Front support post & angled spine rail */}
      <path d="M 172,144 L 181,186 L 188,186 L 179,144 Z" fill={frameMid} />
      <path d="M 82,118 L 136,154 L 179,148 L 179,142 L 136,147 L 86,112 Z" fill={frameMid} />

      {/* Seat cushion tilted slightly up-right (~8 deg) */}
      <path
        d="M 134,142 C 133,138 136,136 140,136 L 182,131 C 186,130.5 189,133 189,137 L 189,141 C 189,144 186,146 182,146 L 138,149 C 135,149.2 134,146 134,142 Z"
        fill={padMain}
      />
      <path d="M 139,137.5 L 183,132.5 C 185.5,132.3 187,133.5 187,135 L 138,140 Z" fill={padBevel} opacity="0.55" />

      {/* 38-degree inclined backrest cushion: top face (73,94) -> (131,140) */}
      <path
        d="M 67,102 C 64,99.5 65,95 68,93.5 C 71,92 75,92.5 78,95 L 134,139 C 137,141.5 136,146 132,148 C 128,150 124,149.5 121,147 Z"
        fill={padMain}
      />
      <path
        d="M 73,94.2 L 131,139.8 L 128.5,142.8 L 70.5,97.2 Z"
        fill={padBevel}
        opacity="0.55"
      />
    </g>
  );
}

/**
 * Computes articulated joints for Incline Dumbbell Press in 310x215 viewBox.
 * Character spans ~62% of box width (x ~66..254), seated facing right on a 38-deg bench.
 */
export function getInclineDumbbellPressPose(progress: number): CharacterPose {
  const u = inclinePressEnvelope(progress);

  // Pelvis & legs stay anchored cleanly to bench & floor (zero foot sliding)
  const pelvis: JointPoint = { x: 141, y: 133 };
  const nearKnee: JointPoint = { x: 201, y: 128 };
  const nearAnkle: JointPoint = { x: 206, y: 179 };
  const farKnee: JointPoint = { x: 208, y: 124 };
  const farAnkle: JointPoint = { x: 214, y: 176 };

  // Spine rests flush against the 38-degree backrest (subtle chest expansion at top)
  const chestLift = u * 0.8;
  const ribcage: JointPoint = { x: 120 + chestLift * 0.4, y: 116 - chestLift * 0.5 };
  const shoulder: JointPoint = { x: 100 + chestLift * 0.5, y: 101 - chestLift * 0.6 };
  const farShoulder: JointPoint = { x: 110 + chestLift * 0.5, y: 95 - chestLift * 0.6 };
  const neckBase: JointPoint = { x: 93, y: 93 };
  const headCenter: JointPoint = { x: 80, y: 76 };

  // Arm press path: dumbbells start beside upper chest, press smoothly up until almost straight
  const arcX = Math.sin(u * Math.PI) * 3.5;
  const nearTargetWrist: JointPoint = {
    x: lerp(124, 122, u) + arcX,
    y: lerp(83, 38, u),
  };
  const farTargetWrist: JointPoint = {
    x: lerp(132, 131, u) + arcX,
    y: lerp(78, 34, u),
  };

  // True 2-bone IK keeps upper arm (36) + forearm (34) strictly connected
  const nearArm = solveTwoBoneIK(shoulder, nearTargetWrist, 36, 34, 1);
  const farArm = solveTwoBoneIK(farShoulder, farTargetWrist, 36, 34, 1);

  return {
    facing: 1,
    pelvis,
    ribcage,
    shoulder,
    farShoulder,
    neckBase,
    headCenter,
    headTiltDeg: -34,
    nearElbow: nearArm.mid,
    nearWrist: nearArm.end,
    farElbow: farArm.mid,
    farWrist: farArm.end,
    nearKnee,
    nearAnkle,
    farKnee,
    farAnkle,
    nearShoeAngleDeg: 0,
    farShoeAngleDeg: 0,
    nearHandAngleDeg: lerp(-12, -2, u),
    farHandAngleDeg: lerp(-12, -2, u),
  };
}

export const FLAT_VECTOR_SCENE_KEYS = new Set(["incline_dumbbell_press"]);

export function FlatVectorExerciseScene({
  animationKey,
  exerciseName,
  progress,
}: {
  animationKey: string;
  exerciseName: string;
  progress: number;
}) {
  if (animationKey === "incline_dumbbell_press") {
    const pose = getInclineDumbbellPressPose(progress);
    return (
      <svg
        viewBox="0 0 310 215"
        className="h-full w-full"
        role="img"
        aria-label={`${exerciseName} 2D animation`}
      >
        <rect width="310" height="215" rx="16" fill={CHARACTER_PALETTE.bg} />
        <FloorMat />
        <InclineBenchProp />
        <FlatVectorCharacter
          pose={pose}
          renderBehindFarHand={
            <DumbbellShape center={pose.farWrist} angleDeg={pose.farHandAngleDeg ?? -6} isFar />
          }
          renderInFrontNearHand={
            <DumbbellShape center={pose.nearWrist} angleDeg={pose.nearHandAngleDeg ?? -6} />
          }
        />
      </svg>
    );
  }

  return null;
}
