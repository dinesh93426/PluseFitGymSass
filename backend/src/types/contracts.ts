/**
 * Frontend-aligned API contracts derived from d:/GYM SAS/src/types/gym.ts.
 * Used to keep REST payloads compatible with existing Next.js frontend forms & Zustand store.
 */

export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedApiEnvelope<T> extends ApiSuccessEnvelope<T[]> {
  pagination: PaginationMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  errors: Array<{ field?: string; message: string }>;
}

export interface CreateMemberRequest {
  branchId: string;
  memberCode?: string;
  firstName?: string;
  lastName?: string | null;
  fullName?: string;
  avatarUrl?: string | null;
  email?: string | null;
  phone: string;
  gender?: "MALE" | "FEMALE" | "OTHER";
  dateOfBirth?: string | null;
  address?: string | null;
  addressLine?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  emergencyContact?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactPhone?: string | null;
  fitnessGoal?: string | null;
  medicalNotes?: string | null;
  tags?: string[];
  source?:
    | "WEBSITE"
    | "WALK_IN"
    | "INSTAGRAM"
    | "FACEBOOK"
    | "GOOGLE"
    | "REFERRAL"
    | "WHATSAPP"
    | "ADVERTISEMENT"
    | "OTHER";
  status?: "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "FROZEN" | "SUSPENDED" | "INACTIVE" | "ARCHIVED";
  joinDate?: string;
  assignedTrainerId?: string | null;
  notes?: string | null;
}

export type UpdateMemberRequest = Partial<CreateMemberRequest>;

export interface CreateMembershipPlanRequest {
  code?: string;
  name: string;
  description?: string | null;
  category?: string;
  durationValue?: number;
  durationUnit?: "DAYS" | "MONTHS" | "YEARS";
  durationDays?: number;
  basePriceInr?: number;
  priceInr?: number;
  registrationFeeInr?: number;
  setupFeeInr?: number;
  discountInr?: number;
  defaultDiscountInr?: number;
  taxPct?: number;
  gstPct?: number;
  allowedBranchIds?: string[];
  accessScope?: "Single Branch" | "All Branches";
  maxAttendancePerDay?: number | null;
  ptSessionsIncluded?: number;
  personalTrainingAccess?: boolean;
  groupClassAccess?: boolean;
  lockerAccess?: boolean;
  freezeAvailable?: boolean;
  freezeLimitDays?: number;
  transferAvailable?: boolean;
  isActive?: boolean;
}

export interface AssignMembershipRequest {
  memberId: string;
  membershipPlanId: string;
  branchId?: string;
  startDate?: string;
  discountInr?: number;
  paymentStatus?: "PAID" | "PARTIALLY_PAID" | "PENDING" | "OVERDUE";
  paymentReference?: string | null;
  notes?: string | null;
  idempotencyKey?: string;
}

export interface RenewMembershipRequest {
  membershipPlanId?: string;
  startDate?: string;
  customDurationDays?: number;
  discountInr?: number;
  paymentStatus?: "PAID" | "PARTIALLY_PAID" | "PENDING";
  paymentReference?: string | null;
  notes?: string | null;
  idempotencyKey?: string;
}

export interface FreezeMembershipRequest {
  startDate: string;
  endDate: string;
  reason: string;
}

export interface ResumeMembershipRequest {
  resumeDate?: string;
  reason?: string;
}

export interface TransferMembershipRequest {
  destinationBranchId: string;
  transferDate?: string;
  reason: string;
}

export interface CreateMemberNoteRequest {
  category?: "INTERNAL" | "FOLLOW_UP" | "MEMBERSHIP" | "MEDICAL";
  title?: string | null;
  content: string;
}

export interface RecordPaymentRequest {
  branchId: string;
  memberId: string;
  membershipId?: string;
  invoiceId?: string;
  amountInr: number;
  gstAmountInr?: number;
  method: "UPI" | "RAZORPAY" | "CARD" | "CASH" | "BANK_TRANSFER";
  referenceId?: string;
  notes?: string;
}

export interface RecordAttendanceRequest {
  branchId: string;
  memberId: string;
  method: "QR_SCAN" | "BIOMETRIC_FACE_ID" | "MANUAL_DESK" | "RFID_CARD";
  deviceLabel?: string;
  overrideUsed?: boolean;
}

export interface CreateLeadRequest {
  branchId: string;
  fullName: string;
  phone: string;
  email?: string;
  gender?: "MALE" | "FEMALE" | "OTHER";
  age?: number;
  location?: string;
  source:
    | "WEBSITE"
    | "WALK_IN"
    | "INSTAGRAM"
    | "FACEBOOK"
    | "GOOGLE"
    | "REFERRAL"
    | "WHATSAPP"
    | "ADVERTISEMENT"
    | "OTHER";
  interestPlan?: string;
  fitnessGoal?: string;
  estimatedValueInr?: number;
  assignedStaffName?: string;
  nextFollowUpAt?: string;
  notes?: string;
}
