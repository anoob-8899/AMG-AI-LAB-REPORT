"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { AmgLogo } from "@/components/brand/AmgLogo";
import { StaffNavKey, StaffShell } from "@/components/staff/StaffShell";
import { OverviewView } from "@/components/staff/OverviewView";
import { PatientsView } from "@/components/staff/PatientsView";
import { QueueAndReportsView } from "@/components/staff/QueueAndReportsView";
import { ReportReviewWorkspace } from "@/components/staff/ReportReviewWorkspace";
import {
  ReportDeliveryView,
  SettingsView,
} from "@/components/staff/DeliveryAndSettingsView";
import { ReportUploadModal } from "@/components/staff/ReportUploadModal";
import { useAmgStore } from "@/context/AmgStoreContext";

export default function StaffDashboardPage() {
  const {
    isDemoMode,
    authAuthenticated,
    authLoading,
    authActor,
    signIn,
    signOut,
    settings,
    reports,
    setSelectedReportId,
    applyGeneratedExplanation,
    liveAction,
    showToast,
  } = useAmgStore();

  const [activeNav, setActiveNav] = useState<StaffNavKey>("overview");
  const [reviewReportId, setReviewReportId] = useState<string | null>(null);
  const [deliveryReportId, setDeliveryReportId] = useState<string | undefined>(
    undefined
  );
  const [uploadOpen, setUploadOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState("");

  const isStaffActor = Boolean(
    authActor?.roles.some((r) =>
      ["laboratory_admin", "laboratory_staff", "authorized_reviewer"].includes(r)
    )
  );

  const handleStaffSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginSubmitting(true);
    const result = await signIn(loginEmail.trim(), loginPassword);
    setLoginSubmitting(false);
    if (!result.ok) {
      setLoginError(result.error || "Invalid email or password.");
    }
  };

  if (!isDemoMode && authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F0F2F1] px-4">
        <div className="amg-card w-full max-w-[390px] p-6 text-center text-[13px] text-[#64736F]">
          Checking laboratory staff session...
        </div>
      </div>
    );
  }

  if (!isDemoMode && (!authAuthenticated || !isStaffActor)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F0F2F1] px-4 py-8">
        <div className="w-full max-w-[400px] space-y-5">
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
              Laboratory Staff Sign In
            </div>
            <p className="mt-1.5 text-[12px] text-[#64736F]">
              {authAuthenticated && !isStaffActor
                ? "This account does not have laboratory staff permissions. Sign in with an authorized staff account or open the Patient Portal."
                : "Sign in with your authorized AMG Labs staff credentials."}
            </p>

            {authAuthenticated && !isStaffActor ? (
              <div className="mt-4 space-y-2.5">
                <Link
                  href="/portal"
                  className="block w-full rounded-[8px] bg-[#123C40] py-2.5 text-center text-[13px] font-medium text-white hover:bg-[#0E2F33]"
                >
                  Open Patient Portal
                </Link>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="w-full rounded-[8px] border border-[#DCE3E0] bg-white py-2 text-[12.5px] font-medium text-[#202928] hover:bg-[#E5EEEB]"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <form onSubmit={handleStaffSignIn} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#4B5A57]">
                    Staff Email
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="staff@amglabs.com"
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
                  {loginSubmitting ? "Signing In..." : "Sign In"}
                </button>
              </form>
            )}
          </div>

          <div className="text-center">
            <Link
              href="/portal"
              className="text-[12px] font-medium text-[#388E83] hover:underline"
            >
              Patient? Open Patient Portal →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleNavigate = (nav: StaffNavKey) => {
    setReviewReportId(null);
    setActiveNav(nav);
  };

  const handleOpenReview = (reportId: string) => {
    setSelectedReportId(reportId);
    setReviewReportId(reportId);
  };

  const handleOpenSend = (reportId: string) => {
    setSelectedReportId(reportId);
    setDeliveryReportId(reportId);
    setReviewReportId(null);
    setActiveNav("delivery");
  };

  const handleQuickExplain = async (reportId: string) => {
    const report = reports.find((r) => r.id === reportId);
    if (!report) return;
    try {
      if (report.isDemoData === false) {
        if (await liveAction(reportId,"explain",{})) setReviewReportId(reportId);
        return;
      }
      const res = await fetch("/api/reports/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report }),
      });
      if (!res.ok) throw new Error("Explanation request failed");
      const json = await res.json();
      applyGeneratedExplanation(report.id, json.data.summary, json.data.tests, json.mode);
      setReviewReportId(report.id);
    } catch {
      showToast("Could not create summary.", "info");
    }
  };

  return (
    <StaffShell
      activeNav={activeNav}
      onNavigate={handleNavigate}
      onOpenReport={handleOpenReview}
    >
      {reviewReportId ? (
        <ReportReviewWorkspace
          reportId={reviewReportId}
          onBack={() => setReviewReportId(null)}
          onOpenSend={handleOpenSend}
        />
      ) : activeNav === "overview" ? (
        <OverviewView
          onNavigate={handleNavigate}
          onOpenUpload={() => setUploadOpen(true)}
          onOpenReview={handleOpenReview}
          onQuickExplain={handleQuickExplain}
          onOpenSend={handleOpenSend}
        />
      ) : activeNav === "patients" ? (
        <PatientsView onOpenReport={handleOpenReview} />
      ) : activeNav === "queue" ? (
        <QueueAndReportsView
          mode="queue"
          onOpenUpload={() => setUploadOpen(true)}
          onOpenReview={handleOpenReview}
          onOpenSend={handleOpenSend}
        />
      ) : activeNav === "reports" ? (
        <QueueAndReportsView
          mode="reports"
          onOpenUpload={() => setUploadOpen(true)}
          onOpenReview={handleOpenReview}
          onOpenSend={handleOpenSend}
        />
      ) : activeNav === "delivery" ? (
        <ReportDeliveryView initialReportId={deliveryReportId} />
      ) : (
        <SettingsView />
      )}

      <ReportUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(newId) => {
          setUploadOpen(false);
          handleOpenReview(newId);
        }}
      />
    </StaffShell>
  );
}
