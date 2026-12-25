"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Edit3,
  FileText,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { DeliveryChannel, Patient } from "@/types/lab";
import { AvatarPortrait } from "@/components/shared/AvatarPortrait";

interface PatientsViewProps {
  onOpenReport: (reportId: string) => void;
}

export function PatientsView({ onOpenReport }: PatientsViewProps) {
  const { patients, reports, deliveries, addPatient, updatePatient, currentStaff } =
    useAmgStore();

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(patients[0]?.id || "");
  const [modalMode, setModalMode] = useState<"add" | "edit" | null>(null);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    fullName: "",
    age: "45",
    sex: "Male" as "Male" | "Female" | "Other",
    dateOfBirth: "1981-01-15",
    phone: "",
    email: "",
  });

  const filtered = patients.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.fullName.toLowerCase().includes(q) ||
      p.patientCode.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q)
    );
  });

  const selectedPatient: Patient | undefined =
    patients.find((p) => p.id === selectedId) || filtered[0];

  const patientReports = selectedPatient
    ? reports.filter((r) => r.patientId === selectedPatient.id)
    : [];
  const patientDeliveries = selectedPatient
    ? deliveries.filter((d) => d.patientId === selectedPatient.id)
    : [];

  const openAdd = () => {
    setFormError("");
    setForm({
      fullName: "",
      age: "40",
      sex: "Male",
      dateOfBirth: "1986-05-10",
      phone: "+91 98000 ",
      email: "",
    });
    setModalMode("add");
  };

  const openEdit = (p: Patient) => {
    setFormError("");
    setForm({
      fullName: p.fullName,
      age: String(p.age),
      sex: p.sex,
      dateOfBirth: p.dateOfBirth,
      phone: p.phone,
      email: p.email,
    });
    setModalMode("edit");
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.phone.trim()) {
      setFormError("Patient full name and phone number are required.");
      return;
    }
    const ageNum = parseInt(form.age, 10);
    if (Number.isNaN(ageNum) || ageNum < 0 || ageNum > 125) {
      setFormError("Please enter a valid age between 0 and 125.");
      return;
    }

    const initials = form.fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || "")
      .join("");

    if (modalMode === "add") {
      const created = addPatient({
        fullName: form.fullName.trim(),
        age: ageNum,
        sex: form.sex,
        dateOfBirth: form.dateOfBirth,
        phone: form.phone.trim(),
        email: form.email.trim() || "not-provided@demo.invalid",
        avatarBg: "#DCE8E5",
        initials: initials || "PT",
        consent: {
          id: `con-${Date.now()}`,
          patientId: "pending",
          digitalDeliveryConsent: true,
          aiExplanationConsent: true,
          authorizedChannels: ["whatsapp", "secure_link"],
          updatedAt: new Date().toISOString(),
          recordedBy: currentStaff.name,
        },
      });
      setSelectedId(created.id);
    } else if (modalMode === "edit" && selectedPatient) {
      updatePatient(selectedPatient.id, {
        fullName: form.fullName.trim(),
        age: ageNum,
        sex: form.sex,
        dateOfBirth: form.dateOfBirth,
        phone: form.phone.trim(),
        email: form.email.trim(),
        initials: initials || selectedPatient.initials,
      });
    }
    setModalMode(null);
  };

  const toggleConsentChannel = (channel: DeliveryChannel) => {
    if (!selectedPatient) return;
    const exists = selectedPatient.consent.authorizedChannels.includes(channel);
    const nextChannels = exists
      ? selectedPatient.consent.authorizedChannels.filter((c) => c !== channel)
      : [...selectedPatient.consent.authorizedChannels, channel];

    updatePatient(selectedPatient.id, {
      consent: {
        ...selectedPatient.consent,
        authorizedChannels: nextChannels,
        updatedAt: new Date().toISOString(),
        recordedBy: currentStaff.name,
      },
    });
  };

  const toggleConsentFlag = (field: "digitalDeliveryConsent" | "aiExplanationConsent") => {
    if (!selectedPatient) return;
    updatePatient(selectedPatient.id, {
      consent: {
        ...selectedPatient.consent,
        [field]: !selectedPatient.consent[field],
        updatedAt: new Date().toISOString(),
        recordedBy: currentStaff.name,
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-[#202928]">
            Patients
          </h1>
          <p className="text-[12px] text-[#64736F]">
            Manage patient records, report histories, and digital delivery consent (Demonstration Data).
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="flex items-center gap-2 rounded-[8px] bg-[#123C40] px-3.5 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#0E2F33]"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          Add Patient
        </button>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
        {/* Patient Directory List */}
        <section className="amg-card flex flex-col p-4">
          <div className="relative mb-3">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#869490]"
              strokeWidth={1.65}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, patient ID, phone..."
              className="w-full rounded-[8px] border border-[#DCE3E0] bg-white py-2 pl-9 pr-3 text-[12.5px] text-[#202928] placeholder-[#869490] focus:border-[#388E83] focus:outline-none"
            />
          </div>

          <div className="max-h-[540px] divide-y divide-[#EEF0EF] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-[12.5px] text-[#64736F]">
                No patients match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filtered.map((p) => {
                const count = reports.filter((r) => r.patientId === p.id).length;
                const active = selectedPatient?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`flex w-full items-center gap-3 px-2 py-2.5 text-left transition-colors ${
                      active ? "rounded-[8px] bg-[#E5EEEB]" : "hover:bg-[#EEF2F0]/60"
                    }`}
                  >
                    <AvatarPortrait name={p.fullName} initials={p.initials} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-[#202928]">
                        {p.fullName}
                      </div>
                      <div className="truncate text-[11px] text-[#64736F]">
                        {p.patientCode} &middot; {p.age}y {p.sex}
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10.5px] text-[#4B5A57]">
                      {count} rpt
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Patient Detail Profile */}
        {selectedPatient && (
          <div className="space-y-4">
            <section className="amg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <AvatarPortrait
                    name={selectedPatient.fullName}
                    initials={selectedPatient.initials}
                    size={48}
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-[17px] font-semibold text-[#202928]">
                        {selectedPatient.fullName}
                      </h2>
                      <span className="rounded bg-[#E5EEEB] px-2 py-0.5 text-[10.5px] font-medium text-[#2A736A]">
                        {selectedPatient.patientCode}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-4 text-[12px] text-[#64736F]">
                      <span>
                        {selectedPatient.age} years &middot; {selectedPatient.sex} &middot; DOB{" "}
                        {selectedPatient.dateOfBirth}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5" strokeWidth={1.65} />
                        {selectedPatient.phone}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3.5 w-3.5" strokeWidth={1.65} />
                        {selectedPatient.email}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(selectedPatient)}
                  className="flex items-center gap-1.5 rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#202928] hover:bg-[#E5EEEB]/60"
                >
                  <Edit3 className="h-3.5 w-3.5" strokeWidth={1.65} />
                  Edit Info
                </button>
              </div>

              {/* Consent & Authorized Access */}
              <div className="mt-4 rounded-[10px] border border-[#E6EAE8] bg-white p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#202928]">
                    <ShieldCheck className="h-4 w-4 text-[#388E83]" strokeWidth={1.75} />
                    Consent &amp; Authorized Channels
                  </div>
                  <span className="text-[11px] text-[#869490]">
                    Recorded by {selectedPatient.consent.recordedBy}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-3">
                  <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#202928]">
                    <input
                      type="checkbox"
                      checked={selectedPatient.consent.digitalDeliveryConsent}
                      onChange={() => toggleConsentFlag("digitalDeliveryConsent")}
                      className="rounded border-[#C8D3D0] text-[#388E83] focus:ring-[#388E83]"
                    />
                    Digital Report Delivery Consent
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#202928]">
                    <input
                      type="checkbox"
                      checked={selectedPatient.consent.aiExplanationConsent}
                      onChange={() => toggleConsentFlag("aiExplanationConsent")}
                      className="rounded border-[#C8D3D0] text-[#388E83] focus:ring-[#388E83]"
                    />
                    AI-Assisted Explanation Consent
                  </label>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-[11.5px] text-[#64736F]">Authorized channels:</span>
                  {(["whatsapp", "sms", "email", "secure_link"] as DeliveryChannel[]).map(
                    (ch) => {
                      const enabled =
                        selectedPatient.consent.authorizedChannels.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => toggleConsentChannel(ch)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                            enabled
                              ? "bg-[#E5EEEB] text-[#123C40]"
                              : "bg-[#F0F2F1] text-[#869490]"
                          }`}
                        >
                          {ch.replace("_", " ").toUpperCase()}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </section>

            {/* Report History */}
            <section className="amg-card p-5">
              <h3 className="text-[14px] font-semibold text-[#202928]">
                Report History ({patientReports.length})
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#EAECEB] text-[11px] font-medium uppercase tracking-wide text-[#869490]">
                      <th className="pb-2">Report</th>
                      <th className="pb-2">Date</th>
                      <th className="pb-2">Tests</th>
                      <th className="pb-2">Status</th>
                      <th className="pb-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF0EF]">
                    {patientReports.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5">
                          <div className="font-medium text-[#202928]">{r.reportTitle}</div>
                          <div className="text-[11px] text-[#64736F]">{r.reportCode}</div>
                        </td>
                        <td className="py-2.5 text-[#4B5A57]">{r.reportDate}</td>
                        <td className="py-2.5 text-[#4B5A57]">{r.tests.length} markers</td>
                        <td className="py-2.5">
                          <span className="rounded bg-[#E5EEEB] px-2 py-0.5 text-[11px] font-medium text-[#123C40]">
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenReport(r.id)}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#388E83] hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Delivery History */}
            <section className="amg-card p-5">
              <h3 className="text-[14px] font-semibold text-[#202928]">
                Delivery History ({patientDeliveries.length})
              </h3>
              {patientDeliveries.length === 0 ? (
                <p className="mt-2 text-[12px] text-[#64736F]">
                  No report deliveries recorded for this patient yet.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {patientDeliveries.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#EAECEB] bg-white px-3 py-2 text-[12px]"
                    >
                      <div>
                        <span className="font-medium text-[#202928]">{d.reportTitle}</span>
                        <span className="ml-2 text-[#64736F]">
                          via {d.channel.toUpperCase()} ({d.recipientMasked})
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="rounded bg-[#E5EEEB] px-2 py-0.5 font-medium text-[#2A736A]">
                          {d.isSimulated ? "Simulated" : d.status}
                        </span>
                        {d.viewedAt && (
                          <span className="inline-flex items-center gap-1 text-[#388E83]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Viewed
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#123C40]/35 p-4">
          <div className="w-full max-w-[440px] rounded-[12px] border border-[#DCE3E0] bg-[#F8F9F8] p-5 shadow-lg">
            <div className="flex items-center justify-between border-b border-[#EAECEB] pb-3">
              <h3 className="text-[15px] font-semibold text-[#202928]">
                {modalMode === "add" ? "Register New Patient" : "Edit Patient Information"}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded p-1 text-[#64736F] hover:bg-[#E5EEEB]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-3 text-[12.5px]">
              {formError && (
                <div className="rounded-[8px] bg-[#FDF4F2] px-3 py-2 text-[12px] text-[#BF6652]">
                  {formError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                    Age *
                  </label>
                  <input
                    type="number"
                    required
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                    Sex
                  </label>
                  <select
                    value={form.sex}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        sex: e.target.value as "Male" | "Female" | "Other",
                      })
                    }
                    className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-2.5 py-2 focus:border-[#388E83] focus:outline-none"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                    DOB
                  </label>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-2 py-2 focus:border-[#388E83] focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                    Phone *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-3 py-2 focus:border-[#388E83] focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-[8px] border border-[#DCE3E0] bg-white px-3.5 py-2 text-[12px] font-medium text-[#4B5A57] hover:bg-[#F0F2F1]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-[8px] bg-[#123C40] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#0E2F33]"
                >
                  {modalMode === "add" ? "Register Patient" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
