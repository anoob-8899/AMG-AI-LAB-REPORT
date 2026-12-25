"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  AuditLogEntry,
  DeliveryChannel,
  DeliveryRecord,
  ExtractedTestResult,
  LabReport,
  LabSettings,
  NotificationItem,
  Patient,
  ReportStatus,
  StaffProfile,
  TestExplanation,
} from "@/types/lab";
import {
  DEFAULT_LAB_SETTINGS,
  DEMO_STAFF_PROFILES,
  INITIAL_DELIVERIES,
  INITIAL_NOTIFICATIONS,
  INITIAL_PATIENTS,
  INITIAL_REPORTS,
} from "@/lib/demo-data";
import { classifyTestResult, parseReferenceRange } from "@/lib/reference-range";

interface AmgStoreContextValue {
  currentStaff: StaffProfile;
  staffProfiles: StaffProfile[];
  setCurrentStaff: (staffId: string) => void;
  patients: Patient[];
  reports: LabReport[];
  deliveries: DeliveryRecord[];
  notifications: NotificationItem[];
  settings: LabSettings;
  selectedReportId: string;
  setSelectedReportId: (id: string) => void;
  toast: { message: string; type: "success" | "info" | "warning" | "error" } | null;
  showToast: (message: string, type?: "success" | "info" | "warning" | "error") => void;

  // Patient actions
  addPatient: (patient: Omit<Patient, "id" | "patientCode" | "createdAt" | "isDemoData">) => Patient;
  updatePatient: (id: string, updates: Partial<Patient>) => void;

  // Report workflow actions
  addUploadedReport: (report: LabReport) => void;
  verifyTestResult: (
    reportId: string,
    testId: string,
    updates: { resultValue?: string; unit?: string; refText?: string; verifiedByStaff: boolean }
  ) => void;
  markAllVerified: (reportId: string) => void;
  applyGeneratedExplanation: (
    reportId: string,
    summary: string,
    tests: Array<{ testId: string } & TestExplanation>,
    mode: "live" | "demonstration"
  ) => void;
  updateTestExplanation: (
    reportId: string,
    testId: string,
    updates: Partial<TestExplanation>
  ) => void;
  updateSummaryText: (reportId: string, summary: string) => void;
  approveReport: (reportId: string, reviewerNotes: string) => boolean;
  requestCorrection: (reportId: string, note: string) => void;
  updateReportStatus: (reportId: string, status: ReportStatus, detail: string) => void;

  // Delivery actions
  sendReportDelivery: (params: {
    reportId: string;
    channel: DeliveryChannel;
  }) => DeliveryRecord | null;
  revokeDelivery: (deliveryId: string) => void;
  resendDelivery: (deliveryId: string) => void;
  markDeliveryViewed: (reportId: string) => void;

  // Notifications & Settings
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateSettings: (updates: Partial<LabSettings>) => void;
  resetDemoData: () => void;
}

const AmgStoreContext = createContext<AmgStoreContextValue | null>(null);
const STORAGE_KEY = "amg_labs_smart_reports_v1";

export function AmgStoreProvider({ children }: { children: React.ReactNode }) {
  const [currentStaff, setCurrentStaffState] = useState<StaffProfile>(DEMO_STAFF_PROFILES[0]);
  const [patients, setPatients] = useState<Patient[]>(INITIAL_PATIENTS);
  const [reports, setReports] = useState<LabReport[]>(INITIAL_REPORTS);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>(INITIAL_DELIVERIES);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [settings, setSettings] = useState<LabSettings>(DEFAULT_LAB_SETTINGS);
  const [selectedReportId, setSelectedReportId] = useState<string>(INITIAL_REPORTS[0].id);
  const [toast, setToast] = useState<AmgStoreContextValue["toast"]>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.patients) && parsed.patients.length > 0) setPatients(parsed.patients);
        if (Array.isArray(parsed.reports) && parsed.reports.length > 0) setReports(parsed.reports);
        if (Array.isArray(parsed.deliveries)) setDeliveries(parsed.deliveries);
        if (parsed.settings) setSettings({ ...DEFAULT_LAB_SETTINGS, ...parsed.settings });
      }
    } catch {
      // Ignore storage parse issues
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ patients, reports, deliveries, settings })
      );
    } catch {
      // Ignore quota errors
    }
  }, [patients, reports, deliveries, settings, hydrated]);

  const showToast = (
    message: string,
    type: "success" | "info" | "warning" | "error" = "success"
  ) => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
  };

  const setCurrentStaff = (staffId: string) => {
    const found = DEMO_STAFF_PROFILES.find((s) => s.id === staffId);
    if (found) {
      setCurrentStaffState(found);
      showToast(`Switched active role to ${found.name} (${found.roleTitle})`, "info");
    }
  };

  const makeAudit = (reportId: string, action: string, details: string): AuditLogEntry => ({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    reportId,
    timestamp: new Date().toISOString(),
    actorName: currentStaff.name,
    actorRole: currentStaff.role,
    action,
    details,
  });

  const addPatient: AmgStoreContextValue["addPatient"] = (input) => {
    const nextNum = 2041 + patients.length;
    const newPatient: Patient = {
      ...input,
      id: `pt-${Date.now()}`,
      patientCode: `AMG-PT-${nextNum}`,
      createdAt: new Date().toISOString(),
      isDemoData: true,
    };
    setPatients((prev) => [newPatient, ...prev]);
    showToast(`Patient ${newPatient.fullName} (${newPatient.patientCode}) registered.`);
    return newPatient;
  };

  const updatePatient = (id: string, updates: Partial<Patient>) => {
    setPatients((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
    showToast("Patient record updated.");
  };

  const addUploadedReport = (report: LabReport) => {
    setReports((prev) => [report, ...prev]);
    setSelectedReportId(report.id);
    setNotifications((prev) => [
      {
        id: `not-${Date.now()}`,
        title: `New report uploaded: ${report.reportCode}`,
        message: `${report.patientName} — ${report.reportTitle} (${report.status}).`,
        timestamp: "Just now",
        read: false,
        severity: report.status === "Verification Required" ? "warning" : "info",
        reportId: report.id,
      },
      ...prev,
    ]);
    showToast(`Report ${report.reportCode} uploaded and processed.`);
  };

  const verifyTestResult: AmgStoreContextValue["verifyTestResult"] = (
    reportId,
    testId,
    updates
  ) => {
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        const nextTests: ExtractedTestResult[] = r.tests.map((t) => {
          if (t.id !== testId) return t;
          const resultValue = updates.resultValue ?? t.resultValue;
          const unit = updates.unit ?? t.unit;
          const referenceRange =
            updates.refText !== undefined
              ? parseReferenceRange(updates.refText, unit)
              : t.referenceRange;
          const numeric = Number(resultValue);
          const classification = classifyTestResult({
            resultValue,
            referenceRange,
            labFlag: t.labFlag,
          });
          return {
            ...t,
            resultValue,
            numericValue: Number.isNaN(numeric) ? undefined : numeric,
            unit,
            referenceRange,
            classification,
            verifiedByStaff: updates.verifiedByStaff,
            needsVerification: !updates.verifiedByStaff,
          };
        });
        const allVerified = nextTests.every((t) => t.verifiedByStaff);
        const nextStatus: ReportStatus =
          allVerified && r.status === "Verification Required" ? "Verified" : r.status;
        return {
          ...r,
          tests: nextTests,
          status: nextStatus,
          latestUpdateTitle: allVerified
            ? "Extraction verified"
            : "Partial verification saved",
          latestUpdateDetail: allVerified
            ? "All extracted markers confirmed by laboratory staff"
            : `${nextTests.filter((t) => !t.verifiedByStaff).length} marker(s) still require confirmation`,
          auditLog: [
            makeAudit(
              reportId,
              "Test Value Verified",
              `Updated/verified marker ${testId} against original PDF.`
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast("Extracted test result verified.");
  };

  const markAllVerified = (reportId: string) => {
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        return {
          ...r,
          status: r.status === "Verification Required" || r.status === "Uploaded" ? "Verified" : r.status,
          tests: r.tests.map((t) => ({
            ...t,
            verifiedByStaff: true,
            needsVerification: false,
          })),
          latestUpdateTitle: "All markers verified",
          latestUpdateDetail: `Confirmed by ${currentStaff.name} — ready for AI explanation`,
          auditLog: [
            makeAudit(
              reportId,
              "All Markers Verified",
              `Confirmed all ${r.tests.length} extracted test results.`
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast("All extracted markers verified.");
  };

  const applyGeneratedExplanation: AmgStoreContextValue["applyGeneratedExplanation"] = (
    reportId,
    summary,
    tests,
    mode
  ) => {
    const map = new Map(tests.map((t) => [t.testId, t]));
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        return {
          ...r,
          status: "Awaiting Review",
          aiSummary: summary,
          aiMode: mode,
          aiGeneratedAt: new Date().toISOString(),
          tests: r.tests.map((t) => {
            const exp = map.get(t.id);
            if (!exp) return t;
            return {
              ...t,
              explanation: {
                whatItMeasures: exp.whatItMeasures,
                whatValueMeans: exp.whatValueMeans,
                rangeRelation: exp.rangeRelation,
                limitations: exp.limitations,
                doctorDiscussion: exp.doctorDiscussion,
              },
            };
          }),
          latestUpdateTitle: "AI explanation generated",
          latestUpdateDetail: `Generated in ${
            mode === "live" ? "Live AI" : "Demonstration"
          } mode — awaiting staff approval`,
          auditLog: [
            makeAudit(
              reportId,
              "AI Explanation Generated",
              `Structured JSON explanation validated (${mode} mode).`
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast("AI explanation generated and queued for staff review.");
  };

  const updateTestExplanation: AmgStoreContextValue["updateTestExplanation"] = (
    reportId,
    testId,
    updates
  ) => {
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        return {
          ...r,
          tests: r.tests.map((t) =>
            t.id === testId && t.explanation
              ? {
                  ...t,
                  explanation: {
                    ...t.explanation,
                    ...updates,
                    editedByReviewer: true,
                    lastEditedAt: new Date().toISOString(),
                  },
                }
              : t
          ),
          auditLog: [
            makeAudit(reportId, "Explanation Edited", `Edited explanation copy for test ${testId}.`),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast("Explanation text updated.");
  };

  const updateSummaryText = (reportId: string, summary: string) => {
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId
          ? {
              ...r,
              aiSummary: summary,
              auditLog: [
                makeAudit(reportId, "Summary Edited", "Reviewer updated overall patient summary."),
                ...r.auditLog,
              ],
            }
          : r
      )
    );
    showToast("Report summary saved.");
  };

  const approveReport = (reportId: string, reviewerNotes: string) => {
    if (
      currentStaff.role !== "authorized_reviewer" &&
      currentStaff.role !== "laboratory_admin"
    ) {
      showToast(
        "Only an Authorized Reviewer or Laboratory Admin can approve explanations for patient release.",
        "warning"
      );
      return false;
    }

    const target = reports.find((r) => r.id === reportId);
    if (!target) return false;
    if (target.tests.some((t) => !t.verifiedByStaff)) {
      showToast("All extracted test values must be verified before approval.", "warning");
      return false;
    }

    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        return {
          ...r,
          status: "Ready to Send",
          reviewerName: currentStaff.name,
          reviewerNotes,
          approvedAt: new Date().toISOString(),
          latestUpdateTitle: "Approved for patient release",
          latestUpdateDetail: `Signed off by ${currentStaff.name} — ready to send secure link`,
          auditLog: [
            makeAudit(
              reportId,
              "Explanation Approved",
              reviewerNotes || "Approved for patient release."
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast(`Report ${target.reportCode} approved and marked Ready to Send.`);
    return true;
  };

  const requestCorrection = (reportId: string, note: string) => {
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: "Verification Required",
              reviewerNotes: note,
              latestUpdateTitle: "Correction requested",
              latestUpdateDetail: note || "Returned to laboratory staff for verification",
              auditLog: [
                makeAudit(reportId, "Correction Requested", note || "Returned for re-verification."),
                ...r.auditLog,
              ],
            }
          : r
      )
    );
    showToast("Report returned for laboratory correction.", "warning");
  };

  const updateReportStatus = (reportId: string, status: ReportStatus, detail: string) => {
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status,
              latestUpdateTitle: status,
              latestUpdateDetail: detail,
              auditLog: [makeAudit(reportId, `Status: ${status}`, detail), ...r.auditLog],
            }
          : r
      )
    );
  };

  const sendReportDelivery: AmgStoreContextValue["sendReportDelivery"] = ({
    reportId,
    channel,
  }) => {
    const report = reports.find((r) => r.id === reportId);
    if (!report) return null;

    const allowedStatuses: ReportStatus[] = ["Approved", "Ready to Send", "Sent", "Delivered", "Viewed"];
    if (!allowedStatuses.includes(report.status)) {
      showToast(
        "Safety block: Unapproved reports cannot be sent to patients. Complete review and approval first.",
        "error"
      );
      return null;
    }

    const patient = patients.find((p) => p.id === report.patientId);
    const recipientMasked =
      channel === "email"
        ? patient?.email.replace(/(.{1}).+(@.+)/, "$1***$2") || "patient@demo.invalid"
        : patient?.phone.replace(/\d(?=\d{4})/g, "•") || "+91 ••••• 00000";

    const newRecord: DeliveryRecord = {
      id: `del-${Date.now()}`,
      reportId: report.id,
      patientId: report.patientId,
      patientName: report.patientName,
      reportTitle: report.reportTitle,
      channel,
      recipientMasked,
      // Never claim actual delivery when messaging credentials are unconfigured
      status: "simulated_sent",
      isSimulated: true,
      secureToken: `amg_tok_${report.reportCode.toLowerCase()}_${Math.random()
        .toString(36)
        .slice(2, 8)}`,
      expiresAt: new Date(Date.now() + 14 * 86400000).toISOString(),
      sentAt: new Date().toISOString(),
      otpVerified: false,
    };

    setDeliveries((prev) => [newRecord, ...prev]);
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: "Sent",
              latestUpdateTitle: "Simulated delivery dispatched",
              latestUpdateDetail: `Secure expiring link generated via ${channel.toUpperCase()} (Simulated — no live provider credentials)`,
              auditLog: [
                makeAudit(
                  reportId,
                  "Simulated Delivery Sent",
                  `Channel: ${channel}. Secure expiring token issued.`
                ),
                ...r.auditLog,
              ],
            }
          : r
      )
    );
    showToast(
      `Simulated ${channel.toUpperCase()} dispatch recorded for ${report.patientName} (external provider not configured).`,
      "info"
    );
    return newRecord;
  };

  const revokeDelivery = (deliveryId: string) => {
    setDeliveries((prev) =>
      prev.map((d) =>
        d.id === deliveryId
          ? { ...d, status: "revoked", revokedAt: new Date().toISOString() }
          : d
      )
    );
    showToast("Secure report access link revoked.", "warning");
  };

  const resendDelivery = (deliveryId: string) => {
    const existing = deliveries.find((d) => d.id === deliveryId);
    if (!existing) return;
    sendReportDelivery({ reportId: existing.reportId, channel: existing.channel });
  };

  const markDeliveryViewed = (reportId: string) => {
    const now = new Date().toISOString();
    setDeliveries((prev) =>
      prev.map((d) =>
        d.reportId === reportId && d.status !== "revoked"
          ? { ...d, viewedAt: now, otpVerified: true }
          : d
      )
    );
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId && (r.status === "Sent" || r.status === "Delivered" || r.status === "Ready to Send" || r.status === "Approved")
          ? {
              ...r,
              status: "Viewed",
              latestUpdateTitle: "Viewed by patient",
              latestUpdateDetail: "Patient verified identity and opened the report",
            }
          : r
      )
    );
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const updateSettings = (updates: Partial<LabSettings>) => {
    setSettings((prev) => ({ ...prev, ...updates }));
    showToast("Laboratory settings saved.");
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setPatients(INITIAL_PATIENTS);
    setReports(INITIAL_REPORTS);
    setDeliveries(INITIAL_DELIVERIES);
    setNotifications(INITIAL_NOTIFICATIONS);
    setSettings(DEFAULT_LAB_SETTINGS);
    setSelectedReportId(INITIAL_REPORTS[0].id);
    showToast("Demonstration data restored to initial state.", "info");
  };

  return (
    <AmgStoreContext.Provider
      value={{
        currentStaff,
        staffProfiles: DEMO_STAFF_PROFILES,
        setCurrentStaff,
        patients,
        reports,
        deliveries,
        notifications,
        settings,
        selectedReportId,
        setSelectedReportId,
        toast,
        showToast,
        addPatient,
        updatePatient,
        addUploadedReport,
        verifyTestResult,
        markAllVerified,
        applyGeneratedExplanation,
        updateTestExplanation,
        updateSummaryText,
        approveReport,
        requestCorrection,
        updateReportStatus,
        sendReportDelivery,
        revokeDelivery,
        resendDelivery,
        markDeliveryViewed,
        markNotificationRead,
        markAllNotificationsRead,
        updateSettings,
        resetDemoData,
      }}
    >
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-lg border px-4 py-2.5 text-[13px] font-medium shadow-md transition-all"
          style={{
            backgroundColor:
              toast.type === "error"
                ? "#FDF4F2"
                : toast.type === "warning"
                  ? "#FBF7EC"
                  : "#123C40",
            borderColor:
              toast.type === "error"
                ? "#E8C3BA"
                : toast.type === "warning"
                  ? "#E8D5A3"
                  : "#1F5459",
            color:
              toast.type === "error"
                ? "#8F3E2D"
                : toast.type === "warning"
                  ? "#7A5D1F"
                  : "#FFFFFF",
          }}
        >
          <span>{toast.message}</span>
        </div>
      )}
    </AmgStoreContext.Provider>
  );
}

export function useAmgStore() {
  const ctx = useContext(AmgStoreContext);
  if (!ctx) throw new Error("useAmgStore must be used within AmgStoreProvider");
  return ctx;
}
