export type SupportedVendor = 'ZKTECO' | 'ESSL' | 'HIKVISION' | 'SUPREMA' | 'GENERIC_WEBHOOK';

export interface DevicePunchEvent {
  deviceSerial: string;
  deviceUserPin: string;
  punchedAtIso: string;
  method: 'BIOMETRIC_FINGERPRINT' | 'FACE_RECOGNITION' | 'NFC_RFID';
}

export interface DeviceAdapter {
  readonly vendor: SupportedVendor;
  ping(): Promise<{ online: boolean; latencyMs: number }>;
  openDoorRelay(durationSec: number): Promise<void>;
  enrollUser(pin: string, displayName: string): Promise<void>;
  deleteUser(pin: string): Promise<void>;
}

