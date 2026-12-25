import { ReferenceRangeSpec, ResultClassification } from "@/types/lab";

/**
 * Deterministic reference-range classifier.
 *
 * Medical safety rule:
 * Numerical classifications are ALWAYS computed by deterministic application logic,
 * NEVER delegated to an LLM. Laboratory-provided critical flags are strictly preserved
 * and cannot be downgraded or overridden.
 */
export function parseReferenceRange(rawText: string, unit?: string): ReferenceRangeSpec {
  const cleaned = rawText.trim();
  if (!cleaned) {
    return { rawText: "", comparator: "ambiguous", unit };
  }

  // Standard range: "13.0 - 17.0" or "13.0–17.0" or "70 to 99"
  const rangeMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const min = parseFloat(rangeMatch[1]);
    const max = parseFloat(rangeMatch[2]);
    if (!Number.isNaN(min) && !Number.isNaN(max) && min <= max) {
      return { rawText: cleaned, min, max, comparator: "range", unit };
    }
  }

  // Upper bound: "< 200" or "<= 100" or "≤ 5.7"
  const ltMatch = cleaned.match(/^(<=|≤|<)\s*(-?\d+(?:\.\d+)?)/);
  if (ltMatch) {
    const max = parseFloat(ltMatch[2]);
    const comparator = ltMatch[1] === "<" ? "lt" : "lte";
    if (!Number.isNaN(max)) {
      return { rawText: cleaned, max, comparator, unit };
    }
  }

  // Lower bound: "> 40" or ">= 60" or "≥ 60"
  const gtMatch = cleaned.match(/^(>=|≥|>)\s*(-?\d+(?:\.\d+)?)/);
  if (gtMatch) {
    const min = parseFloat(gtMatch[2]);
    const comparator = gtMatch[1] === ">" ? "gt" : "gte";
    if (!Number.isNaN(min)) {
      return { rawText: cleaned, min, comparator, unit };
    }
  }

  // Qualitative values
  if (/^(negative|non-reactive|absent|normal|clear|not detected)$/i.test(cleaned)) {
    return { rawText: cleaned, comparator: "qualitative", unit };
  }

  return { rawText: cleaned, comparator: "ambiguous", unit };
}

export function classifyTestResult(params: {
  resultValue: string;
  referenceRange: ReferenceRangeSpec;
  labFlag?: "H" | "L" | "CRITICAL" | "ABNORMAL" | "NORMAL" | null;
}): ResultClassification {
  const { resultValue, referenceRange, labFlag } = params;

  // Never override laboratory-provided CRITICAL flags
  if (labFlag === "CRITICAL") {
    return "critical_urgent";
  }

  const numeric = Number(resultValue.replace(/,/g, "").trim());
  const isNumeric = resultValue.trim() !== "" && !Number.isNaN(numeric);

  if (!isNumeric) {
    // Qualitative comparison only when unambiguous
    if (referenceRange.comparator === "qualitative") {
      if (resultValue.trim().toLowerCase() === referenceRange.rawText.trim().toLowerCase()) {
        return "within_range";
      }
      return "unclassified";
    }
    return "unclassified";
  }

  switch (referenceRange.comparator) {
    case "range": {
      if (referenceRange.min === undefined || referenceRange.max === undefined) {
        return "unclassified";
      }
      if (numeric < referenceRange.min) return "below_range";
      if (numeric > referenceRange.max) return "above_range";
      return "within_range";
    }
    case "lt": {
      if (referenceRange.max === undefined) return "unclassified";
      return numeric < referenceRange.max ? "within_range" : "above_range";
    }
    case "lte": {
      if (referenceRange.max === undefined) return "unclassified";
      return numeric <= referenceRange.max ? "within_range" : "above_range";
    }
    case "gt": {
      if (referenceRange.min === undefined) return "unclassified";
      return numeric > referenceRange.min ? "within_range" : "below_range";
    }
    case "gte": {
      if (referenceRange.min === undefined) return "unclassified";
      return numeric >= referenceRange.min ? "within_range" : "below_range";
    }
    default:
      return "unclassified";
  }
}

export function classificationLabel(c: ResultClassification): string {
  switch (c) {
    case "within_range":
      return "Within range";
    case "above_range":
      return "Above range";
    case "below_range":
      return "Below range";
    case "critical_urgent":
      return "Urgent — Lab Flagged";
    case "unclassified":
      return "Cannot be auto-classified";
  }
}

export function getReportProgressPercent(status: string): number {
  const map: Record<string, number> = {
    Uploaded: 15,
    Extracting: 25,
    "Verification Required": 40,
    Verified: 55,
    "Generating Explanation": 65,
    "Awaiting Review": 75,
    Approved: 85,
    "Ready to Send": 90,
    Sent: 95,
    Delivered: 98,
    Viewed: 100,
  };
  return map[status] ?? 20;
}
