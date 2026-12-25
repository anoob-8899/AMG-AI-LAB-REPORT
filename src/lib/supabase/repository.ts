import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AuditLogEntry,
  DeliveryChannel,
  DeliveryRecord,
  ExtractedTestResult,
  LabReport,
  Patient,
  ReportStatus,
  ResultClassification,
  TestExplanation,
  UserRole,
} from "@/types/lab";
import { EnvConfigError } from "@/lib/env";

if (typeof window !== "undefined") {
  throw new Error(
    "Security violation: src/lib/supabase/repository.ts is a server-only module."
  );
}

function makeInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "PT";
}

export async function recordAuditLog(
  supabase: SupabaseClient,
  params: {
    actorUserId: string | null;
    actorRole: UserRole;
    entityType: string;
    entityId?: string | null;
    action: string;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  const { error } = await supabase.from("audit_logs").insert({
    actor_user_id: params.actorUserId,
    actor_role: params.actorRole,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    action: params.action,
    details: params.details ?? {},
  });
  if (error) {
    throw new EnvConfigError(
      `Failed to write audit log: ${error.message}`,
      "AUDIT_LOG_ERROR",
      500
    );
  }
}

export async function listPatientsFromDb(supabase: SupabaseClient): Promise<Patient[]> {
  const { data: rows, error } = await supabase
    .from("patients")
    .select("*, consent_records(*)")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new EnvConfigError(`Failed to fetch patients: ${error.message}`, "DB_READ_ERROR", 500);
  }

  return (rows ?? []).map((row) => {
    const consents = Array.isArray(row.consent_records) ? row.consent_records : [];
    const latestConsent = consents.sort((a: { recorded_at: string }, b: { recorded_at: string }) =>
      (b.recorded_at || "").localeCompare(a.recorded_at || "")
    )[0];

    return {
      id: row.id,
      patientCode: row.patient_code,
      fullName: row.full_name,
      age: row.age ?? 0,
      sex: (row.sex as Patient["sex"]) || "Other",
      dateOfBirth: row.date_of_birth ?? "",
      phone: row.phone,
      email: row.email ?? "",
      avatarBg: "#E5EEEB",
      initials: makeInitials(row.full_name),
      createdAt: row.created_at,
      isDemoData: false,
      consent: {
        id: latestConsent?.id ?? `consent-${row.id}`,
        patientId: row.id,
        digitalDeliveryConsent: Boolean(latestConsent?.digital_delivery_consent),
        aiExplanationConsent: Boolean(latestConsent?.ai_explanation_consent),
        authorizedChannels: (latestConsent?.authorized_channels ?? ["secure_link"]) as DeliveryChannel[],
        updatedAt: latestConsent?.recorded_at ?? row.created_at,
        recordedBy: latestConsent?.recorded_by ?? "Staff",
      },
    };
  });
}

export async function createPatientInDb(
  supabase: SupabaseClient,
  params: {
    fullName: string;
    age: number;
    sex: "Male" | "Female" | "Other";
    dateOfBirth?: string;
    phone: string;
    email?: string;
    userId?: string | null;
    digitalDeliveryConsent?: boolean;
    aiExplanationConsent?: boolean;
    authorizedChannels?: DeliveryChannel[];
    recordedByStaffProfileId: string | null;
    actorUserId: string;
    actorRole: UserRole;
  }
): Promise<Patient> {
  const patientCode = `AMG-PT-${Math.floor(3000 + Math.random() * 6999)}-${Date.now().toString().slice(-3)}`;

  const { data: patientRow, error } = await supabase
    .from("patients")
    .insert({
      user_id: params.userId ?? null,
      patient_code: patientCode,
      full_name: params.fullName,
      age: params.age,
      sex: params.sex,
      date_of_birth: params.dateOfBirth || null,
      phone: params.phone,
      email: params.email || null,
    })
    .select("*")
    .single();

  if (error || !patientRow) {
    throw new EnvConfigError(
      `Failed to register patient: ${error?.message || "unknown error"}`,
      "DB_WRITE_ERROR",
      500
    );
  }

  const { data: consentRow } = await supabase
    .from("consent_records")
    .insert({
      patient_id: patientRow.id,
      digital_delivery_consent: params.digitalDeliveryConsent ?? true,
      ai_explanation_consent: params.aiExplanationConsent ?? true,
      authorized_channels: params.authorizedChannels ?? ["secure_link"],
      recorded_by: params.recordedByStaffProfileId,
    })
    .select("*")
    .single();

  await recordAuditLog(supabase, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    entityType: "patient",
    entityId: patientRow.id,
    action: "Patient Registered",
    details: { patient_code: patientRow.patient_code },
  });

  return {
    id: patientRow.id,
    patientCode: patientRow.patient_code,
    fullName: patientRow.full_name,
    age: patientRow.age ?? 0,
    sex: (patientRow.sex as Patient["sex"]) || "Other",
    dateOfBirth: patientRow.date_of_birth ?? "",
    phone: patientRow.phone,
    email: patientRow.email ?? "",
    avatarBg: "#E5EEEB",
    initials: makeInitials(patientRow.full_name),
    createdAt: patientRow.created_at,
    isDemoData: false,
    consent: {
      id: consentRow?.id ?? `consent-${patientRow.id}`,
      patientId: patientRow.id,
      digitalDeliveryConsent: Boolean(consentRow?.digital_delivery_consent),
      aiExplanationConsent: Boolean(consentRow?.ai_explanation_consent),
      authorizedChannels: (consentRow?.authorized_channels ?? ["secure_link"]) as DeliveryChannel[],
      updatedAt: consentRow?.recorded_at ?? patientRow.created_at,
      recordedBy: params.recordedByStaffProfileId ?? "Staff",
    },
  };
}

export async function persistReportWithTestsInDb(
  supabase: SupabaseClient,
  params: {
    reportId: string;
    reportCode: string;
    patientId: string;
    category: LabReport["category"];
    reportTitle: string;
    reportDate: string;
    status: ReportStatus;
    originalStoragePath: string;
    originalFileName: string;
    fileSha256: string;
    isScannedPdf: boolean;
    extractionMethod: "pdf-text" | "ocr" | "hybrid";
    overallExtractionConfidence: number;
    pageCount?: number;
    extractedPatientMetadata?: LabReport["extractedPatientMetadata"];
    patientIdentityVerified?: boolean;
    extractionMetadata?: LabReport["extractionMetadata"];
    laboratoryNotes?: string;
    uploadedByStaffProfileId: string | null;
    actorUserId: string;
    actorRole: UserRole;
    tests: Array<{
      category: string;
      testCode: string;
      testName: string;
      methodology?: string;
      resultValue: string;
      numericValue?: number;
      unit: string;
      referenceRangeRaw: string;
      referenceMin?: number;
      referenceMax?: number;
      referenceComparator?: string;
      labFlag?: "H" | "L" | "CRITICAL" | "ABNORMAL" | "NORMAL" | null;
      labNotes?: string;
      extractionConfidence: number;
      ocrConfidence?: number;
      sourcePage?: number;
      unreadableFlag?: boolean;
      needsVerification: boolean;
      verifiedByStaff: boolean;
      classification: ResultClassification;
    }>;
  }
): Promise<{ reportId: string; testIds: string[] }> {
  const { data: reportRow, error: reportErr } = await supabase
    .from("laboratory_reports")
    .insert({
      id: params.reportId,
      report_code: params.reportCode,
      patient_id: params.patientId,
      category: params.category,
      report_title: params.reportTitle,
      report_date: params.reportDate,
      status: params.status,
      original_storage_path: params.originalStoragePath,
      original_file_name: params.originalFileName,
      file_sha256: params.fileSha256,
      is_scanned_pdf: params.isScannedPdf,
      extraction_method: params.extractionMethod,
      overall_extraction_confidence: params.overallExtractionConfidence,
      page_count: params.pageCount ?? null,
      extracted_patient_metadata: params.extractedPatientMetadata ?? null,
      patient_identity_verified: Boolean(params.patientIdentityVerified),
      extraction_metadata: params.extractionMetadata ?? null,
      laboratory_notes: params.laboratoryNotes ?? null,
      uploaded_by: params.uploadedByStaffProfileId,
    })
    .select("id")
    .single();

  if (reportErr || !reportRow) {
    throw new EnvConfigError(
      `Failed to persist laboratory report: ${reportErr?.message || "unknown error"}`,
      "DB_WRITE_ERROR",
      500
    );
  }

  const testRowsToInsert = params.tests.map((t) => ({
    report_id: reportRow.id,
    category: t.category,
    test_code: t.testCode,
    test_name: t.testName,
    methodology: t.methodology ?? null,
    result_value: t.resultValue,
    numeric_value: t.numericValue ?? null,
    unit: t.unit,
    reference_range_raw: t.referenceRangeRaw,
    reference_min: t.referenceMin ?? null,
    reference_max: t.referenceMax ?? null,
    reference_comparator: t.referenceComparator ?? null,
    lab_flag: t.labFlag ?? null,
    lab_notes: t.labNotes ?? null,
    extraction_confidence: t.extractionConfidence,
    ocr_confidence: t.ocrConfidence ?? null,
    source_page: t.sourcePage ?? null,
    unreadable_flag: Boolean(t.unreadableFlag),
    needs_verification: t.needsVerification,
    verified_by_staff: t.verifiedByStaff,
    verified_by: t.verifiedByStaff ? params.uploadedByStaffProfileId : null,
    classification: t.classification,
  }));

  let insertedTests: Array<{ id: string }> = [];
  if (testRowsToInsert.length > 0) {
    const { data, error: testErr } = await supabase
      .from("extracted_test_results")
      .insert(testRowsToInsert)
      .select("id");

    if (testErr) {
      throw new EnvConfigError(
        `Failed to persist extracted test results: ${testErr.message}`,
        "DB_WRITE_ERROR",
        500
      );
    }
    insertedTests = data ?? [];
  }

  await supabase.from("report_processing_history").insert({
    report_id: reportRow.id,
    from_status: "Uploaded",
    to_status: params.status,
    changed_by: params.actorUserId,
    note: `Stored ${params.originalFileName} (${params.fileSha256.slice(0, 12)}) and extracted ${testRowsToInsert.length} tests.`,
  });

  await recordAuditLog(supabase, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    entityType: "laboratory_report",
    entityId: reportRow.id,
    action: "Report Uploaded & Extracted",
    details: {
      report_code: params.reportCode,
      file_sha256: params.fileSha256,
      storage_path: params.originalStoragePath,
      test_count: testRowsToInsert.length,
    },
  });

  return {
    reportId: reportRow.id,
    testIds: (insertedTests ?? []).map((t) => t.id),
  };
}

export async function persistAiExplanationsInDb(
  supabase: SupabaseClient,
  params: {
    reportId: string;
    summary: string;
    tests: Array<{ testId: string } & TestExplanation>;
    aiMode: "live" | "demonstration";
    modelName: string;
    actorUserId: string;
    actorRole: UserRole;
  }
): Promise<void> {
  // Replace previous draft explanations for this report
  await supabase.from("ai_explanations").delete().eq("report_id", params.reportId);

  const rows = [
    {
      report_id: params.reportId,
      test_result_id: null,
      summary_text: params.summary,
      ai_mode: params.aiMode,
      model_name: params.modelName,
      edited_by_reviewer: false,
    },
    ...params.tests.map((t) => ({
      report_id: params.reportId,
      test_result_id: t.testId,
      what_it_measures: t.whatItMeasures,
      what_value_means: t.whatValueMeans,
      range_relation: t.rangeRelation,
      limitations: t.limitations,
      doctor_discussion: t.doctorDiscussion,
      ai_mode: params.aiMode,
      model_name: params.modelName,
      edited_by_reviewer: Boolean(t.editedByReviewer),
    })),
  ];

  const { error } = await supabase.from("ai_explanations").insert(rows);
  if (error) {
    throw new EnvConfigError(
      `Failed to persist AI explanations: ${error.message}`,
      "DB_WRITE_ERROR",
      500
    );
  }

  await supabase
    .from("laboratory_reports")
    .update({ status: "Awaiting Review", updated_at: new Date().toISOString() })
    .eq("id", params.reportId);

  await supabase.from("report_processing_history").insert({
    report_id: params.reportId,
    from_status: "Verified",
    to_status: "Awaiting Review",
    changed_by: params.actorUserId,
    note: `Generated ${params.aiMode} AI explanation (${params.modelName}).`,
  });

  await recordAuditLog(supabase, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    entityType: "laboratory_report",
    entityId: params.reportId,
    action: "AI Explanation Generated",
    details: { ai_mode: params.aiMode, model_name: params.modelName, test_count: params.tests.length },
  });
}

export async function recordReportApprovalInDb(
  supabase: SupabaseClient,
  params: {
    reportId: string;
    reviewerStaffProfileId: string;
    decision: "approved" | "correction_requested";
    reviewerNotes: string;
    explainedStoragePath?: string;
    actorUserId: string;
    actorRole: UserRole;
  }
): Promise<void> {
  const { error: approvalErr } = await supabase.from("report_approvals").insert({
    report_id: params.reportId,
    reviewer_id: params.reviewerStaffProfileId,
    decision: params.decision,
    reviewer_notes: params.reviewerNotes || null,
  });

  if (approvalErr) {
    throw new EnvConfigError(
      `Failed to record report approval: ${approvalErr.message}`,
      "DB_WRITE_ERROR",
      500
    );
  }

  const nextStatus: ReportStatus =
    params.decision === "approved" ? "Ready to Send" : "Verification Required";

  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    updated_at: new Date().toISOString(),
  };
  if (params.explainedStoragePath) {
    updatePayload.explained_storage_path = params.explainedStoragePath;
  }

  await supabase.from("laboratory_reports").update(updatePayload).eq("id", params.reportId);

  if (params.decision === "approved") {
    await supabase
      .from("extracted_test_results")
      .update({
        verified_by_staff: true,
        needs_verification: false,
        verified_by: params.reviewerStaffProfileId,
      })
      .eq("report_id", params.reportId);
  }

  await supabase.from("report_processing_history").insert({
    report_id: params.reportId,
    from_status: "Awaiting Review",
    to_status: nextStatus,
    changed_by: params.actorUserId,
    note: params.reviewerNotes || `Decision: ${params.decision}`,
  });

  await recordAuditLog(supabase, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    entityType: "laboratory_report",
    entityId: params.reportId,
    action: params.decision === "approved" ? "Report Approved" : "Correction Requested",
    details: {
      decision: params.decision,
      reviewer_notes: params.reviewerNotes,
      explained_storage_path: params.explainedStoragePath ?? null,
    },
  });
}

export async function recordDeliveryInDb(
  supabase: SupabaseClient,
  params: {
    reportId: string;
    patientId: string;
    channel: DeliveryChannel;
    recipientMasked: string;
    expiryHours: number;
    actorUserId: string;
    actorRole: UserRole;
  }
): Promise<{ deliveryId: string; rawToken: string; expiresAt: string }> {
  const rawToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + params.expiryHours * 3600 * 1000).toISOString();

  // External WhatsApp/SMS/Email adapters are intentionally simulated until provider credentials are configured
  const { data: deliveryRow, error: delErr } = await supabase
    .from("delivery_records")
    .insert({
      report_id: params.reportId,
      patient_id: params.patientId,
      channel: params.channel,
      recipient_masked: params.recipientMasked,
      status: "simulated_sent",
      is_simulated: true,
    })
    .select("id")
    .single();

  if (delErr || !deliveryRow) {
    throw new EnvConfigError(
      `Failed to record delivery: ${delErr?.message || "unknown error"}`,
      "DB_WRITE_ERROR",
      500
    );
  }

  await supabase.from("secure_report_access_tokens").insert({
    report_id: params.reportId,
    patient_id: params.patientId,
    token_hash: tokenHash,
    otp_verified: false,
    expires_at: expiresAt,
  });

  await supabase
    .from("laboratory_reports")
    .update({ status: "Sent", updated_at: new Date().toISOString() })
    .eq("id", params.reportId);

  await supabase.from("report_processing_history").insert({
    report_id: params.reportId,
    from_status: "Ready to Send",
    to_status: "Sent",
    changed_by: params.actorUserId,
    note: `Dispatched via ${params.channel} (simulated delivery).`,
  });

  await recordAuditLog(supabase, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    entityType: "delivery_record",
    entityId: deliveryRow.id,
    action: "Report Dispatched",
    details: { report_id: params.reportId, channel: params.channel, simulated: true },
  });

  return { deliveryId: deliveryRow.id, rawToken, expiresAt };
}

export async function loadReportByIdFromDb(
  supabase: SupabaseClient,
  reportId: string
): Promise<LabReport | null> {
  const { data: r, error } = await supabase
    .from("laboratory_reports")
    .select(
      `
      *,
      patients ( id, patient_code, full_name, age, sex ),
      extracted_test_results ( * ),
      ai_explanations ( * ),
      report_approvals ( *, staff_profiles ( full_name ) )
    `
    )
    .eq("id", reportId)
    .maybeSingle();

  if (error || !r) return null;

  return mapDbReportToLabReport(r);
}

export async function listReportsFromDb(supabase: SupabaseClient): Promise<LabReport[]> {
  const { data: rows, error } = await supabase
    .from("laboratory_reports")
    .select(
      `
      *,
      patients ( id, patient_code, full_name, age, sex ),
      extracted_test_results ( * ),
      ai_explanations ( * ),
      report_approvals ( *, staff_profiles ( full_name ) )
    `
    )
    .order("created_at", { ascending: false });

  if (error) {
    throw new EnvConfigError(`Failed to fetch reports: ${error.message}`, "DB_READ_ERROR", 500);
  }

  return (rows ?? []).map(mapDbReportToLabReport);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapDbReportToLabReport(r: any): LabReport {
  const patient = r.patients || {};
  const explanations: Array<Record<string, unknown>> = Array.isArray(r.ai_explanations)
    ? r.ai_explanations
    : [];
  const summaryRow = explanations.find((e) => !e.test_result_id);
  const expByTestId = new Map<string, Record<string, unknown>>();
  for (const e of explanations) {
    if (typeof e.test_result_id === "string") {
      expByTestId.set(e.test_result_id, e);
    }
  }

  const approvals: Array<Record<string, unknown>> = Array.isArray(r.report_approvals)
    ? r.report_approvals
    : [];
  const latestApproval = approvals.sort((a, b) =>
    String(b.decided_at || "").localeCompare(String(a.decided_at || ""))
  )[0];

  const tests: ExtractedTestResult[] = (Array.isArray(r.extracted_test_results)
    ? r.extracted_test_results
    : []
  ).map(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (t: any): ExtractedTestResult => {
      const exp = expByTestId.get(t.id);
      return {
        id: t.id,
        reportId: r.id,
        category: t.category,
        testName: t.test_name,
        testCode: t.test_code,
        methodology: t.methodology ?? undefined,
        resultValue: t.result_value,
        numericValue: t.numeric_value !== null && t.numeric_value !== undefined ? Number(t.numeric_value) : undefined,
        unit: t.unit ?? "",
        referenceRange: {
          rawText: t.reference_range_raw ?? "",
          min: t.reference_min !== null && t.reference_min !== undefined ? Number(t.reference_min) : undefined,
          max: t.reference_max !== null && t.reference_max !== undefined ? Number(t.reference_max) : undefined,
          comparator: t.reference_comparator ?? undefined,
          unit: t.unit ?? "",
        },
        labFlag: t.lab_flag ?? null,
        labNotes: t.lab_notes ?? undefined,
        extractionConfidence: Number(t.extraction_confidence ?? 1),
        ocrConfidence:
          t.ocr_confidence !== null && t.ocr_confidence !== undefined
            ? Number(t.ocr_confidence)
            : undefined,
        sourcePage:
          t.source_page !== null && t.source_page !== undefined
            ? Number(t.source_page)
            : undefined,
        unreadableFlag: Boolean(t.unreadable_flag),
        needsVerification: Boolean(t.needs_verification),
        verifiedByStaff: Boolean(t.verified_by_staff),
        classification: t.classification as ResultClassification,
        explanation: exp
          ? {
              whatItMeasures: String(exp.what_it_measures ?? ""),
              whatValueMeans: String(exp.what_value_means ?? ""),
              rangeRelation: String(exp.range_relation ?? ""),
              limitations: String(exp.limitations ?? ""),
              doctorDiscussion: String(exp.doctor_discussion ?? ""),
              editedByReviewer: Boolean(exp.edited_by_reviewer),
              lastEditedAt: exp.updated_at ? String(exp.updated_at) : undefined,
            }
          : undefined,
      };
    }
  );

  const createdDate = r.created_at ? new Date(r.created_at) : new Date();
  const queueTime = `${String(createdDate.getHours()).padStart(2, "0")}:${String(
    createdDate.getMinutes()
  ).padStart(2, "0")}`;

  const auditLog: AuditLogEntry[] = [];

  return {
    id: r.id,
    reportCode: r.report_code,
    patientId: r.patient_id,
    patientName: patient.full_name || "Patient",
    patientCode: patient.patient_code || "",
    patientAge: Number(patient.age ?? 0),
    patientSex: (patient.sex as LabReport["patientSex"]) || "Other",
    category: r.category as LabReport["category"],
    reportTitle: r.report_title,
    reportDate: r.report_date,
    queueTime,
    status: r.status as ReportStatus,
    originalFileName: r.original_file_name,
    fileHash: `sha256:${String(r.file_sha256 || "").slice(0, 16)}`,
    isScannedPdf: Boolean(r.is_scanned_pdf),
    extractionMethod: (r.extraction_method as LabReport["extractionMethod"]) || "pdf-text",
    overallExtractionConfidence: Number(r.overall_extraction_confidence ?? 1),
    pageCount: r.page_count !== null && r.page_count !== undefined ? Number(r.page_count) : undefined,
    extractedPatientMetadata: r.extracted_patient_metadata ?? undefined,
    patientIdentityVerified: Boolean(r.patient_identity_verified),
    extractionMetadata: r.extraction_metadata ?? undefined,
    laboratoryNotes: r.laboratory_notes ?? undefined,
    tests,
    aiSummary: summaryRow?.summary_text ? String(summaryRow.summary_text) : undefined,
    aiMode: summaryRow?.ai_mode ? (String(summaryRow.ai_mode) as "live" | "demonstration") : undefined,
    aiGeneratedAt: summaryRow?.created_at ? String(summaryRow.created_at) : undefined,
    reviewerName:
      (latestApproval?.staff_profiles as { full_name?: string } | undefined)?.full_name ??
      undefined,
    reviewerNotes: latestApproval?.reviewer_notes ? String(latestApproval.reviewer_notes) : undefined,
    approvedAt: latestApproval?.decided_at ? String(latestApproval.decided_at) : undefined,
    latestUpdateTitle: r.status,
    latestUpdateDetail: r.laboratory_notes || `Status: ${r.status}`,
    auditLog,
    isDemoData: false,
  };
}

export async function listDeliveriesFromDb(supabase: SupabaseClient): Promise<DeliveryRecord[]> {
  const { data: rows, error } = await supabase
    .from("delivery_records")
    .select("*, patients(full_name), laboratory_reports(report_title)")
    .order("sent_at", { ascending: false });

  if (error) {
    throw new EnvConfigError(`Failed to fetch deliveries: ${error.message}`, "DB_READ_ERROR", 500);
  }

  return (rows ?? []).map((d) => ({
    id: d.id,
    reportId: d.report_id,
    patientId: d.patient_id,
    patientName: d.patients?.full_name ?? "Patient",
    reportTitle: d.laboratory_reports?.report_title ?? "Laboratory Report",
    channel: d.channel as DeliveryChannel,
    recipientMasked: d.recipient_masked,
    status: d.status as DeliveryRecord["status"],
    isSimulated: Boolean(d.is_simulated),
    secureToken: "", // Never expose raw token from history queries
    expiresAt: d.sent_at,
    sentAt: d.sent_at,
    deliveredAt: d.delivered_at ?? undefined,
    viewedAt: d.viewed_at ?? undefined,
    failureReason: d.failure_reason ?? undefined,
    otpVerified: Boolean(d.viewed_at),
  }));
}
