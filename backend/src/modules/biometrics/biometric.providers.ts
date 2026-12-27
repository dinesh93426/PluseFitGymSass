import crypto from "node:crypto";

export type SupportedBiometricVendor =
  | "SIMULATION"
  | "ZKTECO_ESSL"
  | "MANTRA_USB"
  | "SUPREMA_BIOSTAR"
  | "EDGE_FACE_CAMERA";

export interface HardwareCompatibilitySpec {
  vendor: SupportedBiometricVendor;
  displayName: string;
  supportedModalities: Array<"FINGERPRINT" | "FACE_RECOGNITION">;
  connectivity: string[];
  sdkProtocol: string;
  supportsOfflineBuffer: boolean;
  supportsWebhook: boolean;
  supportsHardwareMatching: boolean;
  supportsLiveness: boolean;
  notes: string;
}

export const HARDWARE_COMPATIBILITY_MATRIX: HardwareCompatibilitySpec[] = [
  {
    vendor: "ZKTECO_ESSL",
    displayName: "ZKTeco / eSSL Biometric Terminals (ADMS / Push)",
    supportedModalities: ["FINGERPRINT", "FACE_RECOGNITION"],
    connectivity: ["LAN Ethernet", "Wi-Fi", "Cloud ADMS HTTP Push"],
    sdkProtocol: "ZKTeco ADMS / Push HTTP + HMAC Webhook",
    supportsOfflineBuffer: true,
    supportsWebhook: true,
    supportsHardwareMatching: true,
    supportsLiveness: true,
    notes: "Device performs hardware-side matching and pushes signed attendance events or offline batches.",
  },
  {
    vendor: "MANTRA_USB",
    displayName: "Mantra MFS100 / MFS110 / SecuGen USB Scanners",
    supportedModalities: ["FINGERPRINT"],
    connectivity: ["USB via Local RD / SDK Bridge Agent"],
    sdkProtocol: "Localhost HTTPS/WebSocket Bridge returning ISO-19794-2 reference",
    supportsOfflineBuffer: false,
    supportsWebhook: false,
    supportsHardwareMatching: true,
    supportsLiveness: false,
    notes: "Requires local Mantra/SecuGen driver agent on front-desk Windows PC or Android OTG.",
  },
  {
    vendor: "SUPREMA_BIOSTAR",
    displayName: "Suprema BioStation / FaceStation (BioStar 2 API)",
    supportedModalities: ["FINGERPRINT", "FACE_RECOGNITION"],
    connectivity: ["LAN Ethernet", "BioStar 2 REST Webhook"],
    sdkProtocol: "BioStar 2 REST + Signed Event Webhook",
    supportsOfflineBuffer: true,
    supportsWebhook: true,
    supportsHardwareMatching: true,
    supportsLiveness: true,
    notes: "Supports dual fingerprint + IR face liveness with hardware-side matching.",
  },
  {
    vendor: "EDGE_FACE_CAMERA",
    displayName: "Browser / Kiosk Face Camera + Quality & Liveness Engine",
    supportedModalities: ["FACE_RECOGNITION"],
    connectivity: ["Webcam / Mobile Camera", "IP RTSP Bridge"],
    sdkProtocol: "Protected Normalized Face Descriptor Vector + Active Liveness",
    supportsOfflineBuffer: false,
    supportsWebhook: false,
    supportsHardwareMatching: false,
    supportsLiveness: true,
    notes: "Generates encrypted facial feature vectors with lighting, sharpness, and liveness verification; never compares raw photos.",
  },
  {
    vendor: "SIMULATION",
    displayName: "VYQORA QA Simulation Terminal (Non-Production)",
    supportedModalities: ["FINGERPRINT", "FACE_RECOGNITION"],
    connectivity: ["Software Simulation"],
    sdkProtocol: "Explicitly flagged simulated biometric events",
    supportsOfflineBuffer: true,
    supportsWebhook: true,
    supportsHardwareMatching: false,
    supportsLiveness: true,
    notes: "Strictly tagged isSimulated=true; separated from real hardware attendance.",
  },
];

export interface FaceQualityInput {
  qualityScore: number;
  livenessScore: number;
  livenessVerified: boolean;
  lightingOk?: boolean;
  faceCentered?: boolean;
}

export function validateFaceQualityAndLiveness(input: FaceQualityInput): {
  ok: boolean;
  reason?: string;
} {
  if (input.lightingOk === false) {
    return { ok: false, reason: "Poor lighting detected. Please face a well-lit area." };
  }
  if (input.faceCentered === false) {
    return { ok: false, reason: "Face is not properly centered inside the frame." };
  }
  if (!Number.isFinite(input.qualityScore) || input.qualityScore < 0.65) {
    return {
      ok: false,
      reason: `Face image quality too low (${Math.round((input.qualityScore || 0) * 100)}%). Minimum 65% required.`,
    };
  }
  if (!input.livenessVerified || !Number.isFinite(input.livenessScore) || input.livenessScore < 0.7) {
    return {
      ok: false,
      reason: "Liveness verification failed. Static photos or spoofs are rejected.",
    };
  }
  return { ok: true };
}

export function normalizeDescriptorVector(raw: number[]): number[] {
  const norm = Math.sqrt(raw.reduce((sum, v) => sum + v * v, 0));
  if (!Number.isFinite(norm) || norm <= 1e-8) {
    throw new Error("Invalid zero-magnitude face descriptor template");
  }
  return raw.map((v) => Number((v / norm).toFixed(6)));
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i]!;
    const vb = b[i]!;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!Number.isFinite(denom) || denom <= 1e-9) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export function computeBiometricLookupHash(
  organizationId: string,
  branchId: string,
  enrollmentType: "FINGERPRINT" | "FACE_RECOGNITION",
  rawReference: string,
  hmacSecret: string
): string {
  return crypto
    .createHmac("sha256", hmacSecret)
    .update(`${organizationId}:${branchId}:${enrollmentType}:${rawReference.trim()}`)
    .digest("hex");
}
