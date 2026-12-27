"use client";

import React from "react";

export interface JointPoint {
  x: number;
  y: number;
}

export interface CharacterPose {
  facing: 1 | -1;
  pelvis: JointPoint;
  ribcage: JointPoint;
  shoulder: JointPoint;
  farShoulder: JointPoint;
  neckBase: JointPoint;
  headCenter: JointPoint;
  headTiltDeg: number;
  nearElbow: JointPoint;
  nearWrist: JointPoint;
  farElbow: JointPoint;
  farWrist: JointPoint;
  nearKnee: JointPoint;
  nearAnkle: JointPoint;
  farKnee: JointPoint;
  farAnkle: JointPoint;
  nearShoeAngleDeg?: number;
  farShoeAngleDeg?: number;
  nearHandAngleDeg?: number;
  farHandAngleDeg?: number;
  torsoFill?: string;
}

export const CHARACTER_PALETTE = {
  bg: "#EBF1F6",
  bgStroke: "#D7E2EC",
  mat: "#C8E1F4",
  matTop: "#DCECF8",
  matShadow: "rgba(30, 58, 95, 0.10)",
  tank: "#2563EB",
  tankHighlight: "#3B82F6",
  tankFar: "#1D4ED8",
  shorts: "#181B20",
  shortsFar: "#101216",
  skinNear: "#E8B088",
  skinFar: "#C98D66",
  hair: "#64748B",
  hairShadow: "#475569",
  shoeNear: "#64748B",
  shoeNearSole: "#CBD5E1",
  shoeFar: "#475569",
  shoeFarSole: "#94A3B8",
} as const;

/**
 * Analytical 2-bone inverse kinematics solver so upper/lower segments keep
 * exact anatomical lengths and stay connected through every joint angle.
 */
export function solveTwoBoneIK(
  root: JointPoint,
  target: JointPoint,
  len1: number,
  len2: number,
  bendSign: 1 | -1
): { mid: JointPoint; end: JointPoint } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy) || 0.001;
  const minDist = Math.abs(len1 - len2) + 0.5;
  const maxDist = len1 + len2 - 0.5;
  const clampedDist = Math.min(maxDist, Math.max(minDist, rawDist));

  const ux = dx / rawDist;
  const uy = dy / rawDist;
  // Unit normal perpendicular to root -> target
  const nx = -uy * bendSign;
  const ny = ux * bendSign;

  const along = (len1 * len1 - len2 * len2 + clampedDist * clampedDist) / (2 * clampedDist);
  const perp = Math.sqrt(Math.max(0, len1 * len1 - along * along));

  return {
    mid: {
      x: root.x + ux * along + nx * perp,
      y: root.y + uy * along + ny * perp,
    },
    end: {
      x: root.x + ux * clampedDist,
      y: root.y + uy * clampedDist,
    },
  };
}

/**
 * Builds an organic Bezier limb silhouette between two connected joints.
 * Avoids geometric rectangles/lines by curving upper, middle, and joint radii.
 */
function contouredLimbPath(
  a: JointPoint,
  b: JointPoint,
  rStart: number,
  rMidFront: number,
  rMidBack: number,
  rEnd: number
): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const pt = (alongFrac: number, normalOffset: number): string => {
    const px = a.x + ux * (len * alongFrac) + nx * normalOffset;
    const py = a.y + uy * (len * alongFrac) + ny * normalOffset;
    return `${px.toFixed(2)},${py.toFixed(2)}`;
  };

  // Start cap curve -> front contour -> end cap curve -> back contour
  return [
    `M ${pt(0, rStart)}`,
    `C ${pt(0.28, rMidFront)} ${pt(0.68, (rMidFront + rEnd) * 0.55)} ${pt(1, rEnd)}`,
    `C ${pt(1 + (rEnd * 0.9) / len, rEnd * 0.65)} ${pt(1 + (rEnd * 0.9) / len, -rEnd * 0.65)} ${pt(1, -rEnd)}`,
    `C ${pt(0.68, -(rMidBack + rEnd) * 0.55)} ${pt(0.28, -rMidBack)} ${pt(0, -rStart)}`,
    `C ${pt(-(rStart * 0.9) / len, -rStart * 0.65)} ${pt(-(rStart * 0.9) / len, rStart * 0.65)} ${pt(0, rStart)}`,
    `Z`,
  ].join(" ");
}

/**
 * Contoured athletic shorts leg sleeve covering upper portion of thigh.
 */
function shortsLegPath(hip: JointPoint, knee: JointPoint, rHip: number, rCuff: number): string {
  const sleeveEnd: JointPoint = {
    x: hip.x + (knee.x - hip.x) * 0.68,
    y: hip.y + (knee.y - hip.y) * 0.68,
  };
  return contouredLimbPath(hip, sleeveEnd, rHip, rHip * 0.95, rHip * 1.02, rCuff);
}

/**
 * Flat-vector athletic sneaker path anchored cleanly at ankle joint with flat sole bottom.
 */
function AthleticShoe({
  ankle,
  facing,
  angleDeg = 0,
  isFar = false,
}: {
  ankle: JointPoint;
  facing: 1 | -1;
  angleDeg?: number;
  isFar?: boolean;
}) {
  const upperFill = isFar ? CHARACTER_PALETTE.shoeFar : CHARACTER_PALETTE.shoeNear;
  const soleFill = isFar ? CHARACTER_PALETTE.shoeFarSole : CHARACTER_PALETTE.shoeNearSole;
  const tongueFill = isFar ? "#3A4452" : "#4E5B6B";

  return (
    <g transform={`translate(${ankle.x.toFixed(2)}, ${ankle.y.toFixed(2)}) rotate(${angleDeg}) scale(${facing}, 1)`}>
      {/* Sculpted sneaker upper */}
      <path
        d="M -7,-3 C -8,1 -8,5 -7,7.5 L 18,7.5 C 21.5,7.5 23,5.2 21.2,3.1 C 18.2,0.5 13,-0.8 7,-2.2 C 4.5,-5.4 0.5,-5.2 -3.2,-3.8 Z"
        fill={upperFill}
      />
      {/* Collar / tongue contour */}
      <path
        d="M -4,-3.6 C -0.5,-5.2 4,-4.8 6.8,-2.1 C 3.8,-1.2 0.2,-1.2 -4,-3.6 Z"
        fill={tongueFill}
      />
      {/* Contoured athletic midsole */}
      <path
        d="M -7.5,6.8 C 0,6.4 13,6.4 21.8,6.7 C 22.3,8.1 21.2,9.4 19,9.4 L -6.8,9.4 C -7.9,9.4 -8,7.8 -7.5,6.8 Z"
        fill={soleFill}
      />
    </g>
  );
}

/**
 * Gripping hand path anchored at wrist joint (rotatable to align with dumbbell or floor).
 */
function HandShape({
  wrist,
  facing,
  angleDeg = 0,
  isFar = false,
}: {
  wrist: JointPoint;
  facing: 1 | -1;
  angleDeg?: number;
  isFar?: boolean;
}) {
  const skin = isFar ? CHARACTER_PALETTE.skinFar : CHARACTER_PALETTE.skinNear;
  const knuckleShade = isFar ? "#B57954" : "#D49770";
  return (
    <g transform={`translate(${wrist.x.toFixed(2)}, ${wrist.y.toFixed(2)}) rotate(${angleDeg}) scale(${facing}, 1)`}>
      <path
        d="M -4.2,-2.2 C -5.5,0.2 -5.0,4.8 -2.2,6.2 C 0.8,7.2 5.2,6.2 6.0,3.2 C 6.6,0.6 5.4,-2.5 2.4,-3.2 C -0.2,-3.6 -3.1,-3.4 -4.2,-2.2 Z"
        fill={skin}
      />
      {/* Thumb & curled finger crease */}
      <path
        d="M 1.2,-2.4 C 3.5,-2.0 4.8,-0.2 4.2,1.8 C 2.4,2.4 0.5,1.8 -0.4,0.2 Z"
        fill={knuckleShade}
      />
    </g>
  );
}

/**
 * Side-profile sculpted neck, head, ear, and grey hair paths.
 */
function HeadAndNeck({ pose }: { pose: CharacterPose }) {
  const { neckBase, headCenter, facing, headTiltDeg } = pose;
  const skin = CHARACTER_PALETTE.skinNear;

  return (
    <g>
      {/* Contoured organic neck connecting chest collar to jawline */}
      <path d={contouredLimbPath(neckBase, headCenter, 7.2, 6.6, 6.9, 6.5)} fill={skin} />

      <g transform={`translate(${headCenter.x.toFixed(2)}, ${headCenter.y.toFixed(2)}) rotate(${headTiltDeg}) scale(${facing}, 1)`}>
        {/* Natural side-profile head: back cranium, forehead, subtle nose bridge, lips/chin, jawline */}
        <path
          d="M -11.5,-3.5 C -12.5,-13.5 -3.5,-18.0 6.0,-15.5 C 12.2,-13.8 14.5,-8.5 14.2,-3.2 C 15.8,-0.8 16.4,1.6 14.5,3.1 C 14.8,5.2 14.2,7.2 13.0,8.2 C 13.5,10.5 11.4,13.5 6.8,13.8 C 0.2,14.2 -8.2,10.8 -10.8,4.0 C -11.8,1.5 -11.2,-1.2 -11.5,-3.5 Z"
          fill={skin}
        />
        {/* Subtle ear contour */}
        <path
          d="M -3.8,-1.2 C -6.2,-1.4 -7.0,2.5 -4.6,4.2 C -3.0,5.2 -1.8,3.6 -2.0,1.2 Z"
          fill="#D49770"
        />
        {/* Sculpted grey athletic hair */}
        <path
          d="M -12.2,-1.5 C -13.5,-11.5 -7.5,-18.8 3.2,-18.2 C 10.8,-17.8 15.2,-13.0 14.4,-7.6 C 10.5,-9.8 4.8,-9.2 -0.5,-7.6 C -2.8,-6.8 -3.6,-3.8 -5.4,-2.4 C -7.4,-0.8 -10.2,1.2 -12.2,-1.5 Z"
          fill={CHARACTER_PALETTE.hair}
        />
        {/* Subtle top hair highlight sweep */}
        <path
          d="M -7.5,-13.2 C -2.5,-17.0 5.5,-17.2 11.2,-13.0 C 6.4,-14.2 -1.2,-14.0 -7.5,-13.2 Z"
          fill={CHARACTER_PALETTE.hairShadow}
          opacity="0.35"
        />
      </g>
    </g>
  );
}

/**
 * Contoured athletic torso with blue tank top and black shorts pelvis.
 */
function TorsoAndPelvis({ pose }: { pose: CharacterPose }) {
  const { pelvis, ribcage, shoulder, farShoulder, neckBase, facing } = pose;
  const dx = shoulder.x - pelvis.x;
  const dy = shoulder.y - pelvis.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Local torso frame oriented with chest forward according to facing
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const hipMidX = (pelvis.x + ribcage.x) * 0.5;
  const hipMidY = (pelvis.y + ribcage.y) * 0.5;
  void hipMidX;
  void hipMidY;
  void ux;
  void uy;

  return (
    <g>
      {/* Subtle far tank shoulder strap behind neck */}
      <path
        d={contouredLimbPath(neckBase, farShoulder, 5.2, 5.5, 5.2, 5.5)}
        fill={CHARACTER_PALETTE.tankFar}
      />

      {/* Main contoured torso wearing blue tank top */}
      <g
        transform={`translate(${pelvis.x.toFixed(2)}, ${pelvis.y.toFixed(2)}) rotate(${angleDeg + 90}) scale(${facing}, 1)`}
      >
        {/* Blue tank top torso path: waist at y=0 extending up to shoulders at y=-len */}
        <path
          d={`M -11.5,-2 C -13.0,-${(len * 0.45).toFixed(1)} -14.8,-${(len * 0.85).toFixed(1)} -9.2,-${(len + 6).toFixed(1)} C -4.0,-${(len + 8.5).toFixed(1)} 5.2,-${(len + 8.2).toFixed(1)} 10.6,-${(len + 3.5).toFixed(1)} C 16.5,-${(len * 0.72).toFixed(1)} 14.5,-${(len * 0.34).toFixed(1)} 11.5,-2 C 4.5,1.2 -4.5,1.2 -11.5,-2 Z`}
          fill={CHARACTER_PALETTE.tank}
        />
        {/* Chest / front side subtle highlight */}
        <path
          d={`M 3.0,-4 C 6.2,-${(len * 0.45).toFixed(1)} 8.5,-${(len * 0.82).toFixed(1)} 6.8,-${(len + 2.5).toFixed(1)} C 11.4,-${(len * 0.88).toFixed(1)} 14.8,-${(len * 0.56).toFixed(1)} 10.8,-4 Z`}
          fill={CHARACTER_PALETTE.tankHighlight}
          opacity="0.48"
        />
        {/* Curved armhole skin reveal around deltoid */}
        <path
          d={`M -6.2,-${(len - 5).toFixed(1)} C -8.8,-${(len - 16).toFixed(1)} 4.5,-${(len - 16).toFixed(1)} 5.6,-${(len - 4).toFixed(1)} C 3.8,-${(len + 2.5).toFixed(1)} -4.2,-${(len + 2.5).toFixed(1)} -6.2,-${(len - 5).toFixed(1)} Z`}
          fill={CHARACTER_PALETTE.skinNear}
        />
        {/* Curved blue tank shoulder strap over deltoid */}
        <path
          d={`M -5.8,-${(len + 5.5).toFixed(1)} C -0.5,-${(len + 7.5).toFixed(1)} 4.5,-${(len + 6.5).toFixed(1)} 6.5,-${(len - 4).toFixed(1)} L 1.2,-${(len - 4.5).toFixed(1)} C 0.2,-${(len + 0.5).toFixed(1)} -3.5,-${(len + 0.5).toFixed(1)} -5.8,-${(len + 5.5).toFixed(1)} Z`}
          fill={CHARACTER_PALETTE.tank}
        />
        {/* Black athletic shorts waist / pelvis shell */}
        <path
          d="M -12.2,-4.5 C -4.0,-2.0 5.0,-2.0 12.6,-4.2 C 14.4,3.5 13.0,10.5 7.5,12.2 C 1.8,13.5 -5.5,13.2 -10.8,10.6 C -14.2,7.2 -13.6,0.5 -12.2,-4.5 Z"
          fill={CHARACTER_PALETTE.shorts}
        />
      </g>
    </g>
  );
}

export interface FlatVectorCharacterProps {
  pose: CharacterPose;
  renderBehindFarHand?: React.ReactNode;
  renderInFrontNearHand?: React.ReactNode;
}

/**
 * Reusable articulated flat-vector character component.
 * Renders in painter's order:
 * 1. Far arm (darker skin) + far hand + optional far equipment
 * 2. Far leg (darker shorts, darker calf skin, darker grey shoe)
 * 3. Head, hair, neck & torso (blue tank top, black shorts)
 * 4. Near leg (shorts thigh, warm skin calf, grey shoe)
 * 5. Near arm (upper arm, forearm, hand) + optional near equipment
 */
export function FlatVectorCharacter({
  pose,
  renderBehindFarHand,
  renderInFrontNearHand,
}: FlatVectorCharacterProps) {
  return (
    <g>
      {/* 1. Far Arm (slightly darker warm skin) */}
      <g>
        <path
          d={contouredLimbPath(pose.farShoulder, pose.farElbow, 7.6, 8.2, 7.4, 5.8)}
          fill={CHARACTER_PALETTE.skinFar}
        />
        <path
          d={contouredLimbPath(pose.farElbow, pose.farWrist, 5.8, 6.4, 5.4, 4.1)}
          fill={CHARACTER_PALETTE.skinFar}
        />
        {renderBehindFarHand}
        <HandShape
          wrist={pose.farWrist}
          facing={pose.facing}
          angleDeg={pose.farHandAngleDeg ?? 0}
          isFar
        />
      </g>

      {/* 2. Far Leg (darker shorts sleeve, darker calf, darker grey shoe) */}
      <g>
        <path
          d={contouredLimbPath(pose.pelvis, pose.farKnee, 9.8, 9.2, 10.6, 7.4)}
          fill={CHARACTER_PALETTE.skinFar}
        />
        <path
          d={shortsLegPath(pose.pelvis, pose.farKnee, 10.6, 9.2)}
          fill={CHARACTER_PALETTE.shortsFar}
        />
        <path
          d={contouredLimbPath(pose.farKnee, pose.farAnkle, 7.2, 6.2, 8.6, 4.6)}
          fill={CHARACTER_PALETTE.skinFar}
        />
        <AthleticShoe
          ankle={pose.farAnkle}
          facing={pose.facing}
          angleDeg={pose.farShoeAngleDeg ?? 0}
          isFar
        />
      </g>

      {/* 3. Head, Hair, Neck & Torso */}
      <HeadAndNeck pose={pose} />
      <TorsoAndPelvis pose={pose} />

      {/* 4. Near Leg (black shorts sleeve, warm skin thigh/calf, grey shoe) */}
      <g>
        <path
          d={contouredLimbPath(pose.pelvis, pose.nearKnee, 10.2, 9.6, 11.2, 7.6)}
          fill={CHARACTER_PALETTE.skinNear}
        />
        <path
          d={shortsLegPath(pose.pelvis, pose.nearKnee, 11.2, 9.8)}
          fill={CHARACTER_PALETTE.shorts}
        />
        <path
          d={contouredLimbPath(pose.nearKnee, pose.nearAnkle, 7.5, 6.5, 9.0, 4.8)}
          fill={CHARACTER_PALETTE.skinNear}
        />
        <AthleticShoe
          ankle={pose.nearAnkle}
          facing={pose.facing}
          angleDeg={pose.nearShoeAngleDeg ?? 0}
        />
      </g>

      {/* 5. Near Arm (warm skin upper arm, forearm, hand) + Equipment */}
      <g>
        <path
          d={contouredLimbPath(pose.shoulder, pose.nearElbow, 8.0, 8.8, 7.8, 6.2)}
          fill={CHARACTER_PALETTE.skinNear}
        />
        <path
          d={contouredLimbPath(pose.nearElbow, pose.nearWrist, 6.1, 6.8, 5.7, 4.4)}
          fill={CHARACTER_PALETTE.skinNear}
        />
        {renderInFrontNearHand}
        <HandShape
          wrist={pose.nearWrist}
          facing={pose.facing}
          angleDeg={pose.nearHandAngleDeg ?? 0}
        />
      </g>
    </g>
  );
}
