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
    updates: {
      testName?: string;
      resultValue?: string;
      unit?: string;
      refText?: string;
      verifiedByStaff: boolean;
    }
  ) => void;
  confirmPatientIdentity: (reportId: string, verified: boolean) => void;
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
const STORAGE_KEY = "amg_labs_smart_reports_v2";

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
  const [isDemoMode, setIsDemoMode] = useState(true);

  useEffect(() => {
    let active = true;
    async function initStore() {
      try {
        const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
        if (sessionRes.ok) {
          const sessionJson = (await sessionRes.json()) as {
            authenticated?: boolean;
            demoMode?: boolean;
          };
          const liveMode = sessionJson.demoMode === false;
          if (!active) return;
          setIsDemoMode(!liveMode);

          if (liveMode) {
            // Live mode: Supabase is authoritative; never load demo data or localStorage
            setPatients([]);
            setReports([]);
            setDeliveries([]);
            if (sessionJson.authenticated) {
              const [pRes, rRes] = await Promise.all([
                fetch("/api/patients", { cache: "no-store" }),
                fetch("/api/reports", { cache: "no-store" }),
              ]);
              if (active && pRes.ok) {
                const pJson = (await pRes.json()) as { patients?: Patient[] };
                if (Array.isArray(pJson.patients)) setPatients(pJson.patients);
              }
              if (active && rRes.ok) {
                const rJson = (await rRes.json()) as {
                  reports?: LabReport[];
                  deliveries?: DeliveryRecord[];
                };
                if (Array.isArray(rJson.reports)) {
                  setReports(rJson.reports);
                  if (rJson.reports[0]) setSelectedReportId(rJson.reports[0].id);
                }
                if (Array.isArray(rJson.deliveries)) setDeliveries(rJson.deliveries);
              }
            }
            setHydrated(true);
            return;
          }
        }
      } catch {
        // Fallback to isolated demo state when offline during local preview
      }

      // Demonstration mode: isolated fictional data with local preview persistence
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && active) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed.patients) && parsed.patients.length > 0) setPatients(parsed.patients);
          if (Array.isArray(parsed.reports) && parsed.reports.length > 0) setReports(parsed.reports);
          if (Array.isArray(parsed.deliveries)) setDeliveries(parsed.deliveries);
          if (parsed.settings) setSettings({ ...DEFAULT_LAB_SETTINGS, ...parsed.settings });
        }
      } catch {
        // Ignore storage parse issues
      }
      if (active) setHydrated(true);
    }
    initStore();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !isDemoMode) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ patients, reports, deliveries, settings })
      );
    } catch {
      // Ignore quota errors
    }
  }, [patients, reports, deliveries, settings, hydrated, isDemoMode]);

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
      showToast(`Switched to ${found.name}`, "info");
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
    showToast(`Added ${newPatient.fullName}.`);
    return newPatient;
  };

  const updatePatient = (id: string, updates: Partial<Patient>) => {
    setPatients((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
    showToast("Patient updated.");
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
    showToast(`Uploaded ${report.reportCode}.`);
  };

  const verifyTestResult: AmgStoreContextValue["verifyTestResult"] = (
    reportId,
    testId,
    updates
  ) => {
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        let changeSummary = `Verified marker ${testId} against original PDF.`;
        const nextTests: ExtractedTestResult[] = r.tests.map((t) => {
          if (t.id !== testId) return t;
          const testName = updates.testName ?? t.testName;
          const resultValue = updates.resultValue ?? t.resultValue;
          const unit = updates.unit ?? t.unit;
          const referenceRange =
            updates.refText !== undefined
              ? parseReferenceRange(updates.refText, unit)
              : t.referenceRange;
          const strippedNum = resultValue
            .replace(/^(?:<=|>=|≤|≥|<|>)\s*/, "")
            .replace(/,/g, "")
            .trim();
          const numeric = strippedNum ? Number(strippedNum) : Number.NaN;
          const classification = classifyTestResult({
            resultValue,
            referenceRange,
            labFlag: t.labFlag,
          });
          const diffs: string[] = [];
          if (testName !== t.testName) diffs.push(`name "${t.testName}" -> "${testName}"`);
          if (resultValue !== t.resultValue) diffs.push(`value "${t.resultValue}" -> "${resultValue}"`);
          if (unit !== t.unit) diffs.push(`unit "${t.unit || "none"}" -> "${unit || "none"}"`);
          if (updates.refText !== undefined && updates.refText !== t.referenceRange.rawText) {
            diffs.push(`range "${t.referenceRange.rawText || "none"}" -> "${updates.refText || "none"}"`);
          }
          if (diffs.length > 0) {
            changeSummary = `Corrected ${t.testName}: ${diffs.join(", ")}.`;
          } else {
            changeSummary = `Confirmed ${t.testName} (${resultValue} ${unit}).`;
          }
          return {
            ...t,
            testName,
            resultValue,
            numericValue: Number.isNaN(numeric) ? undefined : numeric,
            unit,
            referenceRange,
            classification,
            unreadableFlag: false,
            verifiedByStaff: updates.verifiedByStaff,
            needsVerification: !updates.verifiedByStaff,
          };
        });
        const allVerified = nextTests.every((t) => t.verifiedByStaff);
        const identityOk = r.patientIdentityVerified !== false;
        const fullyVerified = allVerified && identityOk;
        const nextStatus: ReportStatus =
          fullyVerified && r.status === "Verification Required" ? "Verified" : r.status;
        return {
          ...r,
          tests: nextTests,
          status: nextStatus,
          latestUpdateTitle: fullyVerified
            ? "Extraction verified"
            : "Partial verification saved",
          latestUpdateDetail: fullyVerified
            ? "All extracted markers and patient identity confirmed by laboratory staff"
            : !identityOk
              ? "Patient identity confirmation still required"
              : `${nextTests.filter((t) => !t.verifiedByStaff).length} marker(s) still require confirmation`,
          auditLog: [
            makeAudit(
              reportId,
              changeSummary.startsWith("Corrected") ? "Test Value Corrected & Verified" : "Test Value Verified",
              changeSummary
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast("Extracted test result verified.");
  };

  const confirmPatientIdentity = (reportId: string, verified: boolean) => {
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        const allTestsVerified = r.tests.every((t) => t.verifiedByStaff);
        const nextStatus: ReportStatus =
          verified && allTestsVerified && (r.status === "Verification Required" || r.status === "Uploaded")
            ? "Verified"
            : r.status;
        return {
          ...r,
          patientIdentityVerified: verified,
          status: nextStatus,
          latestUpdateTitle: verified ? "Patient identity verified" : "Patient identity unverified",
          latestUpdateDetail: verified
            ? `Patient record (${r.patientName} / ${r.patientCode}) confirmed by ${currentStaff.name}`
            : "Patient identity requires staff confirmation",
          auditLog: [
            makeAudit(
              reportId,
              "Patient Identity Verified",
              `Staff ${verified ? "confirmed" : "unconfirmed"} patient identity for ${r.patientName} (${r.patientCode}).`
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast(verified ? "Patient identity confirmed." : "Patient identity marked unverified.", "info");
  };

  const markAllVerified = (reportId: string) => {
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        const identityOk = r.patientIdentityVerified !== false;
        return {
          ...r,
          status:
            identityOk && (r.status === "Verification Required" || r.status === "Uploaded")
              ? "Verified"
              : r.status,
          tests: r.tests.map((t) => ({
            ...t,
            unreadableFlag: false,
            verifiedByStaff: true,
            needsVerification: false,
          })),
          latestUpdateTitle: identityOk ? "All markers verified" : "Markers verified (confirm identity)",
          latestUpdateDetail: identityOk
            ? `Confirmed by ${currentStaff.name}`
            : "All markers confirmed; confirm patient identity to proceed",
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
          latestUpdateTitle: "Summary ready",
          latestUpdateDetail: "Ready for approval",
          auditLog: [
            makeAudit(
              reportId,
              "Summary Generated",
              "Patient summary drafted."
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast("Summary ready for review.");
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
    const target = reports.find((r) => r.id === reportId);
    if (!target) return false;

    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        return {
          ...r,
          status: "Ready to Send",
          reviewerName: currentStaff.name,
          reviewerNotes,
          approvedAt: new Date().toISOString(),
          tests: r.tests.map((t) => ({
            ...t,
            verifiedByStaff: true,
            needsVerification: false,
          })),
          latestUpdateTitle: "Approved",
          latestUpdateDetail: `Approved by ${currentStaff.name}`,
          auditLog: [
            makeAudit(
              reportId,
              "Approved",
              reviewerNotes || "Approved for release."
            ),
            ...r.auditLog,
          ],
        };
      })
    );
    showToast(`${target.reportCode} approved and ready to send.`);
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
    showToast("Returned for verification.", "info");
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
      showToast("Approve the report before sending.", "info");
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
              latestUpdateTitle: "Sent to patient",
              latestUpdateDetail: `Sent via ${channel.toUpperCase()}`,
              auditLog: [
                makeAudit(
                  reportId,
                  "Report Sent",
                  `Sent via ${channel}.`
                ),
                ...r.auditLog,
              ],
            }
          : r
      )
    );
    showToast(`Sent to ${report.patientName} via ${channel.toUpperCase()}.`);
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
    showToast("Access link revoked.", "info");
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
    showToast("Settings saved.");
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setPatients(INITIAL_PATIENTS);
    setReports(INITIAL_REPORTS);
    setDeliveries(INITIAL_DELIVERIES);
    setNotifications(INITIAL_NOTIFICATIONS);
    setSettings(DEFAULT_LAB_SETTINGS);
    setSelectedReportId(INITIAL_REPORTS[0].id);
    showToast("Data reset.", "info");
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
        confirmPatientIdentity,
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
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-lg border border-[#1F5459] bg-[#123C40] px-4 py-2.5 text-[13px] font-medium text-white shadow-md transition-all"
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
