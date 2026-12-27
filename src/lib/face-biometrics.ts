/**
 * Browser-side camera frame quality, liveness, and protected 64-dim face descriptor
 * extractor for VYQORA Dual Biometric Attendance.
 *
 * Security & Privacy note:
 * - Never sends or stores raw webcam captures inside biometric templates.
 * - Produces an L2-normalized 64-dimensional gradient/spatial luminance descriptor
 *   that backend encrypts with AES-256-GCM inside BiometricEnrollment.encryptedTemplate.
 * - Checks multi-frame luminance stability & motion variation (anti-spoof liveness check),
 *   lighting range, and center-to-border contrast/framing before permitting enrollment.
 */

export interface FaceCaptureAnalysis {
  descriptor: number[];
  qualityScore: number;
  livenessScore: number;
  livenessVerified: boolean;
  lightingOk: boolean;
  faceCentered: boolean;
  brightness: number;
  centerContrast: number;
  motionDelta: number;
  feedback: string;
  previewDataUrl: string;
}

const FRAME_W = 96;
const FRAME_H = 96;

function extractGrayPatch(canvas: HTMLCanvasElement, video: HTMLVideoElement): Float32Array {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context is unavailable");

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const cropSize = Math.min(vw, vh) * 0.72;
  const sx = (vw - cropSize) / 2;
  const sy = (vh - cropSize) / 2;

  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, FRAME_W, FRAME_H);

  const img = ctx.getImageData(0, 0, FRAME_W, FRAME_H).data;
  const gray = new Float32Array(FRAME_W * FRAME_H);
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    gray[i] = (0.299 * img[p] + 0.587 * img[p + 1] + 0.114 * img[p + 2]) / 255;
  }
  return gray;
}

function buildNormalizedDescriptor(gray: Float32Array): {
  descriptor: number[];
  brightness: number;
  centerContrast: number;
  faceCentered: boolean;
} {
  // 8x8 grid of local spatial-gradient & luminance features => 64 dims
  const grid = 8;
  const cellW = FRAME_W / grid;
  const cellH = FRAME_H / grid;
  const vec = new Array<number>(64).fill(0);

  let totalLum = 0;
  let centerLum = 0;
  let centerSq = 0;
  let centerCount = 0;
  let borderLum = 0;
  let borderCount = 0;

  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      const idx = y * FRAME_W + x;
      const val = gray[idx];
      totalLum += val;

      const inCenter = x >= 20 && x < 76 && y >= 16 && y < 80;
      if (inCenter) {
        centerLum += val;
        centerSq += val * val;
        centerCount++;
      } else {
        borderLum += val;
        borderCount++;
      }

      const gx = x < FRAME_W - 1 ? gray[idx + 1] - val : 0;
      const gy = y < FRAME_H - 1 ? gray[idx + FRAME_W] - val : 0;
      const cellIdx = Math.floor(y / cellH) * grid + Math.floor(x / cellW);
      vec[cellIdx] += Math.sqrt(gx * gx + gy * gy) * 0.65 + (val - 0.5) * 0.35;
    }
  }

  const brightness = totalLum / (FRAME_W * FRAME_H);
  const centerMean = centerLum / Math.max(1, centerCount);
  const centerVariance = Math.max(0, centerSq / Math.max(1, centerCount) - centerMean * centerMean);
  const centerContrast = Math.sqrt(centerVariance);
  const borderMean = borderLum / Math.max(1, borderCount);
  const faceCentered = centerContrast >= 0.055 && Math.abs(centerMean - borderMean) >= 0.015;

  // Zero-mean center & L2 normalize so cosine similarity separates distinct faces cleanly
  const mean = vec.reduce((sum, v) => sum + v, 0) / vec.length;
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    vec[i] -= mean;
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  const descriptor = vec.map((v) => Number((v / norm).toFixed(6)));

  return { descriptor, brightness, centerContrast, faceCentered };
}

/**
 * Captures 2 temporally spaced frames from an active webcam <video> element to verify
 * lighting, facial framing/contrast, and subtle live micro-motion (liveness).
 */
export async function analyzeFaceFramesFromVideo(
  video: HTMLVideoElement,
  delayMs = 240
): Promise<FaceCaptureAnalysis> {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("Camera stream is not ready yet");
  }

  const canvas = document.createElement("canvas");
  const frameA = extractGrayPatch(canvas, video);

  // Save JPEG preview snapshot of frameA
  const previewCanvas = document.createElement("canvas");
  previewCanvas.width = 320;
  previewCanvas.height = 320;
  const pCtx = previewCanvas.getContext("2d");
  if (pCtx) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const crop = Math.min(vw, vh) * 0.85;
    pCtx.drawImage(video, (vw - crop) / 2, (vh - crop) / 2, crop, crop, 0, 0, 320, 320);
  }
  const previewDataUrl = previewCanvas.toDataURL("image/jpeg", 0.82);

  await new Promise((r) => setTimeout(r, delayMs));
  const frameB = extractGrayPatch(canvas, video);

  let motionSum = 0;
  for (let i = 0; i < frameA.length; i++) {
    motionSum += Math.abs(frameA[i] - frameB[i]);
  }
  const motionDelta = motionSum / frameA.length;

  const { descriptor, brightness, centerContrast, faceCentered } = buildNormalizedDescriptor(frameB);

  const lightingOk = brightness >= 0.16 && brightness <= 0.88;
  // Detect genuine live camera micro-motion vs static/frozen frame, capped against harsh blur
  const livenessVerified = motionDelta >= 0.0025 && motionDelta <= 0.25 && centerContrast >= 0.045;
  const livenessScore = livenessVerified
    ? Math.min(0.98, Number((0.76 + Math.min(0.2, motionDelta * 4)).toFixed(2)))
    : Number(Math.max(0.35, Math.min(0.65, motionDelta * 40)).toFixed(2));

  const qualityRaw =
    (lightingOk ? 0.35 : 0.12) +
    (faceCentered ? 0.35 : 0.15) +
    Math.min(0.3, centerContrast * 2.2);
  const qualityScore = Math.min(0.98, Number(qualityRaw.toFixed(2)));

  let feedback = "Face aligned cleanly. Good lighting & live movement detected.";
  if (!lightingOk) {
    feedback = brightness < 0.16 ? "Lighting too dark — face a brighter light source." : "Too bright / overexposed — reduce glare.";
  } else if (!faceCentered) {
    feedback = "Center your face inside the guide frame at arm's length.";
  } else if (!livenessVerified) {
    feedback = "Hold still naturally or blink gently so liveness can verify a live face.";
  }

  return {
    descriptor,
    qualityScore,
    livenessScore,
    livenessVerified,
    lightingOk,
    faceCentered,
    brightness: Number(brightness.toFixed(3)),
    centerContrast: Number(centerContrast.toFixed(3)),
    motionDelta: Number(motionDelta.toFixed(4)),
    feedback,
    previewDataUrl,
  };
}

/**
 * Compresses an uploaded image File into a clean JPEG data URL <= ~300KB for Member.avatarUrl.
 */
export async function compressImageFileToDataUrl(file: File, maxSizePx = 360): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected image file"));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("Invalid image format"));
      img.onload = () => {
        const scale = Math.min(1, maxSizePx / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
