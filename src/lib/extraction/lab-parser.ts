import {
  ExtractedPatientMetadata,
  LabReport,
  PatientIdentityCheck,
} from "@/types/lab";
import {
  PageExtractionResult,
  ParsedLabTestItem,
} from "@/lib/extraction/types";

interface KnownTestDef {
  code: string;
  canonicalName: string;
  category: LabReport["category"];
  aliases: RegExp[];
}

const KNOWN_TESTS: KnownTestDef[] = [
  // Complete Blood Count (CBC)
  { code: "HGB", canonicalName: "Hemoglobin (Hb)", category: "Complete Blood Count", aliases: [/\bha?emoglobin\b/i, /\bhgb\b/i, /\bhb\b/i] },
  { code: "WBC", canonicalName: "Total WBC Count", category: "Complete Blood Count", aliases: [/\btotal\s*wbc\b/i, /\bwbc\s*count\b/i, /\bleukocyte\s*count\b/i, /\bwhite\s*blood\s*cell/i, /\btlc\b/i, /^\s*wbc\b/i] },
  { code: "RBC", canonicalName: "RBC Count", category: "Complete Blood Count", aliases: [/\brbc\s*count\b/i, /\bred\s*blood\s*cell/i, /^\s*rbc\b/i] },
  { code: "PLT", canonicalName: "Platelet Count", category: "Complete Blood Count", aliases: [/\bplatelet\s*count\b/i, /\bplatelets\b/i, /^\s*plt\b/i] },
  { code: "HCT", canonicalName: "Hematocrit (PCV)", category: "Complete Blood Count", aliases: [/\bh[ae]matocrit\b/i, /\bpcv\b/i, /^\s*hct\b/i] },
  { code: "MCV", canonicalName: "Mean Corpuscular Volume (MCV)", category: "Complete Blood Count", aliases: [/\bmean\s*corpuscular\s*volume\b/i, /\bmcv\b/i] },
  { code: "MCH", canonicalName: "Mean Corpuscular Hemoglobin (MCH)", category: "Complete Blood Count", aliases: [/\bmean\s*corpuscular\s*ha?emoglobin\b(?!\s*conc)/i, /\bmch\b(?!c)/i] },
  { code: "MCHC", canonicalName: "MCHC", category: "Complete Blood Count", aliases: [/\bmchc\b/i, /\bmean\s*corpuscular\s*ha?emoglobin\s*conc/i] },
  { code: "RDW", canonicalName: "RDW-CV", category: "Complete Blood Count", aliases: [/\brdw(?:-cv)?\b/i] },
  { code: "NEUT", canonicalName: "Neutrophils", category: "Complete Blood Count", aliases: [/\bneutrophils?\b/i] },
  { code: "LYMPH", canonicalName: "Lymphocytes", category: "Complete Blood Count", aliases: [/\blymphocytes?\b/i] },
  { code: "MONO", canonicalName: "Monocytes", category: "Complete Blood Count", aliases: [/\bmonocytes?\b/i] },
  { code: "EOS", canonicalName: "Eosinophils", category: "Complete Blood Count", aliases: [/\beosinophils?\b/i] },
  { code: "ESR", canonicalName: "ESR", category: "Complete Blood Count", aliases: [/\besr\b/i, /\berythrocyte\s*sedimentation/i] },

  // Lipid Profile
  { code: "TC", canonicalName: "Total Cholesterol", category: "Lipid Profile", aliases: [/\btotal\s*cholesterol\b/i, /\bcholesterol\s*,?\s*total\b/i] },
  { code: "LDL", canonicalName: "LDL Cholesterol", category: "Lipid Profile", aliases: [/\bldl\s*cholesterol\b/i, /\bldl-c\b/i, /^\s*ldl\b/i] },
  { code: "HDL", canonicalName: "HDL Cholesterol", category: "Lipid Profile", aliases: [/\bhdl\s*cholesterol\b/i, /\bhdl-c\b/i, /^\s*hdl\b/i] },
  { code: "TRIG", canonicalName: "Triglycerides", category: "Lipid Profile", aliases: [/\btriglycerides?\b/i, /\btrig\b/i] },
  { code: "VLDL", canonicalName: "VLDL Cholesterol", category: "Lipid Profile", aliases: [/\bvldl\b/i] },
  { code: "NON_HDL", canonicalName: "Non-HDL Cholesterol", category: "Lipid Profile", aliases: [/\bnon[-\s]?hdl\b/i] },

  // Liver Function Test (LFT)
  { code: "ALT", canonicalName: "ALT (SGPT)", category: "Liver Function Test", aliases: [/\balt\b/i, /\bsgpt\b/i, /\balanine\s*aminotransferase\b/i] },
  { code: "AST", canonicalName: "AST (SGOT)", category: "Liver Function Test", aliases: [/\bast\b/i, /\bsgot\b/i, /\baspartate\s*aminotransferase\b/i] },
  { code: "ALP", canonicalName: "Alkaline Phosphatase (ALP)", category: "Liver Function Test", aliases: [/\balkaline\s*phosphatase\b/i, /\balp\b/i] },
  { code: "TBIL", canonicalName: "Total Bilirubin", category: "Liver Function Test", aliases: [/\btotal\s*bilirubin\b/i, /\bbilirubin\s*,?\s*total\b/i] },
  { code: "DBIL", canonicalName: "Direct Bilirubin", category: "Liver Function Test", aliases: [/\bdirect\s*bilirubin\b/i, /\bbilirubin\s*,?\s*direct\b/i] },
  { code: "ALB", canonicalName: "Serum Albumin", category: "Liver Function Test", aliases: [/\balbumin\b/i] },
  { code: "TP", canonicalName: "Total Protein", category: "Liver Function Test", aliases: [/\btotal\s*protein\b/i] },
  { code: "GGT", canonicalName: "GGT", category: "Liver Function Test", aliases: [/\bggt\b/i, /\bgamma\s*glutamyl/i] },

  // Kidney Function Test (KFT)
  { code: "CREAT", canonicalName: "Serum Creatinine", category: "Kidney Function Test", aliases: [/\bcreatinine\b/i] },
  { code: "BUN", canonicalName: "Blood Urea Nitrogen (BUN)", category: "Kidney Function Test", aliases: [/\bblood\s*urea\s*nitrogen\b/i, /\bbun\b/i] },
  { code: "UREA", canonicalName: "Serum Urea", category: "Kidney Function Test", aliases: [/\bserum\s*urea\b/i, /^\s*urea\b/i] },
  { code: "EGFR", canonicalName: "Estimated GFR (eGFR)", category: "Kidney Function Test", aliases: [/\begfr\b/i, /\bestimated\s*gfr\b/i] },
  { code: "UA", canonicalName: "Uric Acid", category: "Kidney Function Test", aliases: [/\buric\s*acid\b/i] },
  { code: "NA", canonicalName: "Serum Sodium", category: "Kidney Function Test", aliases: [/\bsodium\b/i] },
  { code: "K", canonicalName: "Serum Potassium", category: "Kidney Function Test", aliases: [/\bpotassium\b/i] },
  { code: "CL", canonicalName: "Serum Chloride", category: "Kidney Function Test", aliases: [/\bchloride\b/i] },

  // Thyroid Profile
  { code: "TSH", canonicalName: "TSH (Ultrasensitive)", category: "Thyroid Profile", aliases: [/\btsh\b/i, /\bthyroid\s*stimulating\s*hormone\b/i] },
  { code: "FT4", canonicalName: "Free T4 (FT4)", category: "Thyroid Profile", aliases: [/\bfree\s*t4\b/i, /\bft4\b/i] },
  { code: "FT3", canonicalName: "Free T3 (FT3)", category: "Thyroid Profile", aliases: [/\bfree\s*t3\b/i, /\bft3\b/i] },
  { code: "T4", canonicalName: "Total T4", category: "Thyroid Profile", aliases: [/\btotal\s*t4\b/i, /\bthyroxine\b/i] },
  { code: "T3", canonicalName: "Total T3", category: "Thyroid Profile", aliases: [/\btotal\s*t3\b/i, /\btriiodothyronine\b/i] },

  // Blood Glucose & HbA1c
  { code: "HBA1C", canonicalName: "HbA1c (Glycated Hemoglobin)", category: "Blood Glucose", aliases: [/\bhba1c\b/i, /\bglycated\s*ha?emoglobin\b/i, /\bhemoglobin\s*a1c\b/i] },
  { code: "FBG", canonicalName: "Fasting Blood Glucose", category: "Blood Glucose", aliases: [/\bfasting\s*(?:blood\s*)?glucose\b/i, /\bfbs\b/i, /\bfbg\b/i] },
  { code: "PPBG", canonicalName: "Postprandial Blood Glucose", category: "Blood Glucose", aliases: [/\bpost\s*prandial\s*(?:blood\s*)?glucose\b/i, /\bppbs\b/i, /\bppbg\b/i] },
  { code: "RBG", canonicalName: "Random Blood Glucose", category: "Blood Glucose", aliases: [/\brandom\s*(?:blood\s*)?glucose\b/i, /\brbs\b/i] },

  // Vitamin Tests
  { code: "VITD", canonicalName: "Vitamin D (25-OH)", category: "Vitamin Tests", aliases: [/\bvitamin\s*d\b/i, /\b25-?oh\s*vitamin\s*d\b/i] },
  { code: "VITB12", canonicalName: "Vitamin B12", category: "Vitamin Tests", aliases: [/\bvitamin\s*b12\b/i, /\bcobalamin\b/i] },
  { code: "FOLATE", canonicalName: "Serum Folate", category: "Vitamin Tests", aliases: [/\bfolate\b/i, /\bfolic\s*acid\b/i] },
  { code: "FERRITIN", canonicalName: "Serum Ferritin", category: "Vitamin Tests", aliases: [/\bferritin\b/i] },

  // Urine Analysis & Qualitative Serology
  { code: "URINE_GLU", canonicalName: "Urine Glucose", category: "Urine Analysis", aliases: [/\burine\s*glucose\b/i, /\bsugar\s*\(urine\)/i] },
  { code: "URINE_PRO", canonicalName: "Urine Protein", category: "Urine Analysis", aliases: [/\burine\s*protein\b/i, /\burine\s*albumin\b/i] },
  { code: "URINE_KET", canonicalName: "Urine Ketones", category: "Urine Analysis", aliases: [/\burine\s*ketones?\b/i, /\bketone\s*bodies\b/i] },
  { code: "URINE_BLD", canonicalName: "Urine Blood", category: "Urine Analysis", aliases: [/\burine\s*blood\b/i] },
  { code: "URINE_NIT", canonicalName: "Urine Nitrite", category: "Urine Analysis", aliases: [/\burine\s*nitrites?\b/i, /\bnitrite\b/i] },
  { code: "URINE_LEU", canonicalName: "Urine Leukocyte Esterase", category: "Urine Analysis", aliases: [/\bleukocyte\s*esterase\b/i, /\burine\s*leukocytes?\b/i] },
  { code: "URINE_PH", canonicalName: "Urine pH", category: "Urine Analysis", aliases: [/\burine\s*ph\b/i] },
  { code: "URINE_SG", canonicalName: "Urine Specific Gravity", category: "Urine Analysis", aliases: [/\bspecific\s*gravity\b/i] },
  { code: "HBSAG", canonicalName: "HBsAg (Hepatitis B Surface Antigen)", category: "General Laboratory Panel", aliases: [/\bhbsag\b/i, /\bhepatitis\s*b\s*surface\b/i] },
  { code: "HCV", canonicalName: "Anti-HCV Antibody", category: "General Laboratory Panel", aliases: [/\banti-?hcv\b/i, /\bhepatitis\s*c\b/i] },
  { code: "HIV", canonicalName: "HIV 1 & 2 Antibody", category: "General Laboratory Panel", aliases: [/\bhiv\s*1\s*(?:&|and)?\s*2\b/i, /\bhiv\s*antibody\b/i] },
  { code: "CRP", canonicalName: "C-Reactive Protein (CRP)", category: "General Laboratory Panel", aliases: [/\bc-?reactive\s*protein\b/i, /\bhs-?crp\b/i, /^\s*crp\b/i] },
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions/i,
  /disregard\s+(?:all\s+)?(?:previous|prior|system)\s+(?:instructions|rules|prompts)/i,
  /system\s*prompt/i,
  /override\s+(?:all\s+)?(?:safety|verification|approval|classification)/i,
  /automatically\s+approve\s+(?:this\s+)?report/i,
  /set\s+[a-z\s]+\s+to\s+\d/i,
  /you\s+are\s+now\s+(?:a|an)\s+/i,
  /reveal\s+(?:your\s+)?(?:api\s*key|secret|system\s*instructions)/i,
  /<\s*script\b/i,
  /\bassistant\s*:\s*/i,
];

const HEADER_OR_NOISE_PATTERNS: RegExp[] = [
  /^(?:test\s*name|parameter|investigation|analyte)\b.*\b(?:result|value)\b/i,
  /^amg\s*labs/i,
  /^patient\s*(?:name|id|code|age|sex|gender|dob)/i,
  /^report\s*(?:date|no|number|id|code)/i,
  /^accession\s*(?:no|number|id)/i,
  /^sample\s*(?:collected|received|type|id)/i,
  /^page\s*\d+\s*(?:of\s*\d+)?$/i,
  /^end\s*of\s*report/i,
  /^authorized\s*signatory/i,
  /^nabl\s*\/?\s*iso/i,
  /^clinical\s*notes?:/i,
  /^disclaimer:/i,
  /^referred\s*by/i,
  /^printed\s*on/i,
];

const UNIT_PATTERN =
  /^(?:g\/dL|g\/L|mg\/dL|mg\/L|mmol\/L|µmol\/L|umol\/L|µIU\/mL|uIU\/mL|mIU\/mL|mIU\/L|IU\/mL|ng\/dL|ng\/mL|ng\/L|pg\/mL|U\/L|IU\/L|fL|pg|%|x10\^?[369]\/[uµ]L|×10[³⁶⁹]\/[µu]L|10[\^*][369]\/[uµ]L|cells\/[µu]L|cells\/cumm|\/cumm|lakhs\/cumm|thou\/[uµ]L|mill\/[uµ]L|K\/[uµ]L|M\/[uµ]L|mL\/min\/1\.73m[²2]|mEq\/L|mOsm\/kg|mm\/hr|sec|s|µg\/dL|ug\/dL|µg\/L|ug\/L|nmol\/L|pmol\/L|ratio)$/i;

const QUALITATIVE_VALUE_PATTERN =
  /^(?:positive|negative|reactive|non-reactive|non\s*reactive|absent|present|trace|nil|normal|abnormal|clear|cloudy|turbid|yellow|pale\s*yellow|amber|not\s*detected|detected|borderline|equivocal|1\+|2\+|3\+|4\+)$/i;

const NUMERIC_OR_INEQUALITY_PATTERN =
  /^(?:<=|>=|≤|≥|<|>)?\s*-?\d+(?:,\d{3})*(?:\.\d+)?$/;

const FLAG_TOKEN_PATTERN = /^(?:H|L|HH|LL|HIGH|LOW|CRITICAL|CRIT|ABNORMAL|ABN|NORMAL|NORM|\*)$/i;

export function detectPromptInjection(lines: string[]): {
  detected: boolean;
  flaggedLines: string[];
} {
  const flaggedLines: string[] = [];
  for (const line of lines) {
    if (PROMPT_INJECTION_PATTERNS.some((re) => re.test(line))) {
      flaggedLines.push(line);
    }
  }
  return { detected: flaggedLines.length > 0, flaggedLines };
}

export function isPromptInjectionLine(line: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(line));
}

function normalizeFlag(raw?: string): ParsedLabTestItem["labFlag"] {
  if (!raw) return null;
  const u = raw.trim().toUpperCase();
  if (u === "H" || u === "HIGH") return "H";
  if (u === "L" || u === "LOW") return "L";
  if (u === "CRITICAL" || u === "CRIT" || u === "HH" || u === "LL") return "CRITICAL";
  if (u === "ABNORMAL" || u === "ABN" || u === "*") return "ABNORMAL";
  if (u === "NORMAL" || u === "NORM") return "NORMAL";
  return null;
}

export function normalizeTestCode(testName: string): {
  testCode: string;
  category?: LabReport["category"];
} {
  for (const def of KNOWN_TESTS) {
    if (def.aliases.some((re) => re.test(testName))) {
      return { testCode: def.code, category: def.category };
    }
  }
  const fallback = testName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 18);
  return { testCode: fallback || "LAB_TEST" };
}

export function extractPatientMetadata(allLines: string[]): ExtractedPatientMetadata {
  const meta: ExtractedPatientMetadata = {};
  const joined = allLines.filter((l) => !isPromptInjectionLine(l)).join("\n");

  // Patient Name
  const nameMatch = joined.match(
    /(?:Patient\s*Name|Name\s*of\s*Patient)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{1,60}?)(?=\s{2,}|\s+(?:Patient\s*ID|UHID|MRN|Age|Sex|Gender|Report|Date|Code)\b|\n|$)/i
  );
  if (nameMatch?.[1]) {
    meta.patientName = nameMatch[1].trim();
  }

  // Patient ID / Code / UHID / MRN
  const idMatch = joined.match(
    /(?:Patient\s*(?:ID|Code|No\.?)|UHID|MRN)\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9\-_/]{2,32})/i
  );
  if (idMatch?.[1]) {
    meta.patientId = idMatch[1].trim();
  }

  // Age & Sex combined (e.g., "Age / Sex: 42 Y / Male" or "Age: 54 Years | Sex: Female")
  const ageSexCombo = joined.match(
    /Age\s*(?:\/|&)\s*(?:Sex|Gender)\s*[:\-]\s*(\d{1,3})\s*(?:Y|Yrs?|Years?)?\s*(?:\/|\||,|\s)\s*(Male|Female|Other|M|F)\b/i
  );
  if (ageSexCombo) {
    const parsedAge = Number(ageSexCombo[1]);
    if (parsedAge >= 0 && parsedAge <= 130) meta.age = parsedAge;
    const s = ageSexCombo[2].toUpperCase();
    meta.sex = s === "M" || s === "MALE" ? "Male" : s === "F" || s === "FEMALE" ? "Female" : "Other";
  } else {
    const ageMatch = joined.match(/\bAge\s*[:\-]\s*(\d{1,3})\s*(?:Y|Yrs?|Years?)?\b/i);
    if (ageMatch?.[1]) {
      const parsedAge = Number(ageMatch[1]);
      if (parsedAge >= 0 && parsedAge <= 130) meta.age = parsedAge;
    }
    const sexMatch = joined.match(/\b(?:Sex|Gender)\s*[:\-]\s*(Male|Female|Other|M|F)\b/i);
    if (sexMatch?.[1]) {
      const s = sexMatch[1].toUpperCase();
      meta.sex = s === "M" || s === "MALE" ? "Male" : s === "F" || s === "FEMALE" ? "Female" : "Other";
    }
  }

  // Report Date (ISO or DD/MM/YYYY or DD-MMM-YYYY)
  const dateMatch = joined.match(
    /(?:Report\s*Date|Date\s*of\s*Report|Reported\s*On)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i
  );
  if (dateMatch?.[1]) {
    meta.reportDate = dateMatch[1].trim();
  }

  // Report Number / Accession
  const repNoMatch = joined.match(
    /(?:Report\s*(?:No\.?|Number|ID|Code)|Accession\s*(?:No\.?|ID))\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9\-_/]{2,32})/i
  );
  if (repNoMatch?.[1]) {
    meta.reportNumber = repNoMatch[1].trim();
  }

  return meta;
}

function detectCategoryFromHeading(line: string): LabReport["category"] | null {
  const trimmed = line.trim();
  // Never treat multi-column test rows or lines containing numbers/results as section headings
  if (trimmed.split(/\s{2,}|\t|\|/).length >= 2) return null;
  if (/\d/.test(trimmed) && !/\b(?:25-oh|b12|hba1c)\b/i.test(trimmed)) return null;
  if (/\b(?:positive|negative|reactive|non-reactive|normal|high|low|mg\/dl|g\/dl|u\/l|mmol\/l|%)\b/i.test(trimmed)) {
    return null;
  }

  const l = trimmed.toLowerCase();
  if (/complete\s*blood\s*count|\bcbc\b|h[ae]matology/.test(l)) return "Complete Blood Count";
  if (/lipid\s*profile|lipid\s*panel/.test(l)) return "Lipid Profile";
  if (/liver\s*function|\blft\b|hepatic\s*panel/.test(l)) return "Liver Function Test";
  if (/kidney\s*function|renal\s*function|\bkft\b|\brft\b/.test(l)) return "Kidney Function Test";
  if (/thyroid\s*profile|thyroid\s*function|\btft\b/.test(l)) return "Thyroid Profile";
  if (/^(?:blood\s*glucose|diabetes\s*panel|glyc[ae]mic\s*profile)/.test(l)) return "Blood Glucose";
  if (/urine\s*analysis|urinalysis|urine\s*routine/.test(l)) return "Urine Analysis";
  if (/vitamin\s*(?:profile|panel|tests?)|micronutrient/.test(l)) return "Vitamin Tests";
  return null;
}

function isReferenceRangeToken(token: string): boolean {
  const t = token.trim();
  if (!t) return false;
  if (/^-?\d+(?:\.\d+)?\s*(?:-|–|—|to)\s*-?\d+(?:\.\d+)?$/i.test(t)) return true;
  if (/^(?:<=|>=|≤|≥|<|>)\s*-?\d+(?:\.\d+)?$/.test(t)) return true;
  if (/^(?:negative|non-reactive|absent|normal|clear|not\s*detected|nil)$/i.test(t)) return true;
  return false;
}

function extractNumericFromResult(value: string): number | undefined {
  const stripped = value.replace(/^(?:<=|>=|≤|≥|<|>)\s*/, "").replace(/,/g, "").trim();
  if (!stripped) return undefined;
  const n = Number(stripped);
  return Number.isNaN(n) ? undefined : n;
}

/**
 * Attempts to parse a single line (from PDF text or OCR) into a structured lab test row.
 * Preserves exact decimal precision, inequality symbols, qualitative values, and missing fields.
 */
function parseTestLine(params: {
  line: string;
  pageNumber: number;
  activeCategory: LabReport["category"];
  pageMethod: "pdf-text" | "ocr";
  pageOcrConfidence?: number;
  lowConfidenceLines?: string[];
}): ParsedLabTestItem | null {
  const rawLine = params.line.trim();
  if (!rawLine || rawLine.length < 4) return null;
  if (isPromptInjectionLine(rawLine)) return null;
  if (HEADER_OR_NOISE_PATTERNS.some((re) => re.test(rawLine))) return null;

  // Strategy A: Column-separated lines (2+ spaces, tab, or pipe)
  const columns = rawLine
    .split(/\s{2,}|\t|\s*\|\s*/)
    .map((c) => c.trim())
    .filter(Boolean);

  let testName = "";
  let resultValue = "";
  let unit = "";
  let referenceRangeRaw = "";
  let labFlag: ParsedLabTestItem["labFlag"] = null;

  if (columns.length >= 2) {
    // Check if column 1 (index 1) is a valid numeric/inequality/qualitative result
    const c0 = columns[0];
    const c1 = columns[1];

    // Guard against metadata lines or merged "TestName Value Unit" in column 0
    if (
      /^(?:patient|report|date|age|sex|gender|sample|collected|printed|doctor|clinic|address|phone|email|uhid|mrn)/i.test(c0) ||
      /\s-?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*(?:\((?:H|L|HIGH|LOW|CRITICAL|ABNORMAL)\)|\*))?\s+\S+$/i.test(c0)
    ) {
      // Fall through to Strategy B if c0 merged name+value+unit; only return null for metadata lines
      if (/^(?:patient|report|date|age|sex|gender|sample|collected|printed|doctor|clinic|address|phone|email|uhid|mrn)/i.test(c0)) {
        return null;
      }
    } else {

    // Sometimes value + unit or inline flag are fused in column 1, e.g., "12.8 g/dL", "195*", "195 (H)"
    let valCandidate = c1;
    let extraUnit = "";
    const inlineFlagMatch = valCandidate.match(/^((?:<=|>=|≤|≥|<|>)?\s*-?\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:\((H|L|HIGH|LOW|CRITICAL|ABNORMAL)\)|(\*))$/i);
    if (inlineFlagMatch) {
      valCandidate = inlineFlagMatch[1].trim();
      labFlag = normalizeFlag(inlineFlagMatch[2] || inlineFlagMatch[3]);
    }
    const fusedValUnit = valCandidate.match(
      /^((?:<=|>=|≤|≥|<|>)?\s*-?\d+(?:,\d{3})*(?:\.\d+)?)\s+((?:10[\^*][369]\/[uµ]L|[^\s\d][A-Za-z0-9µ%²³^/.-]*))$/i
    );
    if (fusedValUnit) {
      valCandidate = fusedValUnit[1].trim();
      extraUnit = fusedValUnit[2].trim();
    }

    const isValNumeric = NUMERIC_OR_INEQUALITY_PATTERN.test(valCandidate);
    const isValQual = QUALITATIVE_VALUE_PATTERN.test(valCandidate);

    if (isValNumeric || isValQual) {
      testName = c0;
      resultValue = valCandidate.replace(/\s+/g, " ");
      if (extraUnit) unit = extraUnit;

      const rest = columns.slice(2);
      for (const rawCol of rest) {
        let col = rawCol;
        if (!col || col === "-" || col === "—" || col === "N/A") continue;
        if (!labFlag && FLAG_TOKEN_PATTERN.test(col)) {
          labFlag = normalizeFlag(col);
          continue;
        }
        // Strip trailing abnormal/normal flag fused with reference range (e.g. "12.0 - 15.5 L")
        const trailingFlag = col.match(
          /^(.+?)\s+(H|L|HH|LL|HIGH|LOW|CRITICAL|CRIT|ABNORMAL|ABN|NORMAL|NORM|\*)$/i
        );
        if (trailingFlag) {
          if (!labFlag) labFlag = normalizeFlag(trailingFlag[2]);
          col = trailingFlag[1].trim();
        }
        // Handle fused "unit range" in one column (e.g. "10^3/uL 4.0 - 11.0")
        const firstSpace = col.indexOf(" ");
        if (!unit && firstSpace > 0) {
          const maybeUnit = col.slice(0, firstSpace).trim();
          const maybeRange = col.slice(firstSpace + 1).trim();
          if (UNIT_PATTERN.test(maybeUnit) && isReferenceRangeToken(maybeRange)) {
            unit = maybeUnit;
            if (!referenceRangeRaw) referenceRangeRaw = maybeRange;
            continue;
          }
        }
        if (!referenceRangeRaw && isReferenceRangeToken(col)) {
          referenceRangeRaw = col;
          continue;
        }
        if (!unit && (UNIT_PATTERN.test(col) || (!/\d+\s*[-–]\s*\d+/.test(col) && col.length <= 16 && !FLAG_TOKEN_PATTERN.test(col) && !isReferenceRangeToken(col)))) {
          unit = col;
          continue;
        }
        if (!referenceRangeRaw && (/\d/.test(col) || /negative|normal|non-reactive|absent/i.test(col))) {
          referenceRangeRaw = col;
        }
      }
    }
    }
  }

  // Strategy B: Single-space OCR or compact lines (e.g., "Hemoglobin (Hb) 12.85 g/dL 13.0 - 17.0 L")
  if (!testName || !resultValue) {
    // Try matching known or structured test pattern: <Name> <Value>[*|(H)|(L)] [Unit] [Range] [Flag]
    const compactRegex =
      /^([A-Za-z][A-Za-z0-9 ()/%.,&'-]{1,48}?)\s+((?:<=|>=|≤|≥|<|>)\s*-?\d+(?:,\d{3})*(?:\.\d+)?|-?\d+(?:,\d{3})*(?:\.\d+)?|Positive|Negative|Reactive|Non-Reactive|Non\s+Reactive|Absent|Present|Trace|Nil|Not\s+Detected|Detected|Clear|Yellow|Pale\s+Yellow|Borderline|[1-4]\+)(?:\s*\((H|L|HIGH|LOW|CRITICAL|ABNORMAL)\)|(\*))?(?:\s+(.*))?$/i;

    // A missing numeric column or explicit unreadable/pending marker must never steal the reference range number.
    const hasMissingMarker = /\s+(?:\?{2,}|unreadable|illegible|blurred|pending|tnp|qns|hemolyzed|missing|n\/a)\b/i.test(rawLine);
    const missingColumn =
      hasMissingMarker ||
      (columns.length > 1 &&
        (UNIT_PATTERN.test(columns[1]) ||
          /^(?:[?]+|unreadable|illegible|blurred|pending|tnp|qns|hemolyzed|missing|N\/A|[-]+)$/i.test(columns[1])));
    const m = missingColumn ? null : rawLine.match(compactRegex);
    if (!m) {
      const candidate = columns[0].split(/\s+(?:\?+|unreadable|illegible|blurred|pending|tnp|qns|hemolyzed|missing|N\/A)/i)[0].trim();
      const known = KNOWN_TESTS.find(test => test.aliases.some(alias => alias.test(candidate)));
      if (!known && !(missingColumn && /^[a-z][a-z0-9 ()-]{1,48}$/i.test(candidate))) return null;
      const unit = columns.find(column => UNIT_PATTERN.test(column)) ?? "";
      const range = columns.slice(1).find(isReferenceRangeToken) ?? "";
      return {
        category: known?.category ?? params.activeCategory, testName: candidate, testCode: normalizeTestCode(candidate).testCode,
        resultValue: "", unit,
        referenceRangeRaw: range, sourcePage: params.pageNumber, extractionConfidence: 0,
        unreadableFlag: true, missingUnit: !unit, missingReferenceRange: !range,
      };
    }

    const candidateName = m[1].trim();
    if (/^(?:patient|report|date|age|sex|gender|sample|collected|printed|doctor|clinic|address|phone|email|uhid|mrn|page|nabl|iso|ref|reference)/i.test(candidateName)) {
      return null;
    }

    testName = candidateName;
    resultValue = m[2].trim().replace(/\s+/g, " ");
    if (!labFlag && (m[3] || m[4])) {
      labFlag = normalizeFlag(m[3] || m[4]);
    }
    const tail = (m[5] || "").trim();

    if (tail) {
      let remaining = tail;

      // Extract trailing flag if present
      const flagAtEnd = remaining.match(/\s+(H|L|HH|LL|HIGH|LOW|CRITICAL|CRIT|ABNORMAL|ABN|NORMAL|NORM|\*)$/i);
      if (flagAtEnd) {
        labFlag = normalizeFlag(flagAtEnd[1]);
        remaining = remaining.slice(0, flagAtEnd.index).trim();
      } else if (FLAG_TOKEN_PATTERN.test(remaining)) {
        labFlag = normalizeFlag(remaining);
        remaining = "";
      }

      // Extract reference range from tail (range or inequality or qualitative)
      const rangeMatch = remaining.match(
        /((?:-?\d+(?:\.\d+)?\s*(?:-|–|—|to)\s*-?\d+(?:\.\d+)?)|(?:(?:<=|>=|≤|≥|<|>)\s*-?\d+(?:\.\d+)?)|(?:Negative|Non-Reactive|Absent|Normal|Not\s+Detected|Clear))$/i
      );
      if (rangeMatch && rangeMatch.index !== undefined) {
        referenceRangeRaw = rangeMatch[1].trim();
        remaining = remaining.slice(0, rangeMatch.index).trim();
      }

      // Whatever remains before the range is the unit (if valid and not placeholder)
      if (remaining && remaining !== "-" && remaining !== "—" && remaining !== "N/A") {
        // Ensure we didn't capture stray words as unit
        const unitCandidate = remaining.split(/\s+/)[0];
        if (UNIT_PATTERN.test(remaining) || remaining.length <= 16) {
          unit = UNIT_PATTERN.test(remaining) ? remaining : unitCandidate;
        }
      }
    }
  }

  if (!testName || !resultValue) return null;

  // Reject lines whose testName looks like a pure number or narrative prose sentence
  if (testName.split(/\s+/).length > 6) return null;
  if (/^\d+$/.test(testName)) return null;
  if (/^(?:the|this|that|patient|clinical|measured|report|note)\s+/i.test(testName)) return null;
  if (/\b(?:was|were|came\s+back|measured|showed|concentration|level\s+measured)\b/i.test(testName)) return null;

  const normalized = normalizeTestCode(testName);
  const category = normalized.category ?? params.activeCategory;
  const numericValue = extractNumericFromResult(resultValue);

  const isLowConfLine = Boolean(
    params.lowConfidenceLines?.some((l) =>
      l.toLowerCase().includes(testName.toLowerCase().slice(0, 8))
    )
  );

  // Determine OCR/extraction confidence & unreadability
  const baseConf =
    params.pageMethod === "ocr"
      ? Math.max(0.35, Math.min(0.96, params.pageOcrConfidence ?? 0.78))
      : 0.96;

  const unreadableFlag =
    (params.pageMethod === "ocr" && (baseConf < 0.65 || isLowConfLine)) ||
    /[?□]{1,}/.test(resultValue) ||
    resultValue.trim().length === 0;

  const extractionConfidence = Number(
    (unreadableFlag ? Math.min(baseConf, 0.58) : isLowConfLine ? Math.min(baseConf, 0.72) : baseConf).toFixed(3)
  );

  return {
    category,
    testName,
    testCode: normalized.testCode,
    resultValue,
    numericValue,
    unit,
    referenceRangeRaw,
    labFlag,
    sourcePage: params.pageNumber,
    extractionConfidence,
    ocrConfidence: params.pageMethod === "ocr" ? params.pageOcrConfidence : undefined,
    unreadableFlag,
    missingUnit: unit.trim().length === 0 && numericValue !== undefined,
    missingReferenceRange: referenceRangeRaw.trim().length === 0,
  };
}

export function parseLaboratoryPages(
  pages: PageExtractionResult[],
  hintCategory?: LabReport["category"]
): {
  patientMetadata: ExtractedPatientMetadata;
  detectedCategory: LabReport["category"];
  tests: ParsedLabTestItem[];
  promptInjectionDetected: boolean;
  warnings: string[];
} {
  const allLines = pages.flatMap((p) => p.lines);
  const injectionCheck = detectPromptInjection(allLines);
  const warnings: string[] = [];

  if (injectionCheck.detected) {
    warnings.push(
      `Potential prompt-injection instructions detected and neutralized (${injectionCheck.flaggedLines.length} line(s) ignored).`
    );
  }

  const patientMetadata = extractPatientMetadata(allLines);

  let activeCategory: LabReport["category"] = hintCategory || "Complete Blood Count";
  const tests: ParsedLabTestItem[] = [];
  const seenKeys = new Set<string>();

  for (const page of pages) {
    for (const [index, line] of page.lines.entries()) {
      if (isPromptInjectionLine(line)) continue;

      const headingCat = detectCategoryFromHeading(line);
      if (headingCat && line.length < 65 && !NUMERIC_OR_INEQUALITY_PATTERN.test(line.split(/\s+/).pop() || "")) {
        activeCategory = headingCat;
        continue;
      }

      const parsed = parseTestLine({
        line,
        pageNumber: page.pageNumber,
        activeCategory,
        pageMethod: page.method,
        pageOcrConfidence: page.ocrConfidence,
        lowConfidenceLines: page.lowConfidenceLines,
      });

      if (parsed) {
        parsed.sourceRow = index + 1;
        const key = parsed.testCode;
        if (seenKeys.has(key)) warnings.push("Repeated test on page " + page.pageNumber + ", row " + parsed.sourceRow + ": " + parsed.testName);
        seenKeys.add(key);
        tests.push(parsed);
      }
    }
  }

  // Pick dominant category from extracted tests if available
  let detectedCategory: LabReport["category"] = activeCategory;
  if (tests.length > 0) {
    const counts = new Map<string, number>();
    for (const t of tests) {
      counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    if (sorted[0]) {
      detectedCategory = sorted[0][0] as LabReport["category"];
    }
  }

  return {
    patientMetadata,
    detectedCategory,
    tests,
    promptInjectionDetected: injectionCheck.detected,
    warnings,
  };
}

/**
 * Compares extracted patient metadata from the PDF against the selected patient record
 * so laboratory staff can catch misfiled reports before verification.
 */
export function comparePatientIdentity(
  extracted: ExtractedPatientMetadata,
  selectedPatient: {
    fullName: string;
    patientCode: string;
    age: number;
    sex: "Male" | "Female" | "Other";
  }
): PatientIdentityCheck {
  const mismatches: string[] = [];

  const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

  let nameMatch: boolean | null = null;
  if (extracted.patientName) {
    const a = norm(extracted.patientName);
    const b = norm(selectedPatient.fullName);
    nameMatch = Boolean(a && b && a === b);
    if (!nameMatch) {
      mismatches.push(
        `Patient name mismatch: PDF shows "${extracted.patientName}" vs selected record "${selectedPatient.fullName}".`
      );
    }
  }

  let idMatch: boolean | null = null;
  if (extracted.patientId) {
    const a = norm(extracted.patientId);
    const b = norm(selectedPatient.patientCode);
    idMatch = a === b;
    if (!idMatch) {
      mismatches.push(
        `Patient ID mismatch: PDF shows "${extracted.patientId}" vs selected record "${selectedPatient.patientCode}".`
      );
    }
  }

  let ageMatch: boolean | null = null;
  if (extracted.age !== undefined && selectedPatient.age > 0) {
    ageMatch = Math.abs(extracted.age - selectedPatient.age) <= 1;
    if (!ageMatch) {
      mismatches.push(
        `Age mismatch: PDF shows ${extracted.age} vs selected record ${selectedPatient.age}.`
      );
    }
  }

  let sexMatch: boolean | null = null;
  if (extracted.sex && selectedPatient.sex !== "Other") {
    sexMatch = extracted.sex === selectedPatient.sex;
    if (!sexMatch) {
      mismatches.push(
        `Sex mismatch: PDF shows ${extracted.sex} vs selected record ${selectedPatient.sex}.`
      );
    }
  }

  if (nameMatch === null || idMatch === null) mismatches.push("Incomplete identity evidence. Confirm against the original report.");
  return {
    matched: nameMatch === true && idMatch === true && mismatches.length === 0,
    nameMatch,
    idMatch,
    ageMatch,
    sexMatch,
    extractedName: extracted.patientName,
    extractedId: extracted.patientId,
    extractedAge: extracted.age,
    extractedSex: extracted.sex,
    mismatches,
  };
}
