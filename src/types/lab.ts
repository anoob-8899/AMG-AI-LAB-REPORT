export type UserRole =
  | "laboratory_admin"
  | "laboratory_staff"
  | "authorized_reviewer"
  | "patient";

export type ReportStatus =
  | "Uploaded"
  | "Extracting"
  | "Verification Required"
  | "Verified"
  | "Generating Explanation"
  | "Awaiting Review"
  | "Approved"
  | "Ready to Send"
  | "Sent"
  | "Delivered"
  | "Viewed";

export const REPORT_STATUS_ORDER: ReportStatus[] = [
  "Uploaded",
  "Extracting",
  "Verification Required",
  "Verified",
  "Generating Explanation",
  "Awaiting Review",
  "Approved",
  "Ready to Send",
  "Sent",
  "Delivered",
  "Viewed",
];

export type ResultClassification =
  | "within_range"
  | "below_range"
  | "above_range"
  | "critical_urgent"
  | "unclassified";

export type DeliveryChannel = "whatsapp" | "sms" | "email" | "secure_link";

export type DeliveryStatus =
  | "pending"
  | "simulated_sent"
  | "sent"
  | "delivered"
  | "failed"
  | "revoked";

export interface StaffProfile {
  id: string;
  name: string;
  role: UserRole;
  roleTitle: string;
  email: string;
  initials: string;
  avatarBg: string;
  avatarUrl?: string;
}

export interface ConsentRecord {
  id: string;
  patientId: string;
  digitalDeliveryConsent: boolean;
  aiExplanationConsent: boolean;
  authorizedChannels: DeliveryChannel[];
  updatedAt: string;
  recordedBy: string;
}

export interface Patient {
  id: string;
  patientCode: string; // e.g., AMG-PT-2041
  fullName: string;
  age: number;
  sex: "Male" | "Female" | "Other";
  dateOfBirth: string;
  phone: string;
  email: string;
  avatarBg: string;
  initials: string;
  avatarUrl?: string;
  createdAt: string;
  consent: ConsentRecord;
  isDemoData: boolean;
}

export interface ReferenceRangeSpec {
  rawText: string;
  min?: number;
  max?: number;
  comparator?: "range" | "lt" | "lte" | "gt" | "gte" | "qualitative" | "ambiguous";
  sexSpecific?: "Male" | "Female" | "All";
  ageNote?: string;
  unit?: string;
}

export interface TestExplanation {
  whatItMeasures: string;
  whatValueMeans: string;
  rangeRelation: string;
  limitations: string;
  doctorDiscussion: string;
  editedByReviewer?: boolean;
  lastEditedAt?: string;
}

export interface ExtractedTestResult {
  id: string;
  reportId: string;
  category: string;
  testName: string;
  testCode: string; // Normalized key for safe trend comparison
  methodology?: string;
  resultValue: string; // Always preserved as exact string from lab report
  numericValue?: number;
  unit: string;
  referenceRange: ReferenceRangeSpec;
  labFlag?: "H" | "L" | "CRITICAL" | "ABNORMAL" | "NORMAL" | null;
  labNotes?: string;
  extractionConfidence: number; // 0 to 1
  ocrConfidence?: number; // 0 to 1 when extracted via OCR
  sourceRow?: number;
  sourcePage?: number; // 1-based page index in original PDF
  unreadableFlag?: boolean;
  needsVerification: boolean;
  verifiedByStaff: boolean;
  classification: ResultClassification;
  explanation?: TestExplanation;
}

export interface AuditLogEntry {
  id: string;
  reportId: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  details: string;
}

export interface DeliveryRecord {
  id: string;
  reportId: string;
  patientId: string;
  patientName: string;
  reportTitle: string;
  channel: DeliveryChannel;
  recipientMasked: string;
  status: DeliveryStatus;
  isSimulated: boolean;
  secureToken: string;
  expiresAt: string;
  revokedAt?: string;
  sentAt: string;
  deliveredAt?: string;
  viewedAt?: string;
  failureReason?: string;
  otpVerified: boolean;
}

export interface ExtractedPatientMetadata {
  patientName?: string;
  patientId?: string;
  age?: number;
  sex?: "Male" | "Female" | "Other";
  reportDate?: string;
  reportNumber?: string;
}

export interface PatientIdentityCheck {
  matched: boolean;
  nameMatch: boolean | null;
  idMatch: boolean | null;
  ageMatch: boolean | null;
  sexMatch: boolean | null;
  extractedName?: string;
  extractedId?: string;
  extractedAge?: number;
  extractedSex?: string;
  mismatches: string[];
}

export interface ReportExtractionMetadata {
  pageCount: number;
  digitalPages: number[];
  ocrPages: number[];
  processingTimeMs: number;
  ocrTimeMs: number;
  geminiStructuringUsed: boolean;
  geminiTokens?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    durationMs: number;
    model: string;
  };
  promptInjectionDetected?: boolean;
  rejectedHallucinations?: string[];
  warnings?: string[];
}

export interface LabReport {
  reviewRevision?: string;
  id: string;
  reportCode: string; // e.g., AMG-RPT-4021
  patientId: string;
  patientName: string;
  patientCode: string;
  patientAge: number;
  patientSex: "Male" | "Female" | "Other";
  category:
    | "Complete Blood Count"
    | "Lipid Profile"
    | "Thyroid Profile"
    | "Liver Function Test"
    | "Kidney Function Test"
    | "Blood Glucose"
    | "Urine Analysis"
    | "Vitamin Tests"
    | "General Laboratory Panel";
  reportTitle: string;
  reportDate: string; // ISO date
  queueTime: string; // e.g., "09:00"
  status: ReportStatus;
  originalFileName: string;
  fileHash: string;
  isScannedPdf: boolean;
  extractionMethod: "pdf-text" | "ocr" | "hybrid" | "demo-seed";
  overallExtractionConfidence: number;
  pageCount?: number;
  extractedPatientMetadata?: ExtractedPatientMetadata;
  patientIdentityVerified?: boolean;
  patientIdentityCheck?: PatientIdentityCheck;
  extractionMetadata?: ReportExtractionMetadata;
  laboratoryNotes?: string;
  tests: ExtractedTestResult[];
  aiSummary?: string;
  aiMode?: "live" | "demonstration";
  aiGeneratedAt?: string;
  reviewerName?: string;
  reviewerNotes?: string;
  approvedAt?: string;
  latestUpdateTitle: string;
  latestUpdateDetail: string;
  auditLog: AuditLogEntry[];
  isDemoData: boolean;
}

export interface LabSettings {
  labName: string;
  subtitle: string;
  tagline: string;
  contactPhone: string;
  contactEmail: string;
  addressLine: string;
  accreditationNote: string;
  logoTint: "deepTeal" | "originalPlum";
  retentionDays: number;
  requireOtpForPatients: boolean;
  aiModeLabel: string;
  medicalDisclaimer: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  severity: "info" | "warning" | "urgent";
  reportId?: string;
}
