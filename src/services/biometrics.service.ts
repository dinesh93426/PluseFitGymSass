"use client";

import { apiClient, type ApiSuccessEnvelope } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export type BiometricDeviceType =
  | "FINGERPRINT_SCANNER"
  | "FACE_CAMERA"
  | "DUAL_BIOMETRIC_TERMINAL";

export type BiometricVendor =
  | "SIMULATION"
  | "ZKTECO_ESSL"
  | "MANTRA_USB"
  | "SUPREMA_BIOSTAR"
  | "EDGE_FACE_CAMERA";

export type BiometricConnectionStatus = "ONLINE" | "OFFLINE" | "SYNCING" | "DISCONNECTED";

export interface BiometricHardwareOption {
  vendor: BiometricVendor;
  name: string;
  deviceTypes: BiometricDeviceType[];
  sdkProtocol: string;
  lanAndWebhookSupport: boolean;
  offlineEventBuffer: boolean;
  notes: string;
}

export interface BiometricDeviceRecord {
  id: string;
  organizationId: string;
  branchId: string;
  deviceName: string;
  deviceType: BiometricDeviceType;
  vendor: BiometricVendor;
  deviceIdentifier: string;
  apiEndpoint: string | null;
  hasApiSecret: boolean;
  connectionStatus: BiometricConnectionStatus;
  isSimulationMode: boolean;
  lastSyncAt: string | null;
  metadataJson: Record<string, unknown> | null;
  branch?: { id: string; code: string; name: string };
}

export interface MemberBiometricEnrollmentItem {
  id: string;
  organizationId: string;
  branchId: string;
  memberId: string;
  enrollmentType: "FINGERPRINT" | "FACE_RECOGNITION";
  deviceId: string | null;
  fingerIndex: number | null;
  fingerLabel: string | null;
  sdkProvider: string;
  qualityScore: number | null;
  livenessVerified: boolean;
  enrollmentStatus: "REGISTERED" | "REVOKED" | "EXPIRED" | "PENDING";
  isSimulated: boolean;
  enrolledAt: string;
  updatedAt: string;
  device?: {
    id: string;
    deviceName: string;
    vendor: string;
    connectionStatus: string;
  } | null;
}

export interface MemberBiometricAuditItem {
  id: string;
  action: string;
  enrollmentType: "FINGERPRINT" | "FACE_RECOGNITION" | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface MemberBiometricStatusDetail {
  memberId: string;
  memberCode: string;
  fullName: string;
  branchId: string;
  branchName: string;
  photoRegistered: boolean;
  avatarUrl: string | null;
  fingerprintRegistered: boolean;
  fingerprintCount: number;
  faceRegistered: boolean;
  consentGiven: boolean;
  consentAt: string | null;
  retentionUntil: string | null;
  enrollments: MemberBiometricEnrollmentItem[];
  auditLogs: MemberBiometricAuditItem[];
}

export interface BiometricAttendanceConfirmation {
  title: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  memberPhoto: string | null;
  branchName: string;
  attendanceMethod: "Fingerprint" | "Face Recognition";
  checkInTime: string;
  membershipStatus: string;
  confidenceScore?: number | null;
  isSimulated: boolean;
}

export interface BiometricAttendanceResponse {
  recognized: boolean;
  attendanceRecorded: boolean;
  isSimulated: boolean;
  processingStatus: string;
  message: string;
  confirmation?: BiometricAttendanceConfirmation;
  attendanceId?: string;
  eventId?: string;
}

export interface BiometricEventLogItem {
  id: string;
  branchId: string;
  memberId: string | null;
  deviceId: string | null;
  eventType: "FINGERPRINT" | "FACE_RECOGNITION";
  eventIdentifier: string;
  processingStatus: string;
  confidenceScore: number | null;
  livenessScore: number | null;
  rejectionReason: string | null;
  isSimulated: boolean;
  attendanceTimestamp: string;
  createdAt: string;
  member?: { id: string; memberCode: string; fullName: string } | null;
  branch?: { id: string; code: string; name: string } | null;
  device?: { id: string; deviceName: string; vendor: string } | null;
}

export const biometricsService = {
  async getHardwareMatrix(): Promise<BiometricHardwareOption[]> {
    const res = await apiClient.get<BiometricHardwareOption[]>(API_ENDPOINTS.BIOMETRICS.HARDWARE_MATRIX);
    return res.data;
  },

  async listDevices(query?: { branchId?: string; deviceType?: BiometricDeviceType }) {
    const res = await apiClient.get<BiometricDeviceRecord[]>(API_ENDPOINTS.BIOMETRICS.DEVICES, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },

  async createDevice(payload: {
    branchId: string;
    deviceName: string;
    deviceType: BiometricDeviceType;
    vendor: BiometricVendor;
    deviceIdentifier: string;
    apiEndpoint?: string | null;
    apiSecret?: string;
    connectionStatus?: BiometricConnectionStatus;
    isSimulationMode?: boolean;
  }) {
    const res = await apiClient.post<BiometricDeviceRecord>(API_ENDPOINTS.BIOMETRICS.DEVICES, payload);
    return res.data;
  },

  async updateDevice(
    id: string,
    payload: Partial<{
      deviceName: string;
      deviceType: BiometricDeviceType;
      vendor: BiometricVendor;
      apiEndpoint: string | null;
      apiSecret: string;
      connectionStatus: BiometricConnectionStatus;
      isSimulationMode: boolean;
    }>
  ) {
    const res = await apiClient.patch<BiometricDeviceRecord>(
      API_ENDPOINTS.BIOMETRICS.DEVICE_BY_ID(id),
      payload
    );
    return res.data;
  },

  async deleteDevice(id: string) {
    const res = await apiClient.delete<{ deleted: boolean }>(
      API_ENDPOINTS.BIOMETRICS.DEVICE_BY_ID(id)
    );
    return res.data;
  },

  async getMemberStatus(memberId: string) {
    const res = await apiClient.get<MemberBiometricStatusDetail>(
      API_ENDPOINTS.BIOMETRICS.MEMBER_STATUS(memberId)
    );
    return res.data;
  },

  async recordConsent(
    memberId: string,
    payload: { consentGiven: boolean; consentText?: string; retentionDays?: number }
  ) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.BIOMETRICS.MEMBER_CONSENT(memberId),
      payload
    );
    return res.data;
  },

  async enrollFingerprint(payload: {
    memberId: string;
    branchId?: string;
    deviceId?: string | null;
    fingerIndex?: number;
    fingerLabel?: string;
    biometricReference: string;
    sdkProvider?: string;
    qualityScore?: number;
    consentGiven: boolean;
    consentText?: string;
    isSimulated?: boolean;
  }) {
    const res = await apiClient.post<MemberBiometricEnrollmentItem>(
      API_ENDPOINTS.BIOMETRICS.ENROLL_FINGERPRINT,
      payload
    );
    return res.data;
  },

  async enrollFace(payload: {
    memberId: string;
    branchId?: string;
    deviceId?: string | null;
    descriptor: number[];
    sdkProvider?: string;
    qualityScore: number;
    livenessScore: number;
    livenessVerified: boolean;
    lightingOk?: boolean;
    faceCentered?: boolean;
    consentGiven: boolean;
    consentText?: string;
    isSimulated?: boolean;
  }) {
    const res = await apiClient.post<MemberBiometricEnrollmentItem>(
      API_ENDPOINTS.BIOMETRICS.ENROLL_FACE,
      payload
    );
    return res.data;
  },

  async deleteMemberBiometric(
    memberId: string,
    payload?: {
      enrollmentType?: "FINGERPRINT" | "FACE_RECOGNITION";
      enrollmentId?: string;
      reason?: string;
    }
  ) {
    const res = await apiClient.delete<{ removedCount: number }>(
      API_ENDPOINTS.BIOMETRICS.MEMBER_DELETE(memberId),
      { body: payload ?? { reason: "Removed by gym administrator" } }
    );
    return res.data;
  },

  async scanFingerprintAttendance(payload: {
    branchId: string;
    deviceId?: string | null;
    biometricReference: string;
    eventIdentifier?: string;
    confidenceScore?: number;
    isSimulated?: boolean;
    overrideUsed?: boolean;
  }) {
    const res: ApiSuccessEnvelope<BiometricAttendanceResponse> = await apiClient.post(
      API_ENDPOINTS.BIOMETRICS.ATTENDANCE_FINGERPRINT,
      payload
    );
    return res.data;
  },

  async identifyFaceAttendance(payload: {
    branchId: string;
    deviceId?: string | null;
    descriptor: number[];
    qualityScore: number;
    livenessScore: number;
    livenessVerified: boolean;
    lightingOk?: boolean;
    faceCentered?: boolean;
    confidenceThreshold?: number;
    eventIdentifier?: string;
    isSimulated?: boolean;
    overrideUsed?: boolean;
  }) {
    const res: ApiSuccessEnvelope<BiometricAttendanceResponse> = await apiClient.post(
      API_ENDPOINTS.BIOMETRICS.ATTENDANCE_FACE,
      payload
    );
    return res.data;
  },

  async listEvents(query?: {
    branchId?: string;
    eventType?: "FINGERPRINT" | "FACE_RECOGNITION";
    processingStatus?: string;
    isSimulated?: boolean;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get<{
      items: BiometricEventLogItem[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.BIOMETRICS.EVENTS, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
};
