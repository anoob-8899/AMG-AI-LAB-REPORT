import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { LabReport, LabSettings } from "@/types/lab";
import { classificationLabel } from "@/lib/reference-range";

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > maxChars) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = (current + " " + word).trim();
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates the Conventional Original Laboratory Report PDF (for demo reports).
 * In production, the exact original uploaded PDF binary from Supabase Storage is returned unchanged.
 */
export async function generateOriginalLabPdf(
  report: LabReport,
  settings: LabSettings
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let y = 795;

  page.drawText(`${settings.labName.toUpperCase()} — CONVENTIONAL LABORATORY REPORT`, {
    x: 45,
    y,
    size: 13,
    font: bold,
    color: rgb(0.07, 0.24, 0.25),
  });
  y -= 16;
  page.drawText(
    "ORIGINAL LABORATORY RECORD (DEMO SAMPLE) — UNMODIFIED TEST VALUES",
    {
      x: 45,
      y,
      size: 8.5,
      font,
      color: rgb(0.39, 0.45, 0.44),
    }
  );
  y -= 14;
  page.drawLine({
    start: { x: 45, y },
    end: { x: 550, y },
    thickness: 1,
    color: rgb(0.75, 0.8, 0.79),
  });

  y -= 22;
  page.drawText(`Patient Name: ${report.patientName}`, { x: 45, y, size: 10, font: bold });
  page.drawText(`Report ID: ${report.reportCode}`, { x: 340, y, size: 10, font: bold });
  y -= 15;
  page.drawText(`Patient ID: ${report.patientCode}   |   Age/Sex: ${report.patientAge}y / ${report.patientSex}`, {
    x: 45,
    y,
    size: 9.5,
    font,
  });
  page.drawText(`Report Date: ${report.reportDate}`, { x: 340, y, size: 9.5, font });
  y -= 15;
  page.drawText(`Panel: ${report.reportTitle}`, { x: 45, y, size: 9.5, font });
  page.drawText(`File Hash: ${report.fileHash}`, { x: 340, y, size: 8.5, font, color: rgb(0.4, 0.45, 0.44) });

  y -= 24;
  // Table header
  page.drawRectangle({
    x: 45,
    y: y - 5,
    width: 505,
    height: 20,
    color: rgb(0.92, 0.94, 0.93),
  });
  page.drawText("Investigation", { x: 52, y, size: 9, font: bold });
  page.drawText("Result", { x: 255, y, size: 9, font: bold });
  page.drawText("Unit", { x: 325, y, size: 9, font: bold });
  page.drawText("Reference Range", { x: 400, y, size: 9, font: bold });
  page.drawText("Flag", { x: 515, y, size: 9, font: bold });

  y -= 22;
  for (const test of report.tests) {
    page.drawText(test.testName.slice(0, 34), { x: 52, y, size: 9, font });
    page.drawText(test.resultValue, { x: 255, y, size: 9, font: bold });
    page.drawText(test.unit || "-", { x: 325, y, size: 9, font });
    page.drawText(test.referenceRange.rawText || "-", { x: 400, y, size: 9, font });
    page.drawText(test.labFlag || "", {
      x: 515,
      y,
      size: 9,
      font: bold,
      color: test.labFlag && test.labFlag !== "NORMAL" ? rgb(0.75, 0.4, 0.32) : rgb(0.3, 0.35, 0.34),
    });
    y -= 18;
  }

  if (report.laboratoryNotes) {
    y -= 12;
    page.drawText("Laboratory Notes:", { x: 45, y, size: 9, font: bold });
    y -= 14;
    for (const line of wrapText(report.laboratoryNotes, 90)) {
      page.drawText(line, { x: 45, y, size: 8.5, font, color: rgb(0.3, 0.35, 0.34) });
      y -= 12;
    }
  }

  page.drawText("End of Original Laboratory Report — Preserved Unchanged", {
    x: 45,
    y: 45,
    size: 8,
    font,
    color: rgb(0.45, 0.5, 0.49),
  });

  return pdfDoc.save();
}

/**
 * Generates the AMG Labs Smart Health Report (Explained PDF).
 * Explicitly complements and does NOT replace the original laboratory report.
 */
export async function generateExplainedLabPdf(
  report: LabReport,
  settings: LabSettings
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let page = pdfDoc.addPage([595, 842]);
  let y = 800;

  const ensureSpace = (needed: number) => {
    if (y - needed < 65) {
      page = pdfDoc.addPage([595, 842]);
      y = 795;
    }
  };

  // Deep teal header banner
  page.drawRectangle({
    x: 0,
    y: 765,
    width: 595,
    height: 77,
    color: rgb(0.07, 0.235, 0.25),
  });
  page.drawText(`${settings.labName} — ${settings.subtitle}`, {
    x: 45,
    y: 806,
    size: 15,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(`${settings.tagline}  |  Patient-Friendly Companion Explanation`, {
    x: 45,
    y: 787,
    size: 9,
    font,
    color: rgb(0.66, 0.84, 0.82),
  });

  y = 740;
  page.drawText(`${report.patientName} (${report.patientCode})`, {
    x: 45,
    y,
    size: 12,
    font: bold,
    color: rgb(0.125, 0.16, 0.156),
  });
  page.drawText(`Report: ${report.reportCode}  |  Date: ${report.reportDate}`, {
    x: 330,
    y,
    size: 9,
    font,
    color: rgb(0.39, 0.45, 0.44),
  });
  y -= 16;
  page.drawText(
    `Panel: ${report.reportTitle}  |  Review Status: ${
      report.reviewerName
        ? `Reviewed & Approved by ${report.reviewerName}`
        : report.status
    }`,
    {
      x: 45,
      y,
      size: 9,
      font,
      color: rgb(0.22, 0.56, 0.51),
    }
  );

  // Summary Box
  y -= 26;
  const summaryLines = wrapText(
    report.aiSummary || "Summary pending laboratory review.",
    86
  );
  const boxHeight = summaryLines.length * 13 + 30;
  page.drawRectangle({
    x: 45,
    y: y - boxHeight + 14,
    width: 505,
    height: boxHeight,
    color: rgb(0.9, 0.93, 0.92),
  });
  page.drawText("Your Report, Simplified", {
    x: 56,
    y: y - 4,
    size: 10.5,
    font: bold,
    color: rgb(0.07, 0.235, 0.25),
  });
  let sy = y - 20;
  for (const line of summaryLines) {
    page.drawText(line, {
      x: 56,
      y: sy,
      size: 9,
      font,
      color: rgb(0.125, 0.16, 0.156),
    });
    sy -= 13;
  }
  y -= boxHeight + 10;

  // Individual test explanations
  page.drawText("Understand Your Results", {
    x: 45,
    y,
    size: 11,
    font: bold,
    color: rgb(0.125, 0.16, 0.156),
  });
  y -= 18;

  for (const test of report.tests) {
    ensureSpace(105);
    const statusText = classificationLabel(test.classification);
    page.drawText(
      `${test.testName}: ${test.resultValue} ${test.unit}  (Ref: ${test.referenceRange.rawText || "N/A"}) — ${statusText}`,
      {
        x: 45,
        y,
        size: 9.5,
        font: bold,
        color: rgb(0.07, 0.235, 0.25),
      }
    );
    y -= 13;

    if (test.explanation) {
      const blocks = [
        `What it measures: ${test.explanation.whatItMeasures}`,
        `What your result means: ${test.explanation.whatValueMeans}`,
        `Discuss with your doctor: ${test.explanation.doctorDiscussion}`,
      ];
      for (const block of blocks) {
        for (const line of wrapText(block, 92)) {
          ensureSpace(16);
          page.drawText(line, {
            x: 52,
            y,
            size: 8.5,
            font,
            color: rgb(0.24, 0.29, 0.28),
          });
          y -= 11.5;
        }
      }
    }
    y -= 8;
  }

  ensureSpace(60);
  page.drawLine({
    start: { x: 45, y },
    end: { x: 550, y },
    thickness: 0.75,
    color: rgb(0.82, 0.85, 0.84),
  });
  y -= 14;
  page.drawText("Medical Disclaimer", {
    x: 45,
    y,
    size: 8.5,
    font: bold,
    color: rgb(0.39, 0.45, 0.44),
  });
  y -= 12;
  for (const line of wrapText(settings.medicalDisclaimer, 95)) {
    page.drawText(line, {
      x: 45,
      y,
      size: 7.5,
      font,
      color: rgb(0.39, 0.45, 0.44),
    });
    y -= 10;
  }

  return pdfDoc.save();
}
