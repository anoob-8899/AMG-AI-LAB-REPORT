import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { ExtractedTestResult, LabReport } from "@/types/lab";
import { classifyTestResult, parseReferenceRange } from "@/lib/reference-range";

const PANEL_TEMPLATES: Record<
  LabReport["category"],
  Array<{
    testName: string;
    testCode: string;
    resultValue: string;
    unit: string;
    refText: string;
    methodology: string;
    labFlag?: "H" | "L" | "NORMAL" | null;
  }>
> = {
  "Complete Blood Count": [
    { testName: "Hemoglobin (Hb)", testCode: "HGB", resultValue: "12.8", unit: "g/dL", refText: "13.0 - 17.0", methodology: "SLS-Hemoglobin", labFlag: "L" },
    { testName: "Total WBC Count", testCode: "WBC", resultValue: "7.4", unit: "×10³/µL", refText: "4.0 - 11.0", methodology: "Flow Cytometry", labFlag: "NORMAL" },
    { testName: "Platelet Count", testCode: "PLT", resultValue: "265", unit: "×10³/µL", refText: "150 - 410", methodology: "Impedance", labFlag: "NORMAL" },
    { testName: "Mean Corpuscular Volume (MCV)", testCode: "MCV", resultValue: "88.5", unit: "fL", refText: "80.0 - 100.0", methodology: "Calculated", labFlag: "NORMAL" },
  ],
  "Lipid Profile": [
    { testName: "Total Cholesterol", testCode: "TC", resultValue: "212", unit: "mg/dL", refText: "< 200", methodology: "CHOD-PAP", labFlag: "H" },
    { testName: "LDL Cholesterol (Direct)", testCode: "LDL", resultValue: "134", unit: "mg/dL", refText: "< 100", methodology: "Direct Enzymatic", labFlag: "H" },
    { testName: "HDL Cholesterol", testCode: "HDL", resultValue: "54", unit: "mg/dL", refText: "> 40", methodology: "Direct Enzymatic", labFlag: "NORMAL" },
    { testName: "Triglycerides", testCode: "TRIG", resultValue: "142", unit: "mg/dL", refText: "< 150", methodology: "GPO-PAP", labFlag: "NORMAL" },
  ],
  "Thyroid Profile": [
    { testName: "TSH (Ultrasensitive)", testCode: "TSH", resultValue: "4.95", unit: "µIU/mL", refText: "0.40 - 4.20", methodology: "CLIA", labFlag: "H" },
    { testName: "Free T4 (FT4)", testCode: "FT4", resultValue: "1.18", unit: "ng/dL", refText: "0.80 - 1.80", methodology: "CLIA", labFlag: "NORMAL" },
    { testName: "Free T3 (FT3)", testCode: "FT3", resultValue: "3.12", unit: "pg/mL", refText: "2.30 - 4.20", methodology: "CLIA", labFlag: "NORMAL" },
  ],
  "Liver Function Test": [
    { testName: "ALT (SGPT)", testCode: "ALT", resultValue: "44", unit: "U/L", refText: "7 - 35", methodology: "IFCC", labFlag: "H" },
    { testName: "AST (SGOT)", testCode: "AST", resultValue: "31", unit: "U/L", refText: "8 - 33", methodology: "IFCC", labFlag: "NORMAL" },
    { testName: "Total Bilirubin", testCode: "TBIL", resultValue: "0.9", unit: "mg/dL", refText: "0.2 - 1.2", methodology: "Diazo", labFlag: "NORMAL" },
  ],
  "Kidney Function Test": [
    { testName: "Serum Creatinine", testCode: "CREAT", resultValue: "1.12", unit: "mg/dL", refText: "0.70 - 1.30", methodology: "Enzymatic", labFlag: "NORMAL" },
    { testName: "Estimated GFR (eGFR)", testCode: "EGFR", resultValue: "74", unit: "mL/min/1.73m²", refText: ">= 60", methodology: "CKD-EPI 2021", labFlag: "NORMAL" },
    { testName: "Serum Potassium", testCode: "K", resultValue: "4.2", unit: "mmol/L", refText: "3.5 - 5.1", methodology: "ISE Indirect", labFlag: "NORMAL" },
  ],
  "Blood Glucose": [
    { testName: "HbA1c (Glycated Hemoglobin)", testCode: "HBA1C", resultValue: "6.1", unit: "%", refText: "< 5.7", methodology: "HPLC", labFlag: "H" },
    { testName: "Fasting Blood Glucose", testCode: "FBG", resultValue: "108", unit: "mg/dL", refText: "70 - 99", methodology: "Hexokinase", labFlag: "H" },
  ],
};

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const patientId = String(formData.get("patientId") || "pt-1");
    const patientName = String(formData.get("patientName") || "Demo Patient");
    const patientCode = String(formData.get("patientCode") || "AMG-PT-2099");
    const patientAge = Number(formData.get("patientAge") || 45);
    const patientSex = (String(formData.get("patientSex") || "Male") as
      | "Male"
      | "Female"
      | "Other");
    const category = (String(formData.get("category") || "Complete Blood Count") as LabReport["category"]);
    const isScanned = String(formData.get("isScanned") || "false") === "true";
    const uploadedBy = String(formData.get("uploadedBy") || "Laboratory Staff");

    let fileHash = `sha256:${crypto.randomBytes(8).toString("hex")}`;
    let fileName = `AMG_${category.replace(/\s+/g, "_")}_${Date.now()}.pdf`;

    if (file && file.size > 0) {
      if (file.size > 20 * 1024 * 1024) {
        return NextResponse.json({ error: "PDF exceeds 20 MB limit." }, { status: 400 });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      fileHash = `sha256:${crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16)}`;
      fileName = file.name;
    }

    const reportId = `rpt-${Date.now()}`;
    const reportCode = `AMG-RPT-${Math.floor(4100 + Math.random() * 899)}`;
    const template = PANEL_TEMPLATES[category] || PANEL_TEMPLATES["Complete Blood Count"];

    const tests: ExtractedTestResult[] = template.map((item, idx) => {
      const refSpec = parseReferenceRange(item.refText, item.unit);
      const classification = classifyTestResult({
        resultValue: item.resultValue,
        referenceRange: refSpec,
        labFlag: item.labFlag ?? null,
      });
      const lowConf = isScanned && idx === 1;
      const numeric = Number(item.resultValue);

      return {
        id: `${reportId}-t-${idx + 1}`,
        reportId,
        category,
        testName: item.testName,
        testCode: item.testCode,
        methodology: item.methodology,
        resultValue: item.resultValue,
        numericValue: Number.isNaN(numeric) ? undefined : numeric,
        unit: item.unit,
        referenceRange: refSpec,
        labFlag: item.labFlag ?? null,
        extractionConfidence: lowConf ? 0.74 : isScanned ? 0.91 : 0.98,
        needsVerification: lowConf || isScanned,
        verifiedByStaff: !lowConf && !isScanned,
        classification,
      };
    });

    const now = new Date();
    const queueTime = `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;

    const report: LabReport = {
      id: reportId,
      reportCode,
      patientId,
      patientName,
      patientCode,
      patientAge,
      patientSex,
      category,
      reportTitle: `${category} Report`,
      reportDate: now.toISOString().slice(0, 10),
      queueTime,
      status: isScanned ? "Verification Required" : "Verified",
      originalFileName: fileName,
      fileHash,
      isScannedPdf: isScanned,
      extractionMethod: isScanned ? "ocr" : "pdf-text",
      overallExtractionConfidence: isScanned ? 0.85 : 0.98,
      laboratoryNotes:
        "Original laboratory PDF archived separately without modification.",
      tests,
      latestUpdateTitle: isScanned
        ? "OCR extraction verification required"
        : "Extraction completed",
      latestUpdateDetail: isScanned
        ? "Low-confidence OCR fields flagged for staff verification"
        : "Ready to generate AI explanation",
      auditLog: [
        {
          id: `aud-${Date.now()}`,
          reportId,
          timestamp: now.toISOString(),
          actorName: uploadedBy,
          actorRole: "laboratory_staff",
          action: "Report Uploaded & Extracted",
          details: `Stored ${fileName} (${fileHash}) and extracted ${tests.length} markers.`,
        },
      ],
      isDemoData: true,
    };

    return NextResponse.json({ report });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Extraction error" },
      { status: 500 }
    );
  }
}
