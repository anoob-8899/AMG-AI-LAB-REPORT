"use client";
import { reportPdf } from "@/lib/report-download";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  Home,
  Lock,
  MessageSquare,
  Phone,
  Search,
  Share2,
  ShieldCheck,
  User,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { AmgLogo } from "@/components/brand/AmgLogo";
import { AvatarPortrait } from "@/components/shared/AvatarPortrait";
import { ExtractedTestResult, LabReport } from "@/types/lab";
import { classificationLabel } from "@/lib/reference-range";
import { TestExplanationSheet } from "@/components/portal/TestExplanationSheet";
import { TrendChart, TrendPoint } from "@/components/portal/TrendChart";
import { PatientAssistantDrawer } from "@/components/portal/PatientAssistantDrawer";

type PortalTab = "home" | "reports" | "trends" | "profile";

const RELEASED_STATUSES = ["Approved", "Ready to Send", "Sent", "Delivered", "Viewed"];

export default function PatientPortalPage() {
  const {
    isDemoMode,
    authAuthenticated,
    authLoading,
    authActor,
    signIn,
    signOut,
    patients,
    reports,
    settings,
    markDeliveryViewed,
    showToast,
  } = useAmgStore();

  // Default to Suresh Iyer (has approved current report + 2 compatible historical reports for Trends)
  const demoAuthorizedPatients = patients.filter((p) =>
    reports.some((r) => r.patientId === p.id && RELEASED_STATUSES.includes(r.status))
  );
  const [activePatientId, setActivePatientId] = useState<string>(
    demoAuthorizedPatients.find((p) => p.id === "pt-5")?.id ||
      demoAuthorizedPatients[0]?.id ||
      "pt-5"
  );
  const [otpVerified, setOtpVerified] = useState<boolean>(false);
  const [otpInput, setOtpInput] = useState<string>("482910");
  const [otpError, setOtpError] = useState<string>("");
  const [loginEmail, setLoginEmail] = useState<string>("");
  const [loginPassword, setLoginPassword] = useState<string>("");
  const [loginSubmitting, setLoginSubmitting] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string>("");

  const isStaffActor = Boolean(
    authActor?.roles.some((r) =>
      ["laboratory_admin", "laboratory_staff", "authorized_reviewer"].includes(r)
    )
  );

  const [tab, setTab] = useState<PortalTab>("home");
  const [activeReportId, setActiveReportId] = useState<string>("");
  const [selectedTest, setSelectedTest] = useState<ExtractedTestResult | null>(null);
  const [assistantOpen, setAssistantOpen] = useState<boolean>(false);
  const [contactOpen, setContactOpen] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>("");

  const patient = isDemoMode
    ? patients.find((p) => p.id === activePatientId) || demoAuthorizedPatients[0] || patients[0]
    : patients.find((p) => p.id === authActor?.patientId) || patients[0];

  // Strict patient isolation: ONLY this patient's staff-approved reports are ever accessible
  const authorizedReports = useMemo(
    () =>
      reports
        .filter((r) => {
          if (!RELEASED_STATUSES.includes(r.status)) return false;
          if (isDemoMode) return r.patientId === patient?.id;
          return !patient || r.patientId === patient.id;
        })
        .sort((a, b) => b.reportDate.localeCompare(a.reportDate)),
    [reports, patient, isDemoMode]
  );

  const handleLiveSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginSubmitting(true);
    const result = await signIn(loginEmail.trim(), loginPassword);
    setLoginSubmitting(false);
    if (!result.ok) {
      setLoginError(result.error || "Invalid email or password.");
    }
  };

  const activeReport: LabReport | undefined =
    authorizedReports.find((r) => r.id === activeReportId) || authorizedReports[0];

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDemoMode) {
      setOtpError("Live patient access requires verified server authentication. Demonstration OTPs are disabled.");
      return;
    }
    if (otpInput.trim() !== "482910") {
      setOtpError("Invalid verification code. Use demo code 482910.");
      return;
    }
    setOtpError("");
    setOtpVerified(true);
    if (activeReport) {
      markDeliveryViewed(activeReport.id);
    }
  };

  const downloadPdf = async (report: LabReport, kind: "original" | "explained") => {
    try {
      const blob = await reportPdf(report, kind);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        kind === "original"
          ? report.originalFileName
          : `${report.reportCode}_AMG_Explained.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(
        kind === "original"
          ? "Original laboratory PDF downloaded."
          : "Explained Smart Health Report PDF downloaded."
      );
    } catch {
      showToast("Unable to download PDF right now.", "error");
    }
  };

  const handleShare = async () => {
    if (!activeReport) return;
    const shareUrl = `${window.location.origin}/portal`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Secure portal link copied. Recipient still requires identity verification.");
    } catch {
      showToast("Share link ready: " + shareUrl, "info");
    }
  };

  // Build strictly compatible trends (same testCode + unit + methodology)
  const compatibleTrends = useMemo(() => {
    const seriesMap = new Map<
      string,
      {
        testName: string;
        unit: string;
        methodology: string;
        refMin?: number;
        refMax?: number;
        points: TrendPoint[];
      }
    >();

    for (const r of authorizedReports) {
      for (const t of r.tests) {
        if (t.numericValue === undefined || !t.unit) continue;
        const key = `${t.testCode}__${t.unit}__${t.methodology || "std"}`;
        const existing = seriesMap.get(key) || {
          testName: t.testName,
          unit: t.unit,
          methodology: t.methodology || "Standard",
          refMin: t.referenceRange.min,
          refMax: t.referenceRange.max,
          points: [],
        };
        existing.points.push({
          date: r.reportDate,
          value: t.numericValue,
          reportCode: r.reportCode,
        });
        seriesMap.set(key, existing);
      }
    }

    return Array.from(seriesMap.values()).filter((s) => s.points.length >= 2);
  }, [authorizedReports]);

  // Live Mode: require server-verified Supabase authentication (no demo OTP bypass)
  if (!isDemoMode && authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F0F2F1] px-4 py-8">
        <div className="amg-card w-full max-w-[390px] p-6 text-center text-[13px] text-[#64736F]">
          Checking patient session...
        </div>
      </div>
    );
  }

  if (!isDemoMode && !authAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F0F2F1] px-4 py-8">
        <div className="w-full max-w-[390px] space-y-5">
          <div className="flex flex-col items-center text-center">
            <AmgLogo size={42} tint={settings.logoTint} />
            <h1 className="mt-3 text-[18px] font-semibold text-[#202928]">
              {settings.labName}
            </h1>
            <p className="text-[12px] text-[#64736F]">{settings.subtitle}</p>
          </div>

          <div className="amg-card p-5">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#202928]">
              <Lock className="h-4 w-4 text-[#388E83]" strokeWidth={1.75} />
              Patient Portal Sign In
            </div>
            <p className="mt-1.5 text-[12px] text-[#64736F]">
              Sign in with your authorized AMG Labs patient account to view your approved reports.
            </p>

            <form onSubmit={handleLiveSignIn} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5A57]">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="patient@example.com"
                  className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 text-[13px] text-[#202928] focus:border-[#388E83] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5A57]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 text-[13px] text-[#202928] focus:border-[#388E83] focus:outline-none"
                />
              </div>

              {loginError && (
                <div className="rounded-[8px] bg-[#F0F2F1] px-3 py-2 text-[11.5px] text-[#202928]">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={loginSubmitting}
                className="w-full rounded-[8px] bg-[#123C40] py-2.5 text-[13px] font-medium text-white hover:bg-[#0E2F33] disabled:opacity-60"
              >
                {loginSubmitting ? "Signing In..." : "Sign In to My Reports"}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // OTP Identity Verification Screen (Demonstration Mode only)
  if (isDemoMode && settings.requireOtpForPatients && !otpVerified) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F0F2F1] px-4 py-8">
        <div className="w-full max-w-[390px] space-y-5">
          <div className="flex flex-col items-center text-center">
            <AmgLogo size={42} tint={settings.logoTint} />
            <h1 className="mt-3 text-[18px] font-semibold text-[#202928]">
              {settings.labName}
            </h1>
            <p className="text-[12px] text-[#64736F]">{settings.subtitle}</p>
          </div>

          <div className="amg-card p-5">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#202928]">
              <Lock className="h-4 w-4 text-[#388E83]" strokeWidth={1.75} />
              Verify Your Identity
            </div>
            <p className="mt-1.5 text-[12px] text-[#64736F]">
              Enter the code sent to{" "}
              <span className="font-medium text-[#202928]">
                {patient?.phone.replace(/\d(?=\d{4})/g, "•")}
              </span>
            </p>

            <form onSubmit={handleVerifyOtp} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5A57]">
                  Verification Code (482910)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2.5 text-center text-[16px] font-semibold tracking-[0.28em] text-[#202928] focus:border-[#388E83] focus:outline-none"
                />
              </div>

              {otpError && (
                <div className="rounded-[8px] bg-[#F0F2F1] px-3 py-2 text-[11.5px] text-[#202928]">
                  {otpError}
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-[8px] bg-[#123C40] py-2.5 text-[13px] font-medium text-white hover:bg-[#0E2F33]"
              >
                Open My Report
              </button>
            </form>

            <div className="mt-4 border-t border-[#EAECEB] pt-3 text-[11px] text-[#64736F]">
              <div className="mb-1.5 font-medium text-[#4B5A57]">
                Patient
              </div>
              <select
                value={activePatientId}
                onChange={(e) => setActivePatientId(e.target.value)}
                className="w-full rounded-[7px] border border-[#DCE3E0] bg-white px-2.5 py-1.5 text-[12px] text-[#202928]"
              >
                {demoAuthorizedPatients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.patientCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="text-center">
            <Link
              href="/"
              className="text-[12px] font-medium text-[#388E83] hover:underline"
            >
              ← Return to Laboratory Staff Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Counts for Latest Report Card
  const withinCount = activeReport
    ? activeReport.tests.filter((t) => t.classification === "within_range").length
    : 0;
  const outsideCount = activeReport
    ? activeReport.tests.filter(
        (t) =>
          t.classification === "above_range" ||
          t.classification === "below_range" ||
          t.classification === "critical_urgent"
      ).length
    : 0;
  const unclassifiedCount = activeReport
    ? activeReport.tests.filter((t) => t.classification === "unclassified").length
    : 0;
  const totalCount = Math.max(1, activeReport?.tests.length || 0);

  const filteredHistory = authorizedReports.filter((r) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.reportTitle.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q) ||
      r.reportCode.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#F0F2F1] pb-[78px]">
      {/* Mobile-First Centered Container (360px - 430px primary target, scales gracefully) */}
      <div className="mx-auto min-h-screen w-full max-w-[430px] bg-[#F0F2F1]">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E6EAE8] bg-[#F0F2F1]/95 px-4 py-3 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <AmgLogo size={26} tint={settings.logoTint} />
            <div>
              <div className="text-[14px] font-semibold leading-tight text-[#202928]">
                {settings.labName}
              </div>
              <div className="text-[10px] leading-tight text-[#64736F]">
                {settings.subtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                showToast("All approved reports are up to date.", "info")
              }
              className="rounded-full p-1.5 text-[#374643] hover:bg-[#E5EEEB]"
              aria-label="Notifications"
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.65} />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedTest(null);
                setTab("profile");
              }}
              aria-label="Patient Profile"
            >
              <AvatarPortrait
                name={patient?.fullName || "Patient"}
                initials={patient?.initials || "PT"}
                size={30}
              />
            </button>
          </div>
        </header>

        {/* Main Mobile Content */}
        <main className="px-4 pt-4">
          {selectedTest && activeReport ? (
            <TestExplanationSheet
              test={selectedTest}
              report={activeReport}
              settings={settings}
              onBack={() => setSelectedTest(null)}
            />
          ) : tab === "home" && activeReport ? (
            <div className="space-y-4 pb-4">
              {/* Patient Welcome Section */}
              <section className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AvatarPortrait
                    name={patient?.fullName || authActor?.fullName || "Patient"}
                    initials={patient?.initials || "PT"}
                    size={42}
                  />
                  <div>
                    <div className="text-[11.5px] text-[#64736F]">Welcome back,</div>
                    <h1 className="text-[16.5px] font-semibold leading-tight text-[#202928]">
                      {patient?.fullName || authActor?.fullName || "Patient"}
                    </h1>
                    <div className="text-[11px] text-[#869490]">
                      {patient?.patientCode || authActor?.email || ""}
                    </div>
                  </div>
                </div>
                {(isDemoMode || isStaffActor) && (
                  <Link
                    href="/"
                    className="rounded-[7px] border border-[#DCE3E0] bg-[#F8F9F8] px-2.5 py-1 text-[11px] font-medium text-[#4B5A57] hover:bg-[#E5EEEB]"
                  >
                    Staff View
                  </Link>
                )}
              </section>

              {/* Latest Report Card (No Health Score) */}
              <section className="amg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wide text-[#64736F]">
                      Latest Report
                    </div>
                    <h2 className="mt-0.5 text-[15px] font-semibold text-[#202928]">
                      {activeReport.reportTitle}
                    </h2>
                    <div className="mt-0.5 text-[11.5px] text-[#64736F]">
                      {activeReport.reportDate} &middot; {activeReport.reportCode}
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#E5EEEB] px-2 py-0.5 text-[10.5px] font-medium text-[#2A736A]">
                    <CheckCircle2 className="h-3 w-3" />
                    Reviewed
                  </span>
                </div>

                {/* Counts */}
                <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-[#EAECEB] pt-3 text-center">
                  <div>
                    <div className="text-[18px] font-semibold leading-none text-[#388E83]">
                      {withinCount}
                    </div>
                    <div className="mt-1 text-[10.5px] text-[#64736F]">Within Range</div>
                  </div>
                  <div>
                    <div className="text-[18px] font-semibold leading-none text-[#123C40]">
                      {outsideCount}
                    </div>
                    <div className="mt-1 text-[10.5px] text-[#64736F]">Outside Range</div>
                  </div>
                  <div>
                    <div className="text-[18px] font-semibold leading-none text-[#202928]">
                      {activeReport.tests.length}
                    </div>
                    <div className="mt-1 text-[10.5px] text-[#64736F]">Total Tests</div>
                  </div>
                </div>

                {/* Thin Segmented Progress Indicator */}
                <div className="mt-3 flex h-[5px] w-full overflow-hidden rounded-full bg-[#E5EAE8]">
                  {withinCount > 0 && (
                    <div
                      className="h-full bg-[#388E83]"
                      style={{ width: `${(withinCount / totalCount) * 100}%` }}
                    />
                  )}
                  {outsideCount > 0 && (
                    <div
                      className="h-full bg-[#123C40]"
                      style={{ width: `${(outsideCount / totalCount) * 100}%` }}
                    />
                  )}
                  {unclassifiedCount > 0 && (
                    <div
                      className="h-full bg-[#9AA7A3]"
                      style={{ width: `${(unclassifiedCount / totalCount) * 100}%` }}
                    />
                  )}
                </div>
              </section>

              {/* Report Summary */}
              <section className="rounded-[12px] bg-[#123C40] p-4 text-white shadow-card">
                <h2 className="text-[14px] font-semibold text-white">
                  Report Summary
                </h2>

                <p className="mt-2 text-[12.5px] leading-relaxed text-[#EBF4F3]">
                  {activeReport.aiSummary}
                </p>

                <div className="mt-3 flex items-center justify-between border-t border-white/15 pt-2.5 text-[11px] text-[#A8D5D0]">
                  <span>
                    {activeReport.reviewerName
                      ? `Reviewed by ${activeReport.reviewerName}`
                      : "Reviewed"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAssistantOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                  >
                    <MessageSquare className="h-3 w-3" />
                    Ask a Question
                  </button>
                </div>
              </section>

              {/* Understand Your Results */}
              <section className="amg-card p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[14.5px] font-semibold text-[#202928]">
                    Understand Your Results
                  </h2>
                  <span className="text-[11px] text-[#869490]">Tap any test</span>
                </div>

                <div className="mt-3 divide-y divide-[#EEF0EF]">
                  {activeReport.tests.map((test) => {
                    const barColor =
                      test.classification === "within_range"
                        ? "#388E83"
                        : test.classification === "unclassified"
                          ? "#9AA7A3"
                          : "#123C40";

                    return (
                      <button
                        key={test.id}
                        type="button"
                        onClick={() => setSelectedTest(test)}
                        className="flex w-full items-center justify-between gap-2.5 py-2.5 text-left transition-colors hover:bg-[#EEF2F0]/60"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="h-[28px] w-[3.5px] shrink-0 rounded-full"
                            style={{ backgroundColor: barColor }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-[#202928]">
                              {test.testName}
                            </div>
                            <div className="text-[11px] text-[#64736F]">
                              {classificationLabel(test.classification)}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right">
                            <div className="text-[13px] font-semibold text-[#202928]">
                              {test.resultValue}{" "}
                              <span className="text-[11px] font-normal text-[#64736F]">
                                {test.unit}
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-[#869490]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Mobile Quick Actions (2x2 Pale Teal Grid) */}
              <section className="amg-card p-4">
                <h2 className="text-[14px] font-semibold text-[#202928]">
                  Quick Actions
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => downloadPdf(activeReport, "original")}
                    className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-3 py-3 text-left text-[12px] font-medium text-[#202928] hover:bg-[#D9E7E3]"
                  >
                    <FileText
                      className="h-4 w-4 shrink-0 text-[#2A736A]"
                      strokeWidth={1.65}
                    />
                    <span>View Original</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadPdf(activeReport, "explained")}
                    className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-3 py-3 text-left text-[12px] font-medium text-[#202928] hover:bg-[#D9E7E3]"
                  >
                    <Download
                      className="h-4 w-4 shrink-0 text-[#2A736A]"
                      strokeWidth={1.65}
                    />
                    <span>Explained PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-3 py-3 text-left text-[12px] font-medium text-[#202928] hover:bg-[#D9E7E3]"
                  >
                    <Share2
                      className="h-4 w-4 shrink-0 text-[#2A736A]"
                      strokeWidth={1.65}
                    />
                    <span>Share Report</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setContactOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-3 py-3 text-left text-[12px] font-medium text-[#202928] hover:bg-[#D9E7E3]"
                  >
                    <Phone
                      className="h-4 w-4 shrink-0 text-[#2A736A]"
                      strokeWidth={1.65}
                    />
                    <span>Contact Lab</span>
                  </button>
                </div>

                {contactOpen && (
                  <div className="mt-3 rounded-[8px] border border-[#E6EAE8] bg-white p-3 text-[11.5px] text-[#4B5A57]">
                    <div className="font-semibold text-[#202928]">
                      {settings.labName} Support
                    </div>
                    <div className="mt-1">Phone: {settings.contactPhone}</div>
                    <div>Email: {settings.contactEmail}</div>
                  </div>
                )}
              </section>
            </div>
          ) : tab === "home" && !activeReport ? (
            <div className="amg-card p-6 text-center">
              <h2 className="text-[15px] font-semibold text-[#202928]">
                No Approved Reports Yet
              </h2>
              <p className="mt-1.5 text-[12.5px] text-[#64736F]">
                Your laboratory reports will appear here once verified and approved by an authorized AMG Labs reviewer.
              </p>
            </div>
          ) : tab === "reports" ? (
            <div className="space-y-3.5 pb-4">
              <h1 className="text-[17px] font-semibold text-[#202928]">
                Report History
              </h1>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#869490]" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search by panel or report ID..."
                  className="w-full rounded-[9px] border border-[#DCE3E0] bg-white py-2 pl-9 pr-3 text-[12.5px] focus:border-[#388E83] focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                {filteredHistory.map((r) => (
                  <div key={r.id} className="amg-card p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[13.5px] font-semibold text-[#202928]">
                          {r.reportTitle}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#64736F]">
                          {r.category} &middot; {r.reportDate} &middot; {r.reportCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReportId(r.id);
                          setTab("home");
                        }}
                        className="rounded-[7px] bg-[#123C40] px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        Open
                      </button>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2 border-t border-[#EAECEB] pt-2.5">
                      <button
                        type="button"
                        onClick={() => downloadPdf(r, "original")}
                        className="flex-1 rounded-[7px] bg-[#E5EEEB] py-1.5 text-[11.5px] font-medium text-[#123C40]"
                      >
                        Original PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadPdf(r, "explained")}
                        className="flex-1 rounded-[7px] border border-[#DCE3E0] bg-white py-1.5 text-[11.5px] font-medium text-[#202928]"
                      >
                        Explained PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === "trends" ? (
            <div className="space-y-3.5 pb-4">
              <h1 className="text-[17px] font-semibold text-[#202928]">
                Test Trends
              </h1>

              {compatibleTrends.length === 0 ? (
                <div className="amg-card p-5 text-center text-[12.5px] text-[#64736F]">
                  No multi-date compatible test series available yet for {patient?.fullName}.
                </div>
              ) : (
                <div className="space-y-3">
                  {compatibleTrends.map((series) => (
                    <TrendChart
                      key={`${series.testName}-${series.unit}`}
                      testName={series.testName}
                      unit={series.unit}
                      methodology={series.methodology}
                      refMin={series.refMin}
                      refMax={series.refMax}
                      points={series.points}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3.5 pb-4">
              <h1 className="text-[17px] font-semibold text-[#202928]">
                Patient Profile
              </h1>

              {patient && (
                <section className="amg-card p-4 text-[12.5px]">
                  <div className="flex items-center gap-3">
                    <AvatarPortrait
                      name={patient.fullName}
                      initials={patient.initials}
                      size={44}
                    />
                    <div>
                      <div className="text-[15px] font-semibold text-[#202928]">
                        {patient.fullName}
                      </div>
                      <div className="text-[11.5px] text-[#64736F]">
                        {patient.patientCode} &middot; {patient.age}y {patient.sex}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3.5 space-y-1.5 border-t border-[#EAECEB] pt-3 text-[12px] text-[#4B5A57]">
                    <div>Phone: {patient.phone}</div>
                    <div>Email: {patient.email}</div>
                    <div className="flex items-center gap-1.5 text-[#2A736A]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Identity verified via OTP &middot; Private access active
                    </div>
                  </div>
                </section>
              )}

              {isDemoMode && (
                <section className="amg-card p-4 text-[12px]">
                  <div className="font-semibold text-[#202928]">
                    Switch Patient
                  </div>
                  <select
                    value={activePatientId}
                    onChange={(e) => {
                      setActivePatientId(e.target.value);
                      setActiveReportId("");
                      setSelectedTest(null);
                    }}
                    className="mt-2.5 w-full rounded-[8px] border border-[#DCE3E0] bg-white px-2.5 py-2 text-[12.5px]"
                  >
                    {demoAuthorizedPatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.patientCode})
                      </option>
                    ))}
                  </select>
                </section>
              )}

              {!isDemoMode && (
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="block w-full rounded-[10px] border border-[#DCE3E0] bg-white py-2.5 text-center text-[12.5px] font-medium text-[#202928] hover:bg-[#E5EEEB]"
                >
                  Sign Out
                </button>
              )}

              {(isDemoMode || isStaffActor) && (
                <Link
                  href="/"
                  className="block w-full rounded-[10px] bg-[#123C40] py-2.5 text-center text-[12.5px] font-medium text-white"
                >
                  Switch to Laboratory Staff Dashboard
                </Link>
              )}
            </div>
          )}
        </main>

        {/* Fixed Minimal 4-Item Bottom Mobile Navigation */}
        <nav
          aria-label="Patient Portal Navigation"
          className="fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-[#E2E7E5] bg-[#F8F9F8]/95 backdrop-blur-sm safe-bottom"
        >
          <div className="grid grid-cols-4 py-1.5">
            {(
              [
                { key: "home", label: "Home", icon: Home },
                { key: "reports", label: "Reports", icon: FileText },
                { key: "trends", label: "Trends", icon: Activity },
                { key: "profile", label: "Profile", icon: User },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.key && !selectedTest;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setSelectedTest(null);
                    setTab(item.key);
                  }}
                  className={`flex flex-col items-center gap-0.5 py-1 text-[10.5px] transition-colors ${
                    active ? "font-semibold text-[#388E83]" : "text-[#64736F]"
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2 : 1.65} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Patient AI Report Assistant Drawer */}
        {activeReport && (
          <PatientAssistantDrawer
            open={assistantOpen}
            onClose={() => setAssistantOpen(false)}
            report={activeReport}
          />
        )}
      </div>
    </div>
  );
}
