import type { LabReport } from "@/types/lab";

export async function verifiedPdf(bytes: Blob, expected: string): Promise<Blob> {
  const digest = await crypto.subtle.digest("SHA-256", await bytes.arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  if (actual !== expected) throw new Error("Original PDF integrity check failed.");
  return bytes;
}

export async function reportPdf(report: LabReport, kind: "original" | "explained"): Promise<Blob> {
  if (report.isDemoData !== false) {
    if (kind === "original" && /^rpt-\d{10,}$/.test(report.id)) {
      const stored = await (await caches.open("amg-synthetic-originals")).match("/demo-original/" + report.id);
      if (!stored) throw new Error("Original demonstration upload is unavailable.");
      return verifiedPdf(await stored.blob(), stored.headers.get("X-Original-SHA256") ?? "");
    }
    const res = await fetch("/api/reports/pdf?kind=" + kind, {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({report: {...report, isDemoData: true}}),
    });
    if (!res.ok) throw new Error("Demonstration PDF unavailable.");
    return res.blob();
  }

  const metadata = await fetch("/api/reports/" + encodeURIComponent(report.id) + "/file?kind=" + kind, {cache:"no-store"});
  if (!metadata.ok) throw new Error("Report file unavailable.");
  const { signedUrl, sha256 } = await metadata.json();
  const response = await fetch(signedUrl, {cache:"no-store", referrerPolicy:"no-referrer"});
  if (!response.ok) throw new Error("Report download failed.");
  const bytes = await response.blob();
  return kind === "original" ? verifiedPdf(bytes, sha256) : bytes;
}

