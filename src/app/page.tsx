"use client";

import React, { useState } from "react";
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
  const { reports, setSelectedReportId, applyGeneratedExplanation, showToast } =
    useAmgStore();

  const [activeNav, setActiveNav] = useState<StaffNavKey>("overview");
  const [reviewReportId, setReviewReportId] = useState<string | null>(null);
  const [deliveryReportId, setDeliveryReportId] = useState<string | undefined>(
    undefined
  );
  const [uploadOpen, setUploadOpen] = useState(false);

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
      showToast("Failed to generate AI explanation.", "error");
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
