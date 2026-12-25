"use client";

import React from "react";
import { LabReport } from "@/types/lab";
import { FileText } from "lucide-react";

interface MiniLabPdfPreviewProps {
  report: LabReport;
  onClick?: () => void;
}

/**
 * Realistic miniature laboratory PDF report preview replacing the chest X-ray
 * in the Medivista reference card — exact same proportions and visual anchor weight.
 */
export function MiniLabPdfPreview({ report, onClick }: MiniLabPdfPreviewProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Open original laboratory PDF and review workspace"
      className="group relative flex h-[138px] w-[142px] shrink-0 flex-col overflow-hidden rounded-[10px] border border-[#CFD8D5] bg-white text-left shadow-card transition-colors hover:border-[#388E83]"
    >
      {/* Top dark-teal miniature lab header strip */}
      <div className="flex items-center justify-between bg-[#123C40] px-2.5 py-1.5">
        <div>
          <div className="text-[7px] font-semibold uppercase tracking-[0.08em] text-white">
            AMG LABS
          </div>
          <div className="text-[5.5px] text-[#A8D5D0]">
            {report.reportCode}
          </div>
        </div>
        <FileText className="h-2.5 w-2.5 text-[#A8D5D0]" strokeWidth={1.75} />
      </div>

      {/* Patient micro metadata */}
      <div className="border-b border-[#EAECEB] bg-[#F8F9F8] px-2.5 py-1">
        <div className="truncate text-[6.5px] font-semibold text-[#202928]">
          {report.patientName}
        </div>
        <div className="flex items-center justify-between text-[5.5px] text-[#64736F]">
          <span>{report.patientCode}</span>
          <span>{report.reportDate}</span>
        </div>
      </div>

      {/* Miniature lab result table rows */}
      <div className="flex flex-1 flex-col justify-between px-2.5 py-1.5">
        <div className="space-y-[3.5px]">
          <div className="flex items-center justify-between border-b border-[#EFF2F1] pb-[2px] text-[5px] font-semibold uppercase tracking-wide text-[#869490]">
            <span>Test</span>
            <span>Result</span>
          </div>
          {report.tests.slice(0, 5).map((t) => {
            const isFlagged =
              t.classification === "above_range" ||
              t.classification === "below_range" ||
              t.classification === "critical_urgent";
            return (
              <div
                key={t.id}
                className="flex items-center justify-between gap-1 text-[6px] leading-tight"
              >
                <span className="truncate text-[#495754]">{t.testName}</span>
                <span
                  className={`shrink-0 font-semibold ${
                    t.classification === "critical_urgent"
                      ? "text-[#BF6652]"
                      : isFlagged
                        ? "text-[#B88930]"
                        : "text-[#202928]"
                  }`}
                >
                  {t.resultValue}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-1 flex items-center justify-between border-t border-[#EFF2F1] pt-1 text-[5.5px] text-[#64736F]">
          <span>Original PDF</span>
          <span className="font-medium text-[#388E83] group-hover:underline">
            Inspect →
          </span>
        </div>
      </div>
    </button>
  );
}
