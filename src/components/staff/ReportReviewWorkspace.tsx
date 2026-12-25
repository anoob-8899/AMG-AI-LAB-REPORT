"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { LabReport, REPORT_STATUS_ORDER } from "@/types/lab";
import { classificationLabel } from "@/lib/reference-range";

interface ReportReviewWorkspaceProps {
  reportId: string;
  onBack: () => void;
  onOpenSend: (reportId: string) => void;
}

export function ReportReviewWorkspace({
  reportId,
  onBack,
  onOpenSend,
}: ReportReviewWorkspaceProps) {
  const {
    reports,
    currentStaff,
    verifyTestResult,
    markAllVerified,
    applyGeneratedExplanation,
    updateTestExplanation,
    updateSummaryText,
    approveReport,
    requestCorrection,
    showToast,
  } = useAmgStore();

  const report: LabReport | undefined = reports.find((r) => r.id === reportId);
  const [generating, setGenerating] = useState(false);
  const [reviewerNotes, setReviewerNotes] = useState(report?.reviewerNotes || "");
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(report?.aiSummary || "");
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testDraft, setTestDraft] = useState({
    whatValueMeans: "",
    doctorDiscussion: "",
  });
  const [showAudit, setShowAudit] = useState(false);

  if (!report) {
    return (
      <div className="amg-card p-6 text-center text-[13px] text-[#64736F]">
        Report not found.
        <button
          type="button"
          onClick={onBack}
          className="ml-3 font-medium text-[#388E83] hover:underline"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const unverifiedCount = report.tests.filter((t) => !t.verifiedByStaff).length;
  const currentStageIndex = REPORT_STATUS_ORDER.indexOf(report.status);
  const isApprovedOrLater = [
    "Approved",
    "Ready to Send",
    "Sent",
    "Delivered",
    "Viewed",
  ].includes(report.status);

  const handleGenerateOrRegenerate = async () => {
    setGenerating(true);
    try {
      const res = await fetch("/api/reports/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report }),
      });
      if (!res.ok) throw new Error("Failed to generate AI explanation");
      const json = await res.json();
      applyGeneratedExplanation(report.id, json.data.summary, json.data.tests, json.mode);
      setSummaryDraft(json.data.summary);
    } catch {
      showToast("Unable to generate explanation right now.", "error");
    } finally {
      setGenerating(false);
    }
  };

  const downloadPdf = async (kind: "original" | "explained") => {
    try {
      const res = await fetch(`/api/reports/pdf?kind=${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report }),
      });
      if (!res.ok) throw new Error("PDF generation failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        kind === "original"
          ? report.originalFileName
          : `${report.reportCode}_AMG_Smart_Health_Report.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast("Could not download PDF.", "error");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 rounded-[8px] border border-[#DCE3E0] bg-[#F8F9F8] px-3 py-1.5 text-[12px] font-medium text-[#202928] hover:bg-[#E5EEEB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[16.5px] font-semibold text-[#202928]">
                {report.patientName} &middot; {report.reportTitle}
              </h1>
              <span className="rounded bg-[#E5EEEB] px-2 py-0.5 text-[11px] font-medium text-[#123C40]">
                {report.status}
              </span>
            </div>
            <p className="text-[11.5px] text-[#64736F]">
              {report.reportCode} &middot; {report.patientCode} &middot; {report.reportDate} &middot;
              Confidence {Math.round(report.overallExtractionConfidence * 100)}%
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadPdf("original")}
            className="flex items-center gap-1.5 rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#202928] hover:bg-[#E5EEEB]/60"
          >
            <Download className="h-3.5 w-3.5" />
            Original PDF
          </button>
          <button
            type="button"
            onClick={() => downloadPdf("explained")}
            className="flex items-center gap-1.5 rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#202928] hover:bg-[#E5EEEB]/60"
          >
            <Download className="h-3.5 w-3.5 text-[#388E83]" />
            Explained PDF
          </button>
          <button
            type="button"
            onClick={() => setShowAudit((v) => !v)}
            className="flex items-center gap-1.5 rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#4B5A57] hover:bg-[#E5EEEB]/60"
          >
            <History className="h-3.5 w-3.5" />
            Audit ({report.auditLog.length})
          </button>
        </div>
      </div>

      {/* Compact 11-Stage Status Pipeline */}
      <div className="amg-card overflow-x-auto px-4 py-3">
        <div className="flex min-w-[760px] items-center justify-between gap-1">
          {REPORT_STATUS_ORDER.map((stage, idx) => {
            const done = idx < currentStageIndex;
            const current = idx === currentStageIndex;
            return (
              <div key={stage} className="flex flex-1 items-center gap-1">
                <div
                  className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] whitespace-nowrap ${
                    current
                      ? "bg-[#123C40] font-medium text-white"
                      : done
                        ? "bg-[#E5EEEB] text-[#2A736A]"
                        : "text-[#869490]"
                  }`}
                >
                  {done && <Check className="h-3 w-3" />}
                  <span>{stage}</span>
                </div>
                {idx < REPORT_STATUS_ORDER.length - 1 && (
                  <div
                    className={`h-[1px] flex-1 ${
                      done ? "bg-[#388E83]" : "bg-[#DFE4E2]"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Optional Audit History Drawer */}
      {showAudit && (
        <section className="amg-card p-4">
          <h2 className="text-[13px] font-semibold text-[#202928]">
            Approval &amp; Change Audit Trail
          </h2>
          <div className="mt-2.5 space-y-2">
            {report.auditLog.length === 0 ? (
              <p className="text-[12px] text-[#64736F]">No audit entries recorded yet.</p>
            ) : (
              report.auditLog.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#EAECEB] bg-white px-3 py-2 text-[12px]"
                >
                  <div>
                    <span className="font-medium text-[#202928]">{entry.action}</span>
                    <span className="ml-2 text-[#64736F]">{entry.details}</span>
                  </div>
                  <div className="text-[11px] text-[#869490]">
                    {entry.actorName} &middot;{" "}
                    {new Date(entry.timestamp).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ================= SIDE-BY-SIDE REVIEW WORKSPACE ================= */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* LEFT PANE: Original Lab Document & Extracted Values */}
        <section className="amg-card flex flex-col p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAECEB] pb-3">
            <div>
              <h2 className="text-[14.5px] font-semibold text-[#202928]">
                Original Laboratory Report &amp; Extracted Data
              </h2>
              <p className="text-[11.5px] text-[#64736F]">
                File: {report.originalFileName} ({report.isScannedPdf ? "Scanned OCR" : "Digital PDF"})
              </p>
            </div>
            {unverifiedCount > 0 && (
              <button
                type="button"
                onClick={() => markAllVerified(report.id)}
                className="flex items-center gap-1.5 rounded-[8px] bg-[#E5EEEB] px-3 py-1.5 text-[12px] font-medium text-[#123C40] hover:bg-[#D9E7E3]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#388E83]" />
                Confirm All ({unverifiedCount})
              </button>
            )}
          </div>

          {unverifiedCount > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-[8px] border border-[#E6D4A3] bg-[#FBF7EC] px-3 py-2 text-[12px] text-[#7A5D1F]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {unverifiedCount} extracted field(s) flagged for manual staff verification against the original PDF before patient release.
              </span>
            </div>
          )}

          {/* Extracted Test Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#EAECEB] text-[10.5px] font-semibold uppercase tracking-wide text-[#869490]">
                  <th className="pb-2">Marker</th>
                  <th className="pb-2">Reported</th>
                  <th className="pb-2">Ref Range</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0EF]">
                {report.tests.map((test) => {
                  const lowConf = test.extractionConfidence < 0.85 || !test.verifiedByStaff;
                  return (
                    <tr
                      key={test.id}
                      className={lowConf ? "bg-[#FBF7EC]/70" : ""}
                    >
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-[#202928]">{test.testName}</div>
                        <div className="text-[10.5px] text-[#869490]">
                          Conf {Math.round(test.extractionConfidence * 100)}%
                          {test.methodology ? ` · ${test.methodology}` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 font-semibold text-[#202928]">
                        {test.resultValue} <span className="font-normal text-[#64736F]">{test.unit}</span>
                      </td>
                      <td className="py-2.5 pr-2 text-[#4B5A57]">
                        {test.referenceRange.rawText || "Not supplied"}
                      </td>
                      <td className="py-2.5 pr-2">
                        <span
                          className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                          style={{
                            backgroundColor:
                              test.classification === "within_range"
                                ? "#E5EEEB"
                                : test.classification === "critical_urgent"
                                  ? "#FDF4F2"
                                  : test.classification === "unclassified"
                                    ? "#EFF1F0"
                                    : "#FBF7EC",
                            color:
                              test.classification === "within_range"
                                ? "#2A736A"
                                : test.classification === "critical_urgent"
                                  ? "#BF6652"
                                  : test.classification === "unclassified"
                                    ? "#64736F"
                                    : "#9A7426",
                          }}
                        >
                          {classificationLabel(test.classification)}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {test.verifiedByStaff ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#388E83]">
                            <Check className="h-3.5 w-3.5" />
                            Verified
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              verifyTestResult(report.id, test.id, { verifiedByStaff: true })
                            }
                            className="rounded bg-[#123C40] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0E2F33]"
                          >
                            Confirm
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {report.laboratoryNotes && (
            <div className="mt-4 rounded-[8px] border border-[#EAECEB] bg-white p-3 text-[12px]">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#869490]">
                Laboratory Notes (Unmodified)
              </div>
              <p className="mt-1 text-[#4B5A57]">{report.laboratoryNotes}</p>
            </div>
          )}
        </section>

        {/* RIGHT PANE: AI Explanation, Editing, and Approval Controls */}
        <section className="amg-card flex flex-col p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAECEB] pb-3">
            <div>
              <h2 className="text-[14.5px] font-semibold text-[#202928]">
                AI-Assisted Patient Explanation
              </h2>
              <p className="text-[11.5px] text-[#64736F]">
                {report.aiMode === "live"
                  ? "Generated via configured AI API (JSON validated)"
                  : "Demonstration Mode — structured deterministic medical explanations"}
              </p>
            </div>
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateOrRegenerate}
              className="flex items-center gap-1.5 rounded-[8px] bg-[#E5EEEB] px-3 py-1.5 text-[12px] font-medium text-[#123C40] hover:bg-[#D9E7E3] disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : report.aiSummary ? (
                <RefreshCw className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {report.aiSummary ? "Regenerate" : "Generate Explanation"}
            </button>
          </div>

          {/* Overall Summary */}
          <div className="mt-4 rounded-[10px] bg-[#123C40] p-4 text-white">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#A8D5D0]">
                Patient Summary Preview
              </span>
              {!editingSummary ? (
                <button
                  type="button"
                  onClick={() => {
                    setSummaryDraft(report.aiSummary || "");
                    setEditingSummary(true);
                  }}
                  className="text-[11px] text-[#A8D5D0] hover:underline"
                >
                  Edit text
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    updateSummaryText(report.id, summaryDraft);
                    setEditingSummary(false);
                  }}
                  className="rounded bg-[#388E83] px-2 py-0.5 text-[11px] font-medium text-white"
                >
                  Save
                </button>
              )}
            </div>
            {editingSummary ? (
              <textarea
                rows={3}
                value={summaryDraft}
                onChange={(e) => setSummaryDraft(e.target.value)}
                className="mt-2 w-full rounded-[6px] border border-white/20 bg-white/10 p-2 text-[12.5px] text-white focus:outline-none"
              />
            ) : (
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#EBF4F3]">
                {report.aiSummary ||
                  "No explanation generated yet. Click 'Generate Explanation' after verifying extracted values."}
              </p>
            )}
          </div>

          {/* Individual Test Explanations */}
          <div className="mt-4 max-h-[310px] space-y-2.5 overflow-y-auto pr-1">
            {report.tests.map((test) => {
              const isEditing = editingTestId === test.id;
              return (
                <div
                  key={test.id}
                  className="rounded-[8px] border border-[#E6EAE8] bg-white p-3 text-[12px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[#202928]">
                      {test.testName}{" "}
                      <span className="font-normal text-[#64736F]">
                        ({test.resultValue} {test.unit})
                      </span>
                    </div>
                    {test.explanation && !isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTestId(test.id);
                          setTestDraft({
                            whatValueMeans: test.explanation?.whatValueMeans || "",
                            doctorDiscussion: test.explanation?.doctorDiscussion || "",
                          });
                        }}
                        className="text-[11px] font-medium text-[#388E83] hover:underline"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  {!test.explanation ? (
                    <p className="mt-1 text-[11.5px] text-[#869490]">
                      Generate explanation to preview patient-friendly copy for this marker.
                    </p>
                  ) : isEditing ? (
                    <div className="mt-2 space-y-2">
                      <div>
                        <label className="text-[10.5px] font-medium text-[#64736F]">
                          What your result means
                        </label>
                        <textarea
                          rows={2}
                          value={testDraft.whatValueMeans}
                          onChange={(e) =>
                            setTestDraft({ ...testDraft, whatValueMeans: e.target.value })
                          }
                          className="mt-0.5 w-full rounded border border-[#DCE3E0] p-1.5 text-[12px]"
                        />
                      </div>
                      <div>
                        <label className="text-[10.5px] font-medium text-[#64736F]">
                          Discuss with your doctor
                        </label>
                        <textarea
                          rows={2}
                          value={testDraft.doctorDiscussion}
                          onChange={(e) =>
                            setTestDraft({ ...testDraft, doctorDiscussion: e.target.value })
                          }
                          className="mt-0.5 w-full rounded border border-[#DCE3E0] p-1.5 text-[12px]"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTestId(null)}
                          className="rounded border border-[#DCE3E0] px-2.5 py-1 text-[11px]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            updateTestExplanation(report.id, test.id, testDraft);
                            setEditingTestId(null);
                          }}
                          className="rounded bg-[#123C40] px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          Save Copy
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-[#4B5A57]">
                      <p>
                        <span className="font-medium text-[#202928]">Measures: </span>
                        {test.explanation.whatItMeasures}
                      </p>
                      <p>
                        <span className="font-medium text-[#202928]">Meaning: </span>
                        {test.explanation.whatValueMeans}
                      </p>
                      <p>
                        <span className="font-medium text-[#202928]">Discuss: </span>
                        {test.explanation.doctorDiscussion}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Reviewer Notes & Approval Footer */}
          <div className="mt-4 border-t border-[#EAECEB] pt-3.5">
            <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
              Reviewer Sign-Off Notes (Active Role: {currentStaff.name} — {currentStaff.roleTitle})
            </label>
            <input
              type="text"
              value={reviewerNotes}
              onChange={(e) => setReviewerNotes(e.target.value)}
              placeholder="Optional clinical review note recorded in audit trail..."
              className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 text-[12.5px] focus:border-[#388E83] focus:outline-none"
            />

            {currentStaff.role === "laboratory_staff" && (
              <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-[#9A7426]">
                <ShieldAlert className="h-3.5 w-3.5" />
                Switch to Chief Pathologist or Admin in the top-right profile menu to approve reports.
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => requestCorrection(report.id, reviewerNotes)}
                className="flex items-center gap-1.5 rounded-[8px] border border-[#E6D4A3] bg-[#FBF7EC] px-3 py-2 text-[12px] font-medium text-[#7A5D1F] hover:bg-[#F5ECCF]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Request Correction
              </button>

              <div className="flex items-center gap-2">
                {isApprovedOrLater ? (
                  <button
                    type="button"
                    onClick={() => onOpenSend(report.id)}
                    className="flex items-center gap-1.5 rounded-[8px] bg-[#123C40] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#0E2F33]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send to Patient
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!report.aiSummary}
                    onClick={() => approveReport(report.id, reviewerNotes)}
                    className="flex items-center gap-1.5 rounded-[8px] bg-[#123C40] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#0E2F33] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve for Release
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
