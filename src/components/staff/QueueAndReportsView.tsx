"use client";

import React, { useState } from "react";
import {
  ClipboardCheck,
  Search,
  Send,
  Upload,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { ReportStatus } from "@/types/lab";
import { getReportProgressPercent } from "@/lib/reference-range";

interface QueueAndReportsViewProps {
  mode: "queue" | "reports";
  onOpenUpload: () => void;
  onOpenReview: (reportId: string) => void;
  onOpenSend: (reportId: string) => void;
}

const STATUS_FILTERS: Array<"All" | ReportStatus> = [
  "All",
  "Verification Required",
  "Verified",
  "Awaiting Review",
  "Ready to Send",
  "Sent",
  "Viewed",
];

export function QueueAndReportsView({
  mode,
  onOpenUpload,
  onOpenReview,
  onOpenSend,
}: QueueAndReportsViewProps) {
  const { reports } = useAmgStore();
  const [statusFilter, setStatusFilter] = useState<"All" | ReportStatus>("All");
  const [search, setSearch] = useState("");

  const filtered = reports.filter((r) => {
    if (statusFilter !== "All" && r.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.patientName.toLowerCase().includes(q) ||
      r.reportCode.toLowerCase().includes(q) ||
      r.patientCode.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-[#202928]">
            {mode === "queue" ? "Report Processing Queue" : "Laboratory Reports"}
          </h1>
          <p className="text-[12px] text-[#64736F]">
            {mode === "queue"
              ? "Track extraction, verification, AI explanation review, and patient release status."
              : "All conventional PDFs and AMG Labs Smart Health Reports."}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="flex items-center gap-2 rounded-[8px] bg-[#123C40] px-3.5 py-2 text-[12.5px] font-medium text-white hover:bg-[#0E2F33]"
        >
          <Upload className="h-4 w-4" strokeWidth={1.75} />
          Upload Report PDF
        </button>
      </div>

      {/* Filters */}
      <div className="amg-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                statusFilter === st
                  ? "bg-[#123C40] text-white"
                  : "bg-[#F0F2F1] text-[#4B5A57] hover:bg-[#E5EEEB]"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-[240px]">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#869490]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter patient or report ID..."
            className="w-full rounded-[8px] border border-[#DCE3E0] bg-white py-1.5 pl-8 pr-3 text-[12px] focus:border-[#388E83] focus:outline-none"
          />
        </div>
      </div>

      {/* Reports Table */}
      <section className="amg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#EAECEB] bg-[#F3F5F4] text-[11px] font-semibold uppercase tracking-wide text-[#869490]">
                <th className="px-4 py-3">Time / Date</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Panel</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF0EF]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#64736F]">
                    No laboratory reports match the selected filter.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const pct = getReportProgressPercent(r.status);
                  const canSend = ["Approved", "Ready to Send", "Sent", "Delivered", "Viewed"].includes(
                    r.status
                  );
                  return (
                    <tr key={r.id} className="hover:bg-[#F3F6F5]">
                      <td className="px-4 py-3 text-[#4B5A57]">
                        <div className="font-medium text-[#202928]">{r.queueTime}</div>
                        <div className="text-[11px] text-[#869490]">{r.reportDate}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#202928]">{r.patientName}</div>
                        <div className="text-[11px] text-[#64736F]">{r.patientCode}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[#202928]">{r.reportTitle}</div>
                        <div className="text-[11px] text-[#64736F]">
                          {r.reportCode} &middot; {r.tests.length} markers
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-[4px] w-[72px] overflow-hidden rounded-full bg-[#DFE4E2]">
                            <div
                              className="h-full rounded-full bg-[#388E83]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] tabular-nums text-[#64736F]">
                            {pct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-block rounded px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor:
                              r.status === "Verification Required"
                                ? "#FBF7EC"
                                : r.status === "Awaiting Review"
                                  ? "#EEF4F3"
                                  : "#E5EEEB",
                            color:
                              r.status === "Verification Required"
                                ? "#9A7426"
                                : "#123C40",
                          }}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenReview(r.id)}
                            className="inline-flex items-center gap-1 rounded-[7px] bg-[#E5EEEB] px-2.5 py-1 text-[11.5px] font-medium text-[#123C40] hover:bg-[#D9E7E3]"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" />
                            Review
                          </button>
                          <button
                            type="button"
                            disabled={!canSend}
                            onClick={() => onOpenSend(r.id)}
                            title={
                              canSend
                                ? "Send secure report link"
                                : "Report must be approved before delivery"
                            }
                            className="inline-flex items-center gap-1 rounded-[7px] bg-[#123C40] px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-[#0E2F33] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Send
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
