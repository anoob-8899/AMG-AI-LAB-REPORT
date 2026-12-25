"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Send,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { DeliveryChannel } from "@/types/lab";
import { AmgLogo } from "@/components/brand/AmgLogo";

interface DeliveryViewProps {
  initialReportId?: string;
}

export function ReportDeliveryView({ initialReportId }: DeliveryViewProps) {
  const { reports, deliveries, sendReportDelivery, revokeDelivery, resendDelivery } =
    useAmgStore();

  const approvedReports = reports.filter((r) =>
    ["Approved", "Ready to Send", "Sent", "Delivered", "Viewed"].includes(r.status)
  );

  const [targetReportId, setTargetReportId] = useState(
    initialReportId && approvedReports.some((r) => r.id === initialReportId)
      ? initialReportId
      : approvedReports[0]?.id || ""
  );
  const [channel, setChannel] = useState<DeliveryChannel>("whatsapp");

  const handleDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetReportId) return;
    sendReportDelivery({ reportId: targetReportId, channel });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-[#202928]">
          Report Delivery
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_1fr]">
        {/* Dispatch Form */}
        <section className="amg-card p-5">
          <h2 className="text-[14.5px] font-semibold text-[#202928]">
            Send Approved Report
          </h2>
          <form onSubmit={handleDispatch} className="mt-3.5 space-y-3.5 text-[12.5px]">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Approved Laboratory Report
              </label>
              <select
                value={targetReportId}
                onChange={(e) => setTargetReportId(e.target.value)}
                className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-2.5 py-2 focus:border-[#388E83] focus:outline-none"
              >
                {approvedReports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.patientName} — {r.reportTitle} ({r.reportCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Authorized Channel
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["whatsapp", "sms", "email", "secure_link"] as DeliveryChannel[]).map(
                  (ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannel(ch)}
                      className={`rounded-[8px] border px-3 py-2 text-[12px] font-medium transition-colors ${
                        channel === ch
                          ? "border-[#388E83] bg-[#E5EEEB] text-[#123C40]"
                          : "border-[#DCE3E0] bg-white text-[#4B5A57] hover:bg-[#F3F5F4]"
                      }`}
                    >
                      {ch.replace("_", " ").toUpperCase()}
                    </button>
                  )
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={!targetReportId}
              className="flex w-full items-center justify-center gap-2 rounded-[8px] bg-[#123C40] py-2.5 text-[12.5px] font-medium text-white hover:bg-[#0E2F33] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send Report Link
            </button>
          </form>
        </section>

        {/* Delivery Log */}
        <section className="amg-card p-5">
          <h2 className="text-[14.5px] font-semibold text-[#202928]">
            Delivery &amp; Secure Link History ({deliveries.length})
          </h2>
          <div className="mt-3 space-y-2.5">
            {deliveries.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#E6EAE8] bg-white p-3.5 text-[12px]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#202928]">{d.patientName}</span>
                    <span className="rounded bg-[#E5EEEB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#123C40]">
                      {d.channel.toUpperCase()}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium ${
                        d.status === "revoked"
                          ? "bg-[#F0F2F1] text-[#64736F]"
                          : "bg-[#EEF4F3] text-[#2A736A]"
                      }`}
                    >
                      {d.status === "revoked" ? "Revoked" : "Sent"}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[#64736F]">
                    {d.reportTitle} &middot; Recipient: {d.recipientMasked} &middot; Expires{" "}
                    {new Date(d.expiresAt).toLocaleDateString()}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {d.status !== "revoked" && (
                    <Link
                      href={`/portal?reportId=${d.reportId}&token=${d.secureToken}`}
                      className="inline-flex items-center gap-1 rounded-[7px] bg-[#E5EEEB] px-2.5 py-1.5 text-[11.5px] font-medium text-[#123C40] hover:bg-[#D9E7E3]"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Open Portal
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => resendDelivery(d.id)}
                    className="inline-flex items-center gap-1 rounded-[7px] border border-[#DCE3E0] bg-white px-2.5 py-1.5 text-[11.5px] text-[#4B5A57] hover:bg-[#F3F5F4]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Resend
                  </button>
                  {d.status !== "revoked" && (
                    <button
                      type="button"
                      onClick={() => revokeDelivery(d.id)}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[#DCE3E0] bg-white px-2.5 py-1.5 text-[11.5px] text-[#64736F] hover:bg-[#F3F5F4]"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function SettingsView() {
  const { settings, updateSettings, resetDemoData } = useAmgStore();
  const [draft, setDraft] = useState(settings);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(draft);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-[#202928]">
          Settings
        </h1>
        <button
          type="button"
          onClick={resetDemoData}
          className="flex items-center gap-1.5 rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#4B5A57] hover:bg-[#E5EEEB]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Data
        </button>
      </div>

      <div className="max-w-[680px]">
        <form onSubmit={handleSave} className="amg-card space-y-3.5 p-5 text-[12.5px]">
          <div className="flex items-center justify-between border-b border-[#EAECEB] pb-3">
            <div className="flex items-center gap-3">
              <AmgLogo size={34} tint={draft.logoTint} />
              <div>
                <div className="font-semibold text-[#202928]">{draft.labName}</div>
                <div className="text-[11px] text-[#64736F]">{draft.tagline}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDraft({ ...draft, logoTint: "deepTeal" })}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  draft.logoTint === "deepTeal"
                    ? "bg-[#123C40] text-white"
                    : "bg-[#F0F2F1] text-[#4B5A57]"
                }`}
              >
                Deep Teal
              </button>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, logoTint: "originalPlum" })}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  draft.logoTint === "originalPlum"
                    ? "bg-[#3B2638] text-white"
                    : "bg-[#F0F2F1] text-[#4B5A57]"
                }`}
              >
                Original Emblem Tone
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Laboratory Name
              </label>
              <input
                type="text"
                value={draft.labName}
                onChange={(e) => setDraft({ ...draft, labName: e.target.value })}
                className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Product Subtitle
              </label>
              <input
                type="text"
                value={draft.subtitle}
                onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Contact Phone
              </label>
              <input
                type="text"
                value={draft.contactPhone}
                onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })}
                className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Contact Email
              </label>
              <input
                type="text"
                value={draft.contactEmail}
                onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })}
                className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
              Address
            </label>
            <input
              type="text"
              value={draft.addressLine}
              onChange={(e) => setDraft({ ...draft, addressLine: e.target.value })}
              className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#202928]">
              <input
                type="checkbox"
                checked={draft.requireOtpForPatients}
                onChange={(e) =>
                  setDraft({ ...draft, requireOtpForPatients: e.target.checked })
                }
                className="rounded border-[#C8D3D0] text-[#388E83]"
              />
              Require Patient OTP Verification for Report Links
            </label>

            <button
              type="submit"
              className="rounded-[8px] bg-[#123C40] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#0E2F33]"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
