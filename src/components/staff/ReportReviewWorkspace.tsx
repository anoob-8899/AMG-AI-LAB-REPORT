"use client";
import { reportPdf } from "@/lib/report-download";

import React, { useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  FileText,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { LabReport } from "@/types/lab";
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
    confirmPatientIdentity,
    markAllVerified,
    applyGeneratedExplanation,
    updateTestExplanation,
    updateSummaryText,
    liveAction,
    approveReport,
    requestCorrection,
    showToast,
  } = useAmgStore();

  const report: LabReport | undefined = reports.find((r) => r.id === reportId);
  const [reviewedRevision, setReviewedRevision] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [reviewerNotes, setReviewerNotes] = useState(report?.reviewerNotes || "");
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(report?.aiSummary || "");
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testDraft, setTestDraft] = useState({
    whatValueMeans: "",
    doctorDiscussion: "",
  });
  const [editingExtractedId, setEditingExtractedId] = useState<string | null>(null);
  const [extractedDraft, setExtractedDraft] = useState({
    testName: "",
    resultValue: "",
    unit: "",
    refText: "",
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
  const isIdentityConfirmed = report.patientIdentityVerified !== false;
  const isVerificationComplete = report.tests.length > 0 && report.tests.every(t => !t.unreadableFlag && t.resultValue.trim()) && unverifiedCount === 0 && isIdentityConfirmed;
  const isApprovedOrLater = [
    "Approved",
    "Ready to Send",
    "Sent",
    "Delivered",
    "Viewed",
  ].includes(report.status);
  const isSent = ["Sent", "Delivered", "Viewed"].includes(report.status);

  const workflowSteps = [
    { label: "1. Verify", done: isVerificationComplete },
    { label: "2. Summary", done: Boolean(report.aiSummary) },
    { label: "3. Approve", done: isApprovedOrLater },
    { label: "4. Send", done: isSent },
  ];

  const handleGenerateOrRegenerate = async () => {
    if (!isVerificationComplete) {
      showToast(
        "Complete test verification and patient identity confirmation before generating summary.",
        "warning"
      );
      return;
    }
    setGenerating(true);
    try {
      if (report.isDemoData === false) {
        await liveAction(report.id, "explain", {});
        return;
      }
      const res = await fetch("/api/reports/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report: {...report,isDemoData:true} }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || "Failed to generate AI explanation");
      }
      const json = await res.json();
      applyGeneratedExplanation(report.id, json.data.summary, json.data.tests, json.mode);
      setSummaryDraft(json.data.summary);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Unable to generate explanation right now.",
        "error"
      );
    } finally {
      setGenerating(false);
    }
  };

  const downloadPdf = async (kind: "original" | "explained") => {
    try {
      const blob = await reportPdf(report, kind);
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
              {report.reportCode} &middot; {report.patientCode} &middot; {report.reportDate}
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

      {/* Simple 4-Step Workflow Bar */}
      <div className="amg-card px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          {workflowSteps.map((step, idx) => (
            <div key={step.label} className="flex flex-1 items-center gap-2">
              <div
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap ${
                  step.done
                    ? "bg-[#E5EEEB] text-[#123C40]"
                    : "bg-[#F0F2F1] text-[#64736F]"
                }`}
              >
                {step.done && <Check className="h-3 w-3 text-[#388E83]" />}
                <span>{step.label}</span>
              </div>
              {idx < workflowSteps.length - 1 && (
                <div
                  className={`h-[1px] flex-1 ${
                    step.done ? "bg-[#388E83]" : "bg-[#DFE4E2]"
                  }`}
                />
              )}
            </div>
          ))}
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
                Lab Results
              </h2>
              <p className="text-[11.5px] text-[#64736F]">
                {report.originalFileName}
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

          {/* Patient Identity Verification Strip (shown for extracted reports) */}
          {(report.patientIdentityVerified === false || report.extractedPatientMetadata) && (
            <div className="mt-3 rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2.5 text-[11.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[#202928]">Patient Identity Check: </span>
                  <span className="text-[#4B5A57]">
                    Record: {report.patientName} ({report.patientCode})
                    {report.extractedPatientMetadata?.patientName
                      ? ` · PDF: ${report.extractedPatientMetadata.patientName}${
                          report.extractedPatientMetadata.patientId
                            ? ` (${report.extractedPatientMetadata.patientId})`
                            : ""
                        }`
                      : ""}
                  </span>
                </div>
                {isIdentityConfirmed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#388E83]">
                    <Check className="h-3.5 w-3.5" />
                    Identity Confirmed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => confirmPatientIdentity(report.id, true)}
                    className="rounded bg-[#123C40] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0E2F33]"
                  >
                    Confirm Identity
                  </button>
                )}
              </div>
              {report.patientIdentityCheck && !report.patientIdentityCheck.matched && (
                <div className="mt-1.5 text-[11px] font-medium text-[#123C40]">
                  {report.patientIdentityCheck.mismatches.join(" ")}
                </div>
              )}
            </div>
          )}

          {/* Extracted Test Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#EAECEB] text-[10.5px] font-semibold uppercase tracking-wide text-[#869490]">
                  <th className="pb-2">Test</th>
                  <th className="pb-2">Result</th>
                  <th className="pb-2">Range</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0EF]">
                {report.tests.map((test) => {
                  const isNormal = test.classification === "within_range";
                  const isEditingRow = editingExtractedId === test.id;
                  const lowConf = test.extractionConfidence < 0.85 || Boolean(test.unreadableFlag);
                  return (
                    <tr key={test.id}>
                      <td className="py-2.5 pr-2">
                        {isEditingRow ? (
                          <input
                            type="text"
                            value={extractedDraft.testName}
                            onChange={(e) =>
                              setExtractedDraft({ ...extractedDraft, testName: e.target.value })
                            }
                            className="w-full rounded border border-[#DCE3E0] px-1.5 py-1 text-[11.5px]"
                          />
                        ) : (
                          <div>
                            <div className="font-medium text-[#202928]">{test.testName}</div>
                            {(test.sourcePage || lowConf) && (
                              <div className="mt-0.5 text-[10px] text-[#869490]">
                                {test.sourcePage ? `p.${test.sourcePage}` : ""}
                                {test.sourceRow ? ` · row ${test.sourceRow}` : ""}
                                {lowConf
                                  ? `${test.sourcePage ? " · " : ""}Low conf (${Math.round(
                                      test.extractionConfidence * 100
                                    )}%)`
                                  : ""}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 font-semibold text-[#202928]">
                        {isEditingRow ? (
                          <div className="flex gap-1">
                            <input
                              type="text"
                              value={extractedDraft.resultValue}
                              onChange={(e) =>
                                setExtractedDraft({
                                  ...extractedDraft,
                                  resultValue: e.target.value,
                                })
                              }
                              className="w-16 rounded border border-[#DCE3E0] px-1.5 py-1 text-[11.5px] font-normal"
                              placeholder="Value"
                            />
                            <input
                              type="text"
                              value={extractedDraft.unit}
                              onChange={(e) =>
                                setExtractedDraft({ ...extractedDraft, unit: e.target.value })
                              }
                              className="w-16 rounded border border-[#DCE3E0] px-1.5 py-1 text-[11.5px] font-normal"
                              placeholder="Unit"
                            />
                          </div>
                        ) : (
                          <>
                            {test.resultValue || "Unreadable — verify original"}{" "}
                            <span className="font-normal text-[#64736F]">
                              {test.unit || (test.numericValue !== undefined ? "—" : "")}
                            </span>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 text-[#4B5A57]">
                        {isEditingRow ? (
                          <input
                            type="text"
                            value={extractedDraft.refText}
                            onChange={(e) =>
                              setExtractedDraft({ ...extractedDraft, refText: e.target.value })
                            }
                            className="w-24 rounded border border-[#DCE3E0] px-1.5 py-1 text-[11.5px]"
                            placeholder="Ref range"
                          />
                        ) : (
                          test.referenceRange.rawText || "—"
                        )}
                      </td>
                      <td className="py-2.5 pr-2">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-medium ${
                            isNormal
                              ? "bg-[#E5EEEB] text-[#2A736A]"
                              : "bg-[#EAEFED] text-[#123C40]"
                          }`}
                        >
                          {classificationLabel(test.classification)}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {isEditingRow ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingExtractedId(null)}
                              className="rounded border border-[#DCE3E0] px-2 py-1 text-[10.5px] text-[#4B5A57]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                verifyTestResult(report.id, test.id, {
                                  testName: extractedDraft.testName,
                                  resultValue: extractedDraft.resultValue,
                                  unit: extractedDraft.unit,
                                  refText: extractedDraft.refText,
                                  verifiedByStaff: true,
                                });
                                setEditingExtractedId(null);
                              }}
                              className="rounded bg-[#123C40] px-2 py-1 text-[10.5px] font-medium text-white"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExtractedId(test.id);
                                setExtractedDraft({
                                  testName: test.testName,
                                  resultValue: test.resultValue,
                                  unit: test.unit,
                                  refText: test.referenceRange.rawText,
                                });
                              }}
                              className="text-[11px] font-medium text-[#64736F] hover:text-[#123C40] hover:underline"
                            >
                              Edit
                            </button>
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
                          </div>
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

        {/* RIGHT PANE: Patient Summary & Approval Controls */}
        <section className="amg-card flex flex-col p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAECEB] pb-3">
            <div>
              <h2 className="text-[14.5px] font-semibold text-[#202928]">
                Patient Summary
              </h2>
              <p className="text-[11.5px] text-[#64736F]">
                Plain-language notes for the patient
              </p>
            </div>
            <button
              type="button"
              disabled={generating || !isVerificationComplete}
              title={
                !isVerificationComplete
                  ? "Verify all extracted markers and patient identity first"
                  : undefined
              }
              onClick={handleGenerateOrRegenerate}
              className="flex items-center gap-1.5 rounded-[8px] bg-[#E5EEEB] px-3 py-1.5 text-[12px] font-medium text-[#123C40] hover:bg-[#D9E7E3] disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : report.aiSummary ? (
                <RefreshCw className="h-3.5 w-3.5" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              {report.aiSummary ? "Refresh" : "Create Summary"}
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
                {report.aiSummary || "Click 'Create Summary' to draft patient notes."}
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
              Reviewer Note ({currentStaff.name})
            </label>
            <input
              type="text"
              value={reviewerNotes}
              onChange={(e) => setReviewerNotes(e.target.value)}
              placeholder="Optional note..."
              className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 text-[12.5px] focus:border-[#388E83] focus:outline-none"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => requestCorrection(report.id, reviewerNotes)}
                className="flex items-center gap-1.5 rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 text-[12px] font-medium text-[#4B5A57] hover:bg-[#F0F2F1]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Return for Edit
              </button>

              <div className="flex items-center gap-2">
                {!isApprovedOrLater && report.reviewRevision && (
                  <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-[#4B5A57]">
                    <input
                      type="checkbox"
                      checked={reviewedRevision === report.reviewRevision}
                      onChange={(e) =>
                        setReviewedRevision(e.target.checked ? report.reviewRevision! : null)
                      }
                      className="rounded border-[#C8D3D0] text-[#388E83] focus:ring-[#388E83]"
                    />
                    <span>Explanations reviewed</span>
                  </label>
                )}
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
                    disabled={!report.aiSummary || !isVerificationComplete || (report.isDemoData === false && reviewedRevision !== report.reviewRevision)}
                    onClick={() => approveReport(report.id, reviewerNotes)}
                    className="flex items-center gap-1.5 rounded-[8px] bg-[#123C40] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#0E2F33] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve Report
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
