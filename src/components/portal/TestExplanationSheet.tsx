"use client";

import React from "react";
import { ArrowLeft, CheckCircle2, Info } from "lucide-react";
import { ExtractedTestResult, LabReport, LabSettings } from "@/types/lab";
import { classificationLabel } from "@/lib/reference-range";

interface TestExplanationSheetProps {
  test: ExtractedTestResult;
  report: LabReport;
  settings: LabSettings;
  onBack: () => void;
}

/**
 * Accurate reference-range bar visualization ONLY for supported numeric ranges.
 * Never rendered for qualitative or ambiguous ranges.
 */
function ReferenceRangeBar({ test }: { test: ExtractedTestResult }) {
  const { referenceRange, numericValue, classification } = test;
  if (numericValue === undefined) return null;
  if (
    referenceRange.comparator !== "range" &&
    referenceRange.comparator !== "lt" &&
    referenceRange.comparator !== "lte" &&
    referenceRange.comparator !== "gt" &&
    referenceRange.comparator !== "gte"
  ) {
    return null;
  }

  let scaleMin = 0;
  let scaleMax = 100;
  let normalStartPct = 20;
  let normalWidthPct = 60;

  if (
    referenceRange.comparator === "range" &&
    referenceRange.min !== undefined &&
    referenceRange.max !== undefined
  ) {
    const span = Math.max(0.01, referenceRange.max - referenceRange.min);
    scaleMin = Math.max(0, referenceRange.min - span * 0.55);
    scaleMax = referenceRange.max + span * 0.55;
    if (numericValue < scaleMin) scaleMin = Math.max(0, numericValue - span * 0.2);
    if (numericValue > scaleMax) scaleMax = numericValue + span * 0.2;
    const total = Math.max(0.01, scaleMax - scaleMin);
    normalStartPct = ((referenceRange.min - scaleMin) / total) * 100;
    normalWidthPct = ((referenceRange.max - referenceRange.min) / total) * 100;
  } else if (
    (referenceRange.comparator === "lt" || referenceRange.comparator === "lte") &&
    referenceRange.max !== undefined
  ) {
    scaleMin = 0;
    scaleMax = Math.max(referenceRange.max * 1.5, numericValue * 1.15);
    normalStartPct = 0;
    normalWidthPct = (referenceRange.max / scaleMax) * 100;
  } else if (
    (referenceRange.comparator === "gt" || referenceRange.comparator === "gte") &&
    referenceRange.min !== undefined
  ) {
    scaleMin = 0;
    scaleMax = Math.max(referenceRange.min * 1.65, numericValue * 1.2);
    normalStartPct = (referenceRange.min / scaleMax) * 100;
    normalWidthPct = 100 - normalStartPct;
  }

  const markerPct = Math.min(
    97,
    Math.max(3, ((numericValue - scaleMin) / Math.max(0.01, scaleMax - scaleMin)) * 100)
  );

  const markerColor =
    classification === "within_range"
      ? "#388E83"
      : classification === "critical_urgent"
        ? "#BF6652"
        : "#D5AE63";

  return (
    <div className="mt-4 rounded-[10px] border border-[#E6EAE8] bg-white p-3.5">
      <div className="flex items-center justify-between text-[11px] text-[#64736F]">
        <span>Reference Range Position</span>
        <span className="font-medium text-[#202928]">
          Ref: {referenceRange.rawText} {test.unit}
        </span>
      </div>

      <div className="relative mt-4 h-[8px] w-full rounded-full bg-[#E8ECEA]">
        {/* Supplied Reference Interval */}
        <div
          className="absolute top-0 h-full rounded-full bg-[#CBE3DE]"
          style={{
            left: `${normalStartPct}%`,
            width: `${normalWidthPct}%`,
          }}
        />
        {/* Reported Value Marker */}
        <div
          className="absolute top-1/2 h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm"
          style={{
            left: `${markerPct}%`,
            backgroundColor: markerColor,
          }}
          title={`Your result: ${test.resultValue} ${test.unit}`}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[10.5px] text-[#869490]">
        <span>{scaleMin.toFixed(1)}</span>
        <span className="font-medium text-[#2A736A]">
          Reference: {referenceRange.rawText}
        </span>
        <span>{scaleMax.toFixed(1)}</span>
      </div>
    </div>
  );
}

export function TestExplanationSheet({
  test,
  report,
  settings,
  onBack,
}: TestExplanationSheetProps) {
  const statusColor =
    test.classification === "within_range"
      ? "#388E83"
      : test.classification === "critical_urgent"
        ? "#BF6652"
        : test.classification === "unclassified"
          ? "#869490"
          : "#D5AE63";

  return (
    <div className="space-y-4 pb-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#2A736A] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to results
      </button>

      {/* Main Value Card */}
      <section className="amg-card p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-[17px] font-semibold leading-snug text-[#202928]">
              {test.testName}
            </h1>
            <p className="mt-0.5 text-[11.5px] text-[#64736F]">
              {test.category}
              {test.methodology ? ` · ${test.methodology}` : ""}
            </p>
          </div>
          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-white"
            style={{ backgroundColor: statusColor }}
          >
            {classificationLabel(test.classification)}
          </span>
        </div>

        <div className="mt-4 flex items-baseline gap-1.5">
          <span className="text-[28px] font-semibold leading-none text-[#202928]">
            {test.resultValue}
          </span>
          {test.unit && (
            <span className="text-[13px] font-medium text-[#64736F]">{test.unit}</span>
          )}
        </div>
        <div className="mt-1 text-[12px] text-[#64736F]">
          Laboratory Reference Range:{" "}
          <span className="font-medium text-[#202928]">
            {test.referenceRange.rawText || "Not supplied"}
          </span>
        </div>

        <ReferenceRangeBar test={test} />
      </section>

      {/* Structured Explanation Sections */}
      {test.explanation && (
        <section className="amg-card divide-y divide-[#EAECEB] p-4 text-[13px]">
          <div className="pb-3.5">
            <h2 className="text-[13px] font-semibold text-[#123C40]">
              What does this test measure?
            </h2>
            <p className="mt-1.5 leading-relaxed text-[#465552]">
              {test.explanation.whatItMeasures}
            </p>
          </div>

          <div className="py-3.5">
            <h2 className="text-[13px] font-semibold text-[#123C40]">
              What does your result mean?
            </h2>
            <p className="mt-1.5 leading-relaxed text-[#465552]">
              {test.explanation.whatValueMeans}
            </p>
          </div>

          <div className="py-3.5">
            <h2 className="text-[13px] font-semibold text-[#123C40]">
              What should you discuss with your doctor?
            </h2>
            <p className="mt-1.5 leading-relaxed text-[#465552]">
              {test.explanation.doctorDiscussion}
            </p>
          </div>

          <div className="pt-3.5">
            <h2 className="text-[12px] font-semibold text-[#64736F]">
              Important Limitations
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-[#64736F]">
              {test.explanation.limitations}
            </p>
          </div>
        </section>
      )}

      {/* Laboratory Review Status & Disclaimer */}
      <section className="rounded-[12px] border border-[#DCE5E2] bg-[#E5EEEB]/65 p-3.5 text-[11.5px] text-[#202928]">
        <div className="flex items-center gap-1.5 font-semibold text-[#123C40]">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#388E83]" />
          {report.reviewerName
            ? `Reviewed & Approved by ${report.reviewerName}`
            : `Laboratory Status: ${report.status}`}
        </div>
        <div className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#4B5A57]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64736F]" />
          <span>{settings.medicalDisclaimer}</span>
        </div>
      </section>
    </div>
  );
}
