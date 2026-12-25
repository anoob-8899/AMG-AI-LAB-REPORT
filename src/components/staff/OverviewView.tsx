"use client";

import React from "react";
import {
  ClipboardCheck,
  FileCheck2,
  Send,
  Sparkles,
  Upload,
  FileSearch,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { AvatarPortrait } from "@/components/shared/AvatarPortrait";
import { MiniLabPdfPreview } from "@/components/shared/MiniLabPdfPreview";
import { getReportProgressPercent } from "@/lib/reference-range";
import { StaffNavKey } from "@/components/staff/StaffShell";

interface OverviewViewProps {
  onNavigate: (nav: StaffNavKey) => void;
  onOpenUpload: () => void;
  onOpenReview: (reportId: string) => void;
  onQuickExplain: (reportId: string) => void;
  onOpenSend: (reportId: string) => void;
}

export function OverviewView({
  onNavigate,
  onOpenUpload,
  onOpenReview,
  onQuickExplain,
  onOpenSend,
}: OverviewViewProps) {
  const {
    patients,
    reports,
    deliveries,
    selectedReportId,
    setSelectedReportId,
  } = useAmgStore();

  const selectedReport =
    reports.find((r) => r.id === selectedReportId) || reports[0];
  const selectedPatient = patients.find((p) => p.id === selectedReport?.patientId);

  const withinCount = selectedReport
    ? selectedReport.tests.filter((t) => t.classification === "within_range").length
    : 0;
  const totalTests = selectedReport ? selectedReport.tests.length : 0;
  const progressPct = selectedReport
    ? getReportProgressPercent(selectedReport.status)
    : 0;

  // Today's report queue (top 4 active reports)
  const queueReports = reports.slice(0, 4);

  // Middle row counts
  const readyCount = reports.filter((r) =>
    ["Approved", "Ready to Send", "Sent", "Delivered", "Viewed"].includes(r.status)
  ).length;
  const reviewCount = reports.filter((r) => r.status === "Awaiting Review").length;
  const pendingCount = reports.filter((r) =>
    ["Uploaded", "Extracting", "Verification Required", "Verified", "Generating Explanation"].includes(
      r.status
    )
  ).length;
  const deliveredCount = reports.filter((r) =>
    ["Sent", "Delivered", "Viewed"].includes(r.status)
  ).length;

  // Alert targets
  const abnormalAlertReport =
    reports.find((r) =>
      r.tests.some(
        (t) =>
          t.classification === "critical_urgent" ||
          t.classification === "above_range" ||
          t.classification === "below_range"
      )
    ) || reports[0];
  const verificationAlertReport =
    reports.find((r) => r.status === "Verification Required") || reports[1] || reports[0];
  const approvalAlertReport =
    reports.find((r) => r.status === "Awaiting Review" && r.id !== abnormalAlertReport?.id) ||
    reports.find((r) => r.status === "Awaiting Review") ||
    reports[2] ||
    reports[0];

  // Bottom dark teal panel metrics
  const totalCount = Math.max(1, reports.length);
  const uploadedPct = 100;
  const explainedPct = Math.round(
    (reports.filter((r) => Boolean(r.aiSummary)).length / totalCount) * 100
  );
  const approvedPct = Math.round((readyCount / totalCount) * 100);

  const pendingDeliveryReports = reports
    .filter((r) => ["Ready to Send", "Approved", "Sent", "Viewed"].includes(r.status))
    .slice(0, 3);

  const verifyTaskCount = reports.filter(
    (r) => r.status === "Verification Required" || r.tests.some((t) => !t.verifiedByStaff)
  ).length;
  const reviewTaskCount = reports.filter((r) => r.status === "Awaiting Review").length;
  const deliveryTaskCount = reports.filter(
    (r) => r.status === "Approved" || r.status === "Ready to Send"
  ).length;

  const statusDotColor =
    selectedReport?.status === "Verification Required"
      ? "#D5AE63"
      : selectedReport?.status === "Awaiting Review"
        ? "#388E83"
        : "#388E83";

  const formatShortDate = (iso: string) => {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  return (
    <div className="space-y-[16px]">
      {/* ================= TOP ROW ================= */}
      <div className="grid grid-cols-1 gap-[16px] xl:grid-cols-[1fr_292px]">
        {/* Selected Patient Overview Card */}
        {selectedReport && (
          <section className="amg-card p-[20px]">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              {/* Patient Portrait */}
              <AvatarPortrait
                name={selectedReport.patientName}
                initials={selectedPatient?.initials || "PT"}
                variant="card"
              />

              {/* Patient & Report Core Info */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#202928]">
                    {selectedReport.patientName}
                  </h1>
                  <span className="rounded bg-[#E5EEEB] px-1.5 py-0.5 text-[10px] font-medium text-[#2A736A]">
                    DEMO
                  </span>
                </div>

                <p className="mt-1 text-[12.5px] text-[#64736F]">
                  {selectedReport.patientAge} years &middot; {selectedReport.patientCode} &middot;{" "}
                  {selectedReport.category}
                </p>

                <div className="mt-2 flex items-center gap-1.5 text-[12.5px] font-medium text-[#202928]">
                  <span
                    className="h-[7px] w-[7px] rounded-full"
                    style={{ backgroundColor: statusDotColor }}
                  />
                  <span>{selectedReport.status}</span>
                </div>

                {/* Metrics Row: Within Reference + Report Progress (NO Health Score) */}
                <div className="mt-4 flex flex-wrap items-end gap-8">
                  <div>
                    <div className="text-[11px] font-normal text-[#64736F]">
                      Within Reference
                    </div>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-[26px] font-semibold leading-none tracking-[-0.02em] text-[#388E83]">
                        {withinCount}
                      </span>
                      <span className="text-[13px] text-[#64736F]">/ {totalTests}</span>
                    </div>
                  </div>

                  <div className="min-w-[126px]">
                    <div className="text-[11px] font-normal text-[#64736F]">
                      Report Progress
                    </div>
                    <div className="mt-1 text-[21px] font-semibold leading-none text-[#388E83]">
                      {progressPct}%
                    </div>
                    <div className="mt-2 h-[5px] w-[116px] overflow-hidden rounded-full bg-[#DFE4E2]">
                      <div
                        className="h-full rounded-full bg-[#388E83] transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Miniature Original Laboratory PDF Report Preview (replaces X-ray) */}
              <div className="self-start">
                <MiniLabPdfPreview
                  report={selectedReport}
                  onClick={() => onOpenReview(selectedReport.id)}
                />
              </div>
            </div>

            {/* Hairline Separator */}
            <div className="my-4 border-t border-[#EAECEB]" />

            {/* Footer Metadata Row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[175px_1fr]">
              <div>
                <div className="text-[11px] text-[#64736F]">Report Date</div>
                <div className="mt-1 text-[13px] font-medium text-[#202928]">
                  {formatShortDate(selectedReport.reportDate)} &middot;{" "}
                  {selectedReport.queueTime} AM
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#64736F]">Latest Update</div>
                <div className="mt-1 text-[12.5px] font-medium text-[#202928]">
                  {selectedReport.latestUpdateTitle}
                </div>
                <div className="mt-0.5 text-[12px] text-[#64736F]">
                  {selectedReport.latestUpdateDetail}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Today's Report Queue Card */}
        <section className="amg-card flex flex-col justify-between p-[20px]">
          <div>
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202928]">
              Today&apos;s Report Queue
            </h2>

            <div className="mt-3 divide-y divide-[#EEF0EF]">
              {queueReports.map((item) => {
                const isSelected = item.id === selectedReport?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedReportId(item.id)}
                    className={`flex w-full items-center gap-2.5 py-2.5 text-left transition-colors ${
                      isSelected
                        ? "rounded-[6px] bg-[#E5EEEB]/65 px-2 -mx-2"
                        : "hover:bg-[#EEF2F0]/60"
                    }`}
                  >
                    <span className="w-[38px] shrink-0 text-[12px] font-medium tabular-nums text-[#202928]">
                      {item.queueTime}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-[#202928]">
                        {item.patientName}
                      </div>
                      <div className="truncate text-[10.5px] text-[#64736F]">
                        {item.category} &middot; {item.status}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate("queue")}
              className="text-[12.5px] font-medium text-[#388E83] hover:text-[#2A736A] hover:underline"
            >
              View report queue
            </button>
          </div>
        </section>
      </div>

      {/* ================= MIDDLE ROW (4 CARDS) ================= */}
      <div className="grid grid-cols-1 gap-[16px] md:grid-cols-2 xl:grid-cols-[0.98fr_0.92fr_1.06fr_1.68fr]">
        {/* Card 1: Review Alerts */}
        <section className="amg-card p-[18px]">
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202928]">
            Review Alerts
          </h2>

          <div className="mt-3.5 space-y-3">
            <button
              type="button"
              onClick={() => abnormalAlertReport && onOpenReview(abnormalAlertReport.id)}
              className="flex w-full items-start gap-2.5 rounded-[6px] text-left transition-colors hover:bg-[#EEF2F0]/70"
            >
              <span className="mt-0.5 h-[26px] w-[3.5px] shrink-0 rounded-full bg-[#BF6652]" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium leading-tight text-[#202928]">
                  Abnormal result review
                </div>
                <div className="mt-0.5 truncate text-[11px] text-[#64736F]">
                  {abnormalAlertReport?.patientName}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                verificationAlertReport && onOpenReview(verificationAlertReport.id)
              }
              className="flex w-full items-start gap-2.5 rounded-[6px] text-left transition-colors hover:bg-[#EEF2F0]/70"
            >
              <span className="mt-0.5 h-[26px] w-[3.5px] shrink-0 rounded-full bg-[#D5AE63]" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium leading-tight text-[#202928]">
                  Extraction verification
                </div>
                <div className="mt-0.5 truncate text-[11px] text-[#64736F]">
                  {verificationAlertReport?.patientName}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => approvalAlertReport && onOpenReview(approvalAlertReport.id)}
              className="flex w-full items-start gap-2.5 rounded-[6px] text-left transition-colors hover:bg-[#EEF2F0]/70"
            >
              <span className="mt-0.5 h-[26px] w-[3.5px] shrink-0 rounded-full bg-[#DFBE6F]" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium leading-tight text-[#202928]">
                  Pending approval
                </div>
                <div className="mt-0.5 truncate text-[11px] text-[#64736F]">
                  {approvalAlertReport?.patientName}
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* Card 2: Lab Results */}
        <section className="amg-card p-[18px]">
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202928]">
            Lab Results
          </h2>

          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[22px] font-semibold leading-none text-[#202928]">
              {reports.length}
            </span>
            <span className="text-[12.5px] text-[#64736F]">new reports</span>
          </div>

          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <div className="flex items-center gap-2.5">
                <span className="w-[18px] font-semibold tabular-nums text-[#202928]">
                  {readyCount}
                </span>
                <span className="text-[#4B5A57]">Ready</span>
              </div>
              <div className="h-[3.5px] w-[56px] overflow-hidden rounded-full bg-[#E5EAE8]">
                <div
                  className="h-full rounded-full bg-[#388E83]"
                  style={{ width: `${Math.min(100, (readyCount / totalCount) * 100)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <div className="flex items-center gap-2.5">
                <span className="w-[18px] font-semibold tabular-nums text-[#202928]">
                  {reviewCount}
                </span>
                <span className="text-[#4B5A57]">Review</span>
              </div>
              <div className="h-[3.5px] w-[56px] overflow-hidden rounded-full bg-[#E5EAE8]">
                <div
                  className="h-full rounded-full bg-[#D5AE63]"
                  style={{ width: `${Math.min(100, Math.max(25, (reviewCount / totalCount) * 100))}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <div className="flex items-center gap-2.5">
                <span className="w-[18px] font-semibold tabular-nums text-[#202928]">
                  {pendingCount}
                </span>
                <span className="text-[#4B5A57]">Pending</span>
              </div>
              <div className="h-[3.5px] w-[56px] overflow-hidden rounded-full bg-[#E5EAE8]">
                <div
                  className="h-full rounded-full bg-[#BF6652]"
                  style={{ width: `${Math.min(100, Math.max(18, (pendingCount / totalCount) * 100))}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Card 3: Essential Metrics */}
        <section className="amg-card p-[18px]">
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202928]">
            Essential Metrics
          </h2>

          <div className="mt-3.5 space-y-2.5 text-[12.5px]">
            <div className="flex items-center justify-between">
              <span className="text-[#4B5A57]">Total Patients</span>
              <span className="text-[14px] font-semibold tabular-nums text-[#202928]">
                {patients.length}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#4B5A57]">New Reports</span>
              <span className="text-[14px] font-semibold tabular-nums text-[#202928]">
                {reports.length}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#4B5A57]">Pending Reviews</span>
              <span className="text-[14px] font-semibold tabular-nums text-[#202928]">
                {reviewCount + pendingCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#4B5A57]">Reports Delivered</span>
              <span className="text-[14px] font-semibold tabular-nums text-[#202928]">
                {Math.max(deliveredCount, deliveries.length)}
              </span>
            </div>
          </div>
        </section>

        {/* Card 4: Quick Actions (2x2 pale teal grid) */}
        <section className="amg-card p-[18px]">
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202928]">
            Quick Actions
          </h2>

          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenUpload}
              className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-2.5 py-3 text-left text-[11.5px] font-medium whitespace-nowrap text-[#202928] transition-colors hover:bg-[#D9E7E3]"
            >
              <Upload className="h-[15px] w-[15px] shrink-0 text-[#2A736A]" strokeWidth={1.65} />
              <span>Upload Report</span>
            </button>

            <button
              type="button"
              onClick={() => selectedReport && onQuickExplain(selectedReport.id)}
              className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-2.5 py-3 text-left text-[11.5px] font-medium whitespace-nowrap text-[#202928] transition-colors hover:bg-[#D9E7E3]"
            >
              <Sparkles className="h-[15px] w-[15px] shrink-0 text-[#2A736A]" strokeWidth={1.65} />
              <span>Explain Report</span>
            </button>

            <button
              type="button"
              onClick={() => selectedReport && onOpenReview(selectedReport.id)}
              className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-2.5 py-3 text-left text-[11.5px] font-medium whitespace-nowrap text-[#202928] transition-colors hover:bg-[#D9E7E3]"
            >
              <ClipboardCheck
                className="h-[15px] w-[15px] shrink-0 text-[#2A736A]"
                strokeWidth={1.65}
              />
              <span>Review Report</span>
            </button>

            <button
              type="button"
              onClick={() => selectedReport && onOpenSend(selectedReport.id)}
              className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-2.5 py-3 text-left text-[11.5px] font-medium whitespace-nowrap text-[#202928] transition-colors hover:bg-[#D9E7E3]"
            >
              <Send className="h-[15px] w-[15px] shrink-0 text-[#2A736A]" strokeWidth={1.65} />
              <span>Send Report</span>
            </button>
          </div>
        </section>
      </div>

      {/* ================= BOTTOM ROW: DARK TEAL PANEL ================= */}
      <section className="rounded-[12px] bg-[#123C40] px-6 py-[18px] text-white shadow-card">
        <div className="grid grid-cols-1 divide-y divide-white/15 md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* Column 1: Report Processing */}
          <div className="pb-4 md:pb-0 md:pr-6">
            <h3 className="text-[13.5px] font-medium tracking-[-0.01em] text-white">
              Report Processing
            </h3>

            <div className="mt-3.5 space-y-2.5 text-[12px]">
              <div className="flex items-center gap-3">
                <span className="w-[82px] shrink-0 text-[#DCEAE8]">Uploaded</span>
                <div className="h-[3.5px] flex-1 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-[#9ED2CC]"
                    style={{ width: `${uploadedPct}%` }}
                  />
                </div>
                <span className="w-[34px] text-right tabular-nums text-[#DCEAE8]">
                  {uploadedPct}%
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="w-[82px] shrink-0 text-[#DCEAE8]">AI Explained</span>
                <div className="h-[3.5px] flex-1 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-[#9ED2CC]"
                    style={{ width: `${explainedPct}%` }}
                  />
                </div>
                <span className="w-[34px] text-right tabular-nums text-[#DCEAE8]">
                  {explainedPct}%
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="w-[82px] shrink-0 text-[#DCEAE8]">Approved</span>
                <div className="h-[3.5px] flex-1 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-[#9ED2CC]"
                    style={{ width: `${approvedPct}%` }}
                  />
                </div>
                <span className="w-[34px] text-right tabular-nums text-[#DCEAE8]">
                  {approvedPct}%
                </span>
              </div>
            </div>
          </div>

          {/* Column 2: Pending Deliveries */}
          <div className="py-4 md:px-6 md:py-0">
            <h3 className="text-[13.5px] font-medium tracking-[-0.01em] text-white">
              Pending Deliveries
            </h3>

            <div className="mt-3.5 space-y-2.5 text-[12px]">
              {pendingDeliveryReports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate("delivery")}
                  className="flex w-full items-center justify-between gap-2 text-left transition-opacity hover:opacity-85"
                >
                  <span className="truncate text-[#E6F1F0]">{r.patientName}</span>
                  <span className="shrink-0 text-[11.5px] text-[#9CB8B6]">
                    {r.reportCode.replace("AMG-", "")} &middot; {r.status}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Column 3: Laboratory Tasks */}
          <div className="pt-4 md:pl-6 md:pt-0">
            <h3 className="text-[13.5px] font-medium tracking-[-0.01em] text-white">
              Laboratory Tasks
            </h3>

            <div className="mt-3.5 space-y-2.5 text-[12px]">
              <button
                type="button"
                onClick={() => onNavigate("queue")}
                className="flex w-full items-center justify-between gap-2 text-left transition-opacity hover:opacity-85"
              >
                <span className="flex items-center gap-2 text-[#E6F1F0]">
                  <FileSearch className="h-3.5 w-3.5 text-[#9ED2CC]" strokeWidth={1.65} />
                  Result Verification
                </span>
                <span className="text-[11.5px] text-[#9CB8B6]">
                  {verifyTaskCount} pending
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("reports")}
                className="flex w-full items-center justify-between gap-2 text-left transition-opacity hover:opacity-85"
              >
                <span className="flex items-center gap-2 text-[#E6F1F0]">
                  <FileCheck2 className="h-3.5 w-3.5 text-[#9ED2CC]" strokeWidth={1.65} />
                  Explanation Review
                </span>
                <span className="text-[11.5px] text-[#9CB8B6]">
                  {reviewTaskCount} pending
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("delivery")}
                className="flex w-full items-center justify-between gap-2 text-left transition-opacity hover:opacity-85"
              >
                <span className="flex items-center gap-2 text-[#E6F1F0]">
                  <Send className="h-3.5 w-3.5 text-[#9ED2CC]" strokeWidth={1.65} />
                  Report Delivery
                </span>
                <span className="text-[11.5px] text-[#9CB8B6]">
                  {deliveryTaskCount} pending
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
