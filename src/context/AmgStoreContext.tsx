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

export interface AuthenticatedActorLite {
  userId: string;
  email: string;
  roles: string[];
  staffProfileId: string | null;
  fullName: string;
  roleTitle: string | null;
  patientId: string | null;
}

interface AmgStoreContextValue {
  isDemoMode: boolean;
  authAuthenticated: boolean;
  authLoading: boolean;
  authActor: AuthenticatedActorLite | null;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshLiveStore: () => Promise<void>;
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

  liveAction: (id: string, action: string, payload: object, method?: "POST" | "PATCH") => Promise<boolean>;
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
  const [authAuthenticated, setAuthAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authActor, setAuthActor] = useState<AuthenticatedActorLite | null>(null);

  const loadLiveSessionAndData = async (isActive: () => boolean = () => true) => {
    setAuthLoading(true);
    try {
      const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
      if (sessionRes.ok) {
        const sessionJson = (await sessionRes.json()) as {
          authenticated?: boolean;
          demoMode?: boolean;
          actor?: AuthenticatedActorLite | null;
        };
        const liveMode = sessionJson.demoMode === false;
        if (!isActive()) return;
        setIsDemoMode(!liveMode);
        setAuthAuthenticated(Boolean(sessionJson.authenticated));
        setAuthActor(sessionJson.actor ?? null);

        if (liveMode) {
          // Live mode: Supabase is authoritative; never load demo data or localStorage
          setPatients([]);
          setReports([]);
          setDeliveries([]);
          setNotifications([]);

          if (sessionJson.authenticated && sessionJson.actor) {
            const actor = sessionJson.actor;
            const initials =
              actor.fullName
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() || "")
                .join("") || "ST";
            const primaryRole =
              (actor.roles[0] as StaffProfile["role"]) || "laboratory_staff";
            setCurrentStaffState({
              id: actor.staffProfileId || actor.userId,
              name: actor.fullName,
              role: primaryRole,
              roleTitle: actor.roleTitle || primaryRole.replace(/_/g, " "),
              email: actor.email,
              initials,
              avatarBg: "#E5EEEB",
            });

            const isStaffActor = actor.roles.some((r) =>
              ["laboratory_admin", "laboratory_staff", "authorized_reviewer"].includes(r)
            );

            if (isStaffActor) {
              const [pRes, rRes] = await Promise.all([
                fetch("/api/patients", { cache: "no-store" }),
                fetch("/api/reports", { cache: "no-store" }),
              ]);
              if (isActive() && pRes.ok) {
                const pJson = (await pRes.json()) as { patients?: Patient[] };
                if (Array.isArray(pJson.patients)) setPatients(pJson.patients);
              }
              if (isActive() && rRes.ok) {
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
            } else {
              // Patient user: fetch RLS-scoped released reports & own profile only
              const portalRes = await fetch("/api/portal/reports", { cache: "no-store" });
              if (isActive() && portalRes.ok) {
                const portalJson = (await portalRes.json()) as {
                  patient?: Patient | null;
                  patients?: Patient[];
                  reports?: LabReport[];
                };
                if (Array.isArray(portalJson.patients)) {
                  setPatients(portalJson.patients);
                } else if (portalJson.patient) {
                  setPatients([portalJson.patient]);
                }
                if (Array.isArray(portalJson.reports)) {
                  setReports(portalJson.reports);
                  if (portalJson.reports[0]) setSelectedReportId(portalJson.reports[0].id);
                }
              }
            }
          }
          setAuthLoading(false);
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
      if (saved && isActive()) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.patients) && parsed.patients.length > 0) setPatients(parsed.patients);
        if (Array.isArray(parsed.reports) && parsed.reports.length > 0) setReports(parsed.reports);
        if (Array.isArray(parsed.deliveries)) setDeliveries(parsed.deliveries);
        if (parsed.settings) setSettings({ ...DEFAULT_LAB_SETTINGS, ...parsed.settings });
      }
    } catch {
      // Ignore storage parse issues
    }
    if (isActive()) {
      setAuthLoading(false);
      setHydrated(true);
    }
  };

  useEffect(() => {
    let active = true;
    void loadLiveSessionAndData(() => active);
    return () => {
      active = false;
    };
  }, []);

  const signIn = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        return { ok: false, error: json.error || "Sign-in failed." };
      }
      await loadLiveSessionAndData();
      showToast("Signed in successfully.");
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error during sign-in." };
    }
  };

  const signOut = async () => {
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
    } catch {
      // Ignore network errors on sign-out
    }
    setAuthAuthenticated(false);
    setAuthActor(null);
    if (!isDemoMode) {
      setPatients([]);
      setReports([]);
      setDeliveries([]);
    }
    showToast("Signed out.", "info");
  };

  const refreshLiveStore = async () => {
    await loadLiveSessionAndData();
  };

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
    if (!isDemoMode) {
      showToast("Staff identity is verified by your signed-in session.", "info");
      return;
    }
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
    const optimisticPatient: Patient = {
      ...input,
      id: `pt-${Date.now()}`,
      patientCode: `AMG-PT-${nextNum}`,
      createdAt: new Date().toISOString(),
      isDemoData: isDemoMode,
    };

    if (!isDemoMode) {
      void (async () => {
        try {
          const res = await fetch("/api/patients", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fullName: input.fullName,
              age: input.age,
              sex: input.sex,
              dateOfBirth: input.dateOfBirth || undefined,
              phone: input.phone,
              email: input.email && !input.email.endsWith("@demo.invalid") ? input.email : "",
              digitalDeliveryConsent: input.consent.digitalDeliveryConsent,
              aiExplanationConsent: input.consent.aiExplanationConsent,
              authorizedChannels: input.consent.authorizedChannels,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as { patient?: Patient; error?: string };
          if (!res.ok || !data.patient) {
            throw new Error(data.error || "Unable to register patient.");
          }
          setPatients((prev) => [data.patient!, ...prev]);
          showToast(`Registered ${data.patient.fullName}.`);
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : "Failed to register patient.",
            "error"
          );
        }
      })();
      return optimisticPatient;
    }

    setPatients((prev) => [optimisticPatient, ...prev]);
    showToast(`Added ${optimisticPatient.fullName}.`);
    return optimisticPatient;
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

  const liveAction = async (id: string, action: string, payload: object, method?: "POST" | "PATCH") => {
    try {
      const response = await fetch("/api/reports/" + encodeURIComponent(id) + "/" + action, {
        method:method ?? "POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(action === "verify" ? {...payload,revision:reports.find(r => r.id === id)?.reviewRevision} : payload),
      });
      const data = await response.json();
      if (!response.ok || !data.report) throw new Error(data.error || "Unable to save report.");
      setReports(prev => prev.map(r => r.id === id ? data.report : r));
      showToast("Report updated.");
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Report update failed.", "error");
      return false;
    }
  };

  const verifyTestResult: AmgStoreContextValue["verifyTestResult"] = (
    reportId,
    testId,
    updates
  ) => {
    if (!isDemoMode) { void liveAction(reportId, "verify", {testUpdates:[{testId,...updates}]}); return; }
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
            unreadableFlag: !resultValue.trim(),
            verifiedByStaff: !!resultValue.trim() && updates.verifiedByStaff,
            needsVerification: !updates.verifiedByStaff,
          };
        });
        const allVerified = nextTests.length > 0 && nextTests.every((t) => t.verifiedByStaff);
        const identityOk = r.patientIdentityVerified !== false;
        const fullyVerified = allVerified && identityOk;
        const nextStatus: ReportStatus =
          fullyVerified ? "Verified" : "Verification Required";
        return {
          ...r,
          aiSummary: undefined, approvedAt: undefined,
          tests: nextTests.map(t => ({...t, explanation:undefined})),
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
    if (!isDemoMode) { void liveAction(reportId, "verify", {patientIdentityVerified:verified}); return; }
    setReports((prev) =>
      prev.map((r) => {
        if (r.id !== reportId) return r;
        const allTestsVerified = r.tests.length > 0 && r.tests.every((t) => t.verifiedByStaff);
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
    if (!isDemoMode) { void liveAction(reportId, "verify", {verifyAllTests:true}); return; }
    const target = reports.find(r => r.id === reportId);
    if (!target?.tests.length || target.tests.some(t => t.unreadableFlag || !t.resultValue.trim())) { showToast("Resolve missing values first.","warning"); return; }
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

  const revisionOf = (id: string) => reports.find(r => r.id === id)?.reviewRevision;

  const updateTestExplanation: AmgStoreContextValue["updateTestExplanation"] = (
    reportId,
    testId,
    updates
  ) => {
    if (!isDemoMode) { void liveAction(reportId, "explain", {revision:revisionOf(reportId), testId,...updates}, "PATCH"); return; }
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
    if (!isDemoMode) { void liveAction(reportId,"explain",{revision:revisionOf(reportId),summary},"PATCH"); return; }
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
    if (!target?.tests.length || target.patientIdentityVerified === false || !target.aiSummary || target.tests.some(t => !t.verifiedByStaff || t.unreadableFlag || !t.resultValue.trim() || !t.explanation)) return false;
    if (!isDemoMode) {
      void liveAction(reportId,"approve",{revision:target.reviewRevision,decision:"approved",explanationsReviewed:true,reviewerNotes});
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
    if (!isDemoMode) { void liveAction(reportId,"approve",{revision:reports.find(r => r.id === reportId)?.reviewRevision,decision:"correction_requested",explanationsReviewed:false,reviewerNotes:note}); return; }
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

    if (!isDemoMode) {
      void (async () => {
        try {
          const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/deliver`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ channel }),
          });
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) throw new Error(data.error || "Unable to record delivery.");
          await loadLiveSessionAndData();
          showToast(`Recorded delivery for ${report.patientName} via ${channel.toUpperCase()} (simulated).`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Delivery failed.", "error");
        }
      })();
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
        isDemoMode,
        authAuthenticated,
        authLoading,
        authActor,
        signIn,
        signOut,
        refreshLiveStore,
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
        liveAction,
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
