const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

// Load the application's TypeScript and its existing path aliases without a second build.
const resolve = Module._resolveFilename;
Module._resolveFilename = function(name,...args) {
  if (name === "lucide-react") return path.join(path.dirname(resolve.call(this,"lucide-react/package.json",...args)),"dist/esm/lucide-react.js");
  return resolve.call(this,name.startsWith("@/") ? path.resolve("src",name.slice(2)) : name,...args);
};
require.extensions[".tsx"] = require.extensions[".ts"] = (mod,file) => mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{
  fileName:file,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.Node16,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
}).outputText,file);

const {processPdfDocument} = require("@/lib/extraction/pdf-processor");
const {parseLaboratoryPages,comparePatientIdentity} = require("@/lib/extraction/lab-parser");
const {evidenceRow} = require("@/lib/extraction/gemini-structurer");
const {mergeEvidence} = require("@/lib/extraction");
const {validateAndFilterResponse,generateDeterministicDemoExplanation} = require("@/lib/ai-engine");
const {reportPdf} = require("@/lib/report-download");
const auth = require("@/lib/auth");
const clients = require("@/lib/supabase/server");
const {POST:approve} = require("@/app/api/reports/[id]/approve/route");
const {GET:fileRoute} = require("@/app/api/reports/[id]/file/route");
const {validatePdfFile,uploadOriginalReportPdf} = require("@/lib/storage");
const bytes = name => fs.readFileSync(path.join(__dirname,"fixtures",name));
const page = (...lines) => ({pageNumber:1,method:"pdf-text",lines,text:lines.join("\n"),charCount:80,wordCount:10});

test("sparse scan preserves the glucose decimal, unit, range and source row",async () => {
  const result = await processPdfDocument({buffer:bytes("sparse-glucose.pdf")});
  assert.equal(result.pages[0].method,"ocr");
  const [t] = parseLaboratoryPages(result.pages).tests;
  assert.deepEqual([t.testName,t.resultValue,t.unit,t.referenceRangeRaw,t.sourcePage,t.sourceRow],
    ["Glucose","95.5","mg/dL","70-100",1,2]);
});
test("digital mixed report preserves both original rows",async () => {
  const result = await processPdfDocument({buffer:bytes("digital-mixed.pdf")});
  const tests = parseLaboratoryPages(result.pages).tests;
  assert.deepEqual(tests.map(t=>[t.testName,t.resultValue,t.sourcePage]),[["Glucose","95.5",1],["Hemoglobin","8.2",2]]);
});
test("unreadable ferritin remains an unresolved row",()=>{
  const [t] = parseLaboratoryPages([page("Ferritin  ???  ng/mL")]).tests;
  assert.equal(t.testName,"Ferritin"); assert.equal(t.resultValue,""); assert.equal(t.unreadableFlag,true);
  assert.deepEqual([t.sourcePage,t.sourceRow],[1,1]);
});
test("unknown identity and partial name require confirmation",()=>{
  const patient = {fullName:"Synthetic Sample",patientCode:"FIXTURE",age:38,sex:"Other"};
  const unknown = comparePatientIdentity({},patient);
  assert.equal(unknown.nameMatch,null);assert.equal(unknown.matched,false);
  assert.equal(comparePatientIdentity({patientName:"Synthetic",patientId:"FIXTURE"},patient).matched,false);
});
test("assisted results require a unique complete row on the declared page",()=>{
  const p = page("Glucose  95.5  mg/dL  70-100","Hemoglobin  8.2  g/dL  12-16");
  const item = {sourcePage:1,testName:"Glucose",resultValue:"95.5",unit:"mg/dL",referenceRangeRaw:"70-100"};
  assert.equal(evidenceRow(item,[p]).row,1);
  for(const change of [{resultValue:"8.2"},{unit:"g/dL"},{referenceRangeRaw:"12-16"},{sourcePage:2}])
    assert.equal(evidenceRow({...item,...change},[p]),undefined);
  assert.equal(evidenceRow(item,[page(p.lines[0],p.lines[0])]),undefined);
});
test("multi-page assisted merge retains deterministic rows and reports conflicts",()=>{
  const [a,b] = parseLaboratoryPages([page("Glucose  95.5  mg/dL  70-100","Hemoglobin  8.2  g/dL  12-16")]).tests;
  const warnings = [];
  const extra = {...b,sourcePage:2};
  assert.deepEqual(mergeEvidence([a],[extra,{...a,resultValue:"22"}],warnings),[a,extra]);
  assert.ok(warnings.length);
});
test("explanations require exact identifiers and source-bound clinical wording",()=>{
  const {INITIAL_REPORTS} = require("@/lib/demo-data");
  const report = INITIAL_REPORTS[0], good = generateDeterministicDemoExplanation(report);
  const validate = data => validateAndFilterResponse(JSON.stringify(data),report,"fixture");
  assert.deepEqual(validate(good),good);
  for (const tests of [good.tests.slice(1),[good.tests[1],...good.tests.slice(1)],[...good.tests,{...good.tests[0],testId:"unknown"}]])
    assert.throws(()=>validate({...good,tests}));
  for (const whatValueMeans of ["This value is 9999 and elevated.","You have a disease. Start treatment."])
    assert.throws(()=>validate({...good,tests:[{...good.tests[0],whatValueMeans},...good.tests.slice(1)]}));
});
test("approval rejects malformed, missing, repeated and unexpected fields",async t=>{
  t.mock.method(auth,"requireStaffRole",async()=>({staffProfileId:"synthetic"}));
  for (const body of ["","{","{}",'{"decision":"approved"}',JSON.stringify({
    revision:crypto.randomUUID(),decision:"approved",explanationsReviewed:true,extra:true}),
    '{"revision":"'+crypto.randomUUID()+'","decision":"correction_requested","decision":"approved","explanationsReviewed":true}']) {
    const res = await approve(new Request("http://localhost",{method:"POST",body}),{params:Promise.resolve({id:"fixture"})});
    assert.equal(res.status,400);
  }
});
test("live generic routes reject caller-supplied verification",async t=>{
  t.mock.method(require("@/lib/env"),"getServerEnv",()=>({DEMO_MODE:false}));
  for (const file of ["reports/explain","reports/pdf"]) {
    const {POST} = require("@/app/api/"+file+"/route");
    const {NextRequest} = require("next/server");
    const res = await POST(new NextRequest("http://localhost",{method:"POST",body:JSON.stringify({
      report:{isDemoData:true,status:"Approved",patientIdentityVerified:true,tests:[{verifiedByStaff:true}]}})}));
    assert.equal(res.status,403);
  }
});
test("authorized download returns exact stored bytes and detects corruption",async t=>{
  const source = bytes("digital-mixed.pdf");
  const hash = validatePdfFile({buffer:source,fileName:"synthetic.pdf"}).sha256;
  let stored,storedPath;
  const storage = {from:()=>({
    upload:async (p,data,options)=>{assert.equal(options.upsert,false);stored=Buffer.from(data);storedPath=p;return {error:null};},
    createSignedUrl:async p=>{assert.equal(p,storedPath);return {data:{signedUrl:"https://fixture.invalid/file"},error:null};},
  })};
  await uploadOriginalReportPdf({storage},{buffer:source,fileName:"synthetic.pdf",patientId:"p",reportId:"r"});
  const record = {patient_id:"p",file_sha256:hash,original_storage_path:storedPath,original_file_name:"synthetic.pdf"};
  t.mock.method(auth,"getAuthenticatedActor",async()=>({roles:["laboratory_staff"]}));
  t.mock.method(clients,"createAdminSupabaseClient",()=>({storage,from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:record})})})})}));
  t.mock.method(globalThis,"fetch",async url=>url.startsWith("/api/") ?
    fileRoute({nextUrl:new URL(url,"http://localhost")},{params:Promise.resolve({id:"r"})}) : new Response(stored));
  const read = () => reportPdf({id:"r",isDemoData:false},"original");
  assert.deepEqual(Buffer.from(await (await read()).arrayBuffer()),source);
  stored = Buffer.from("damaged");
  await assert.rejects(read(),/integrity/);
  record.original_storage_path = "originals/other/other/file.pdf";
  await assert.rejects(read(),/unavailable/);
});


test("staff dashboard and patient portal render",()=>{
  const React = require("react");
  const {renderToString} = require("react-dom/server");
  const {AmgStoreProvider} = require("@/context/AmgStoreContext");
  for(const [page, expected] of [["@/app/page",/Overview/i],["@/app/portal/page",/verif/i]]) {
    const Page = require(page).default;
    assert.match(renderToString(React.createElement(AmgStoreProvider,null,React.createElement(Page))),expected);
  }
});
