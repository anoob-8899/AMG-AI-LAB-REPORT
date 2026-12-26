import { z } from "zod";
import { ExtractedTestResult, LabReport } from "@/types/lab";
import { classificationLabel } from "@/lib/reference-range";

export const TestExplanationSchema = z.object({
  testId: z.string(),
  whatItMeasures: z.string().min(10).max(500),
  whatValueMeans: z.string().min(10).max(600),
  rangeRelation: z.string().min(5).max(200),
  limitations: z.string().min(10).max(400),
  doctorDiscussion: z.string().min(10).max(500),
});

export const ReportExplanationResponseSchema = z.object({
  summary: z.string().min(20).max(800),
  tests: z.array(TestExplanationSchema),
});

export type ValidatedReportExplanation = z.infer<typeof ReportExplanationResponseSchema>;

// Concise medical test reference for clear, scannable patient explanations
const TEST_KB: Record<
  string,
  {
    measures: string;
    aboveNote: string;
    belowNote: string;
    withinNote: string;
    limitations: string;
    discuss: string;
  }
> = {
  HGB: {
    measures: "Oxygen-carrying protein in red blood cells.",
    aboveNote: "Above range; can relate to hydration or higher red cell levels.",
    belowNote: "Below range; may relate to iron or vitamin levels.",
    withinNote: "Within the normal range.",
    limitations: "Best reviewed with MCV, RBC, and hydration context.",
    discuss: "Ask if follow-up iron or blood tests are needed.",
  },
  WBC: {
    measures: "Immune cells that help fight infection.",
    aboveNote: "Above range; often linked to infection or inflammation.",
    belowNote: "Below range; can follow viral illness or certain medicines.",
    withinNote: "Within the normal range.",
    limitations: "Reviewed alongside symptoms and differential count.",
    discuss: "Mention any recent fever, infection, or medicines.",
  },
  PLT: {
    measures: "Blood cell fragments that help with clotting.",
    aboveNote: "Above range; can rise during inflammation or iron deficiency.",
    belowNote: "Below range; may affect clotting.",
    withinNote: "Within the normal range.",
    limitations: "Confirmed alongside overall blood count.",
    discuss: "Share any unusual bruising or blood-thinning medicines.",
  },
  MCV: {
    measures: "Average size of red blood cells.",
    aboveNote: "Larger red blood cells; often checked with B12 or folate.",
    belowNote: "Smaller red blood cells; often checked with iron studies.",
    withinNote: "Within the normal range.",
    limitations: "Reviewed together with hemoglobin and RBC.",
    discuss: "Ask how this fits with your hemoglobin result.",
  },
  TC: {
    measures: "Total cholesterol circulating in the blood.",
    aboveNote: "Above target; review with LDL and HDL.",
    belowNote: "Below typical range.",
    withinNote: "Within the normal range.",
    limitations: "Best evaluated with the full lipid panel.",
    discuss: "Review your full lipid profile with your doctor.",
  },
  LDL: {
    measures: "Cholesterol that can build up in arteries over time.",
    aboveNote: "Above range; target depends on personal health profile.",
    belowNote: "Below the reference limit.",
    withinNote: "Within the normal range.",
    limitations: "Personal targets vary by age and health history.",
    discuss: "Ask what LDL target is right for you.",
  },
  HDL: {
    measures: "Protective cholesterol that clears excess fat from blood.",
    aboveNote: "Higher HDL is generally favorable.",
    belowNote: "Below target; review with activity and diet habits.",
    withinNote: "Within the normal range.",
    limitations: "Interpreted as part of the full lipid panel.",
    discuss: "Review alongside LDL and triglycerides.",
  },
  TRIG: {
    measures: "Blood fats used for energy storage.",
    aboveNote: "Above range; affected by diet and fasting status.",
    belowNote: "Below typical range.",
    withinNote: "Within the normal range.",
    limitations: "Non-fasting samples can read higher.",
    discuss: "Confirm fasting status and review with blood sugar.",
  },
  TSH: {
    measures: "Hormone that regulates thyroid activity.",
    aboveNote: "Above range; review alongside Free T4 and Free T3.",
    belowNote: "Below range; review alongside Free T4 and thyroid meds.",
    withinNote: "Within the normal range.",
    limitations: "Can vary with time of day, illness, or supplements.",
    discuss: "Mention any fatigue, weight changes, or thyroid meds.",
  },
  FT4: {
    measures: "Active hormone produced by the thyroid gland.",
    aboveNote: "Above range; interpret together with TSH.",
    belowNote: "Below range; interpret together with TSH.",
    withinNote: "Within the normal range.",
    limitations: "High-dose biotin can affect thyroid tests.",
    discuss: "Review together with your TSH result.",
  },
  ALT: {
    measures: "Enzyme mainly found in liver cells.",
    aboveNote: "Above range; can reflect liver irritation or medications.",
    belowNote: "Within or below typical limits.",
    withinNote: "Within the normal range.",
    limitations: "Reviewed with AST and bilirubin.",
    discuss: "Share any medicines or supplements you take.",
  },
  AST: {
    measures: "Enzyme found in the liver and muscles.",
    aboveNote: "Above range; can reflect liver stress or recent exercise.",
    belowNote: "Within or below typical limits.",
    withinNote: "Within the normal range.",
    limitations: "Intense exercise can temporarily raise AST.",
    discuss: "Review alongside ALT and other liver markers.",
  },
  CREAT: {
    measures: "Waste product filtered by the kidneys.",
    aboveNote: "Above range; can reflect kidney filtration or hydration.",
    belowNote: "Below range; can relate to lower muscle mass.",
    withinNote: "Within the normal range.",
    limitations: "Influenced by age, hydration, and muscle mass.",
    discuss: "Review alongside eGFR and blood pressure.",
  },
  EGFR: {
    measures: "Estimated kidney filtration rate.",
    aboveNote: "Above the reported reference range.",
    belowNote: "Below range; review hydration and repeat testing.",
    withinNote: "Within the normal range.",
    limitations: "Estimate that can vary with hydration.",
    discuss: "Compare with prior eGFR results with your doctor.",
  },
  HBA1C: {
    measures: "Average blood sugar over the past 2–3 months.",
    aboveNote: "Above range; reflects higher average blood sugar.",
    belowNote: "Below typical range.",
    withinNote: "Within the normal range.",
    limitations: "Anemia can affect HbA1c readings.",
    discuss: "Review with fasting glucose and personal targets.",
  },
  FBG: {
    measures: "Blood sugar level after an overnight fast.",
    aboveNote: "Above range at the time of testing.",
    belowNote: "Below range at the time of testing.",
    withinNote: "Within the normal range.",
    limitations: "Single-point reading affected by fasting duration.",
    discuss: "Review alongside HbA1c with your doctor.",
  },
};

export function generateDeterministicDemoExplanation(
  report: LabReport
): ValidatedReportExplanation {
  const outOfRangeTests = report.tests.filter(
    (t) =>
      t.classification === "above_range" ||
      t.classification === "below_range" ||
      t.classification === "critical_urgent"
  );
  const withinRangeCount = report.tests.filter(
    (t) => t.classification === "within_range"
  ).length;

  let summary = "";
  if (report.tests.some(t => t.classification === "unclassified")) {
    summary = "Some results have no confirmed range classification. Review each result and its laboratory reference range with your doctor.";
  } else if (outOfRangeTests.length === 0) {
    summary = `All ${report.tests.length} tests in your ${report.category} are within normal range. Review with your doctor at your next visit.`;
  } else {
    const names = outOfRangeTests.map((t) => t.testName).join(", ");
    summary = `${withinRangeCount} of ${report.tests.length} tests are normal. ${names} ${
      outOfRangeTests.length === 1 ? "is" : "are"
    } outside the reference range — discuss with your doctor.`;
  }

  const tests = report.tests.map((test) => buildDemoTestExplanation(test));

  return ReportExplanationResponseSchema.parse({
    summary,
    tests,
  });
}

function buildDemoTestExplanation(test: ExtractedTestResult) {
  const kb = TEST_KB[test.testCode.toUpperCase()];
  const relation = classificationLabel(test.classification);
  const valueText = `${test.resultValue}${test.unit ? ` ${test.unit}` : ""}`;
  const rangeText = test.referenceRange.rawText || "—";

  const whatItMeasures = kb
    ? kb.measures
    : `Measures ${test.testName} as part of the ${test.category} panel.`;

  let whatValueMeans = "";
  if (test.classification === "critical_urgent") {
    whatValueMeans = `${valueText} (Ref: ${rangeText}). Please review promptly with your doctor.`;
  } else if (test.classification === "above_range") {
    whatValueMeans = `${valueText} is above range (${rangeText}). ${kb ? kb.aboveNote : "Discuss with your doctor."}`;
  } else if (test.classification === "below_range") {
    whatValueMeans = `${valueText} is below range (${rangeText}). ${kb ? kb.belowNote : "Discuss with your doctor."}`;
  } else if (test.classification === "within_range") {
    whatValueMeans = `${valueText} is within range (${rangeText}).`;
  } else {
    whatValueMeans = `Result is ${valueText} (Ref: ${rangeText}). Review with your doctor.`;
  }

  return {
    testId: test.id,
    whatItMeasures,
    whatValueMeans,
    rangeRelation: `${relation} (Ref: ${rangeText})`,
    limitations: kb ? kb.limitations : "Interpret alongside your clinical history.",
    doctorDiscussion: kb ? kb.discuss : "Share this result with your doctor.",
  };
}
