"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  FileUp,
  Loader2,
  X,
} from "lucide-react";
import { useAmgStore } from "@/context/AmgStoreContext";
import { LabReport } from "@/types/lab";

interface ReportUploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (reportId: string) => void;
}

const CATEGORIES: LabReport["category"][] = [
  "Complete Blood Count",
  "Lipid Profile",
  "Thyroid Profile",
  "Liver Function Test",
  "Kidney Function Test",
  "Blood Glucose",
  "Urine Analysis",
  "Vitamin Tests",
];

export function ReportUploadModal({
  open,
  onClose,
  onUploaded,
}: ReportUploadModalProps) {
  const { patients, reports, addUploadedReport, currentStaff } = useAmgStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || "");
  useEffect(() => {
    if (!selectedPatientId && patients[0]?.id) {
      setSelectedPatientId(patients[0].id);
    }
  }, [patients, selectedPatientId]);
  const [category, setCategory] = useState<LabReport["category"]>("Complete Blood Count");
  const [isScanned, setIsScanned] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"idle" | "uploading" | "extracting" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  if (!open) return null;

  const validateAndSelectFile = (f: File) => {
    setErrorMsg("");
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setErrorMsg("Please select a PDF file.");
      return;
    }
    if (f.size > 20 * 1024 * 1024) {
      setErrorMsg("File must be under 20 MB.");
      return;
    }
    setFile(f);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const patient = patients.find((p) => p.id === selectedPatientId);
    if (!patient) {
      setErrorMsg("Please select a registered patient.");
      return;
    }
    if (!file) {
      setErrorMsg("Please select a laboratory report PDF file to extract.");
      return;
    }

    setErrorMsg("");
    setPhase("uploading");
    setProgress(25);

    try {
      const existingHashes = reports
        .filter((r) => r.patientId === patient.id)
        .map((r) => r.fileHash);

      let res: Response;
      if (patient.isDemoData === false) {
        // Live mode: direct authenticated upload to private Supabase Storage via signed URL
        // (bypasses Vercel's ~4.5 MB serverless request body ceiling while supporting up to 20 MB)
        const initRes = await fetch("/api/reports/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            patientId: patient.id,
            fileName: file.name,
            fileSizeBytes: file.size,
          }),
        });
        if (!initRes.ok) {
          const initErr = await initRes.json().catch(() => ({}));
          throw new Error(initErr.error || "Unable to prepare secure PDF upload.");
        }
        const { reportId, storagePath, signedUrl } = (await initRes.json()) as {
          reportId: string;
          storagePath: string;
          signedUrl: string;
        };

        setProgress(40);
        const putRes = await fetch(signedUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "application/pdf",
            "x-upsert": "false",
          },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error("Direct upload to private storage failed. Please retry.");
        }

        setProgress(65);
        setPhase("extracting");
        res = await fetch("/api/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reportId,
            patientId: patient.id,
            storagePath,
            fileName: file.name,
            category,
            isScanned,
          }),
        });
      } else {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("patientId", patient.id);
        formData.append("patientName", patient.fullName);
        formData.append("patientCode", patient.patientCode);
        formData.append("patientAge", String(patient.age));
        formData.append("patientSex", patient.sex);
        formData.append("category", category);
        formData.append("isScanned", String(isScanned));
        formData.append("uploadedBy", currentStaff.name);
        formData.append("existingHashes", JSON.stringify(existingHashes));

        setProgress(55);
        setPhase("extracting");
        res = await fetch("/api/reports/extract", {
          method: "POST",
          body: formData,
        });
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Report extraction failed.");
      }

      const data = (await res.json()) as { report: LabReport; sha256: string };
      if (data.report.isDemoData === true) {
        const cache = await caches.open("amg-synthetic-originals");
        await cache.put("/demo-original/" + data.report.id, new Response(file, {headers: {"X-Original-SHA256":data.sha256}}));
      }
      setProgress(100);
      setPhase("done");
      addUploadedReport(data.report);

      setTimeout(() => {
        setPhase("idle");
        setProgress(0);
        setFile(null);
        onUploaded(data.report.id);
      }, 450);
    } catch (err) {
      setPhase("error");
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#123C40]/35 p-4">
      <div className="w-full max-w-[520px] rounded-[12px] border border-[#DCE3E0] bg-[#F8F9F8] p-5 shadow-lg">
        <div className="flex items-center justify-between border-b border-[#EAECEB] pb-3">
          <div>
            <h2 className="text-[15.5px] font-semibold text-[#202928]">
              Upload Report PDF
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#64736F] hover:bg-[#E5EEEB]"
            aria-label="Close upload modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-[12.5px]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Patient *
              </label>
              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-2.5 py-2 focus:border-[#388E83] focus:outline-none"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.patientCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[#4B5A57]">
                Laboratory Panel *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as LabReport["category"])}
                className="w-full rounded-[8px] border border-[#DCE3E0] bg-white px-2.5 py-2 focus:border-[#388E83] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Drag and drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) validateAndSelectFile(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-[10px] border border-dashed p-5 text-center transition-colors ${
              dragging
                ? "border-[#388E83] bg-[#E5EEEB]/70"
                : "border-[#C7D2CE] bg-white hover:border-[#388E83]"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                if (chosen) validateAndSelectFile(chosen);
              }}
            />
            <FileUp
              className="mx-auto h-6 w-6 text-[#388E83]"
              strokeWidth={1.65}
            />
            {file ? (
              <div className="mt-2">
                <div className="font-medium text-[#202928]">{file.name}</div>
                <div className="text-[11px] text-[#64736F]">
                  {(file.size / 1024).toFixed(1)} KB &middot; Ready for extraction
                </div>
              </div>
            ) : (
              <div className="mt-2">
                <div className="font-medium text-[#202928]">
                  Drop PDF here or click to browse
                </div>
                <div className="mt-0.5 text-[11px] text-[#64736F]">
                  PDF up to 20 MB &middot; Digital &amp; scanned pages auto-detected
                </div>
              </div>
            )}
          </div>

          {/* Scanned PDF option */}
          <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#4B5A57]">
            <input
              type="checkbox"
              checked={isScanned}
              onChange={(e) => setIsScanned(e.target.checked)}
              className="rounded border-[#C8D3D0] text-[#388E83] focus:ring-[#388E83]"
            />
            Force OCR on all pages (auto-detected by default)
          </label>

          {errorMsg && (
            <div className="rounded-[8px] border border-[#DCE3E0] bg-[#F0F2F1] px-3 py-2 text-[12px] text-[#202928]">
              {errorMsg}
            </div>
          )}

          {(phase === "uploading" || phase === "extracting" || phase === "done") && (
            <div className="rounded-[8px] border border-[#DCE3E0] bg-white p-3">
              <div className="flex items-center justify-between text-[11.5px] font-medium text-[#202928]">
                <span className="flex items-center gap-1.5">
                  {phase === "done" ? (
                    <CheckCircle2 className="h-4 w-4 text-[#388E83]" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-[#388E83]" />
                  )}
                  {phase === "uploading"
                    ? "Validating & storing original PDF..."
                    : phase === "extracting"
                      ? "Extracting laboratory markers & checking reference ranges..."
                      : "Extraction complete — opening verification workspace"}
                </span>
                <span>{progress}%</span>
              </div>
              <div className="mt-2 h-[4px] w-full overflow-hidden rounded-full bg-[#E5EAE8]">
                <div
                  className="h-full rounded-full bg-[#388E83] transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[8px] border border-[#DCE3E0] bg-white px-3.5 py-2 text-[12px] font-medium text-[#4B5A57] hover:bg-[#F0F2F1]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={phase === "uploading" || phase === "extracting"}
              className="rounded-[8px] bg-[#123C40] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#0E2F33] disabled:opacity-60"
            >
              {phase === "uploading" || phase === "extracting"
                ? "Processing..."
                : "Upload & Extract"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
