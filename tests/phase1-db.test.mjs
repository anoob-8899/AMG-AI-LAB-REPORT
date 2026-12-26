import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";

test("database release, storage policies, direct-table bypass prevention, unresolved values and clinical amendments", async t => {
  const db = new PGlite({extensions:{pgcrypto}});
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text,name text, unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema auth,storage to authenticated;
    grant select,insert,update,delete on storage.objects to authenticated;
  `);
  for (const name of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync("supabase/migrations/" + name,"utf8"));
  }
  await db.exec("grant select,insert,update,delete on all tables in schema public to authenticated");
  const [staff,reviewer,owner,other,patient,report,marker,qualMarker] = Array.from({length:8},() => randomUUID());
  const original = `originals/${patient}/${report}/synthetic.pdf`;
  await db.query("insert into auth.users values ($1),($2),($3),($4)",[staff,reviewer,owner,other]);
  await db.query("insert into user_roles(user_id,role) values ($1,'laboratory_staff'),($2,'authorized_reviewer')",[staff,reviewer]);
  await db.query("insert into staff_profiles(user_id,full_name,role_title,email) values ($1,'Fixture','Reviewer','review@example.invalid')",[reviewer]);
  await db.query("insert into patients(id,user_id,patient_code,full_name,phone) values ($1,$2,'TEST','Synthetic','fixture')",[patient,owner]);
  await db.query("insert into staff_profiles(user_id,full_name,role_title,email) values ($1,'Fixture','Staff','staff@example.invalid')",[staff]);
  const asUser = async id => { await db.exec("reset role"); await db.query("select set_config('test.uid',$1,false)",[id]); await db.exec("set role authenticated"); };

  // --- Storage RLS hardening ---
  await asUser(owner);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('lab-reports',$1)",[original]));
  await asUser(staff);
  // Valid 4-segment originals/<patient>/<report>/<file.pdf> allowed
  await db.query("insert into storage.objects(bucket_id,name) values ('lab-reports',$1)",[original]);
  // Invalid paths rejected: wrong prefix, non-existent patient, nested path, non-pdf, traversal
  for (const badPath of [
    `explained/${patient}/${report}/fake.pdf`,
    `originals/${randomUUID()}/${report}/unknown-patient.pdf`,
    `originals/${patient}/${report}/nested/extra.pdf`,
    `originals/${patient}/${report}/notpdf.txt`,
    `originals/${patient}/${report}/..evil.pdf`,
  ]) {
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('lab-reports',$1)",[badPath]));
  }
  // Overwrite (UPDATE) and DELETE blocked for authenticated staff
  assert.equal((await db.query("update storage.objects set name='changed' where name=$1 returning id",[original])).rows.length,0);
  assert.equal((await db.query("delete from storage.objects where name=$1 returning id",[original])).rows.length,0);

  // --- Initial report + direct bypass protections ---
  await db.query("insert into laboratory_reports(id,patient_id,report_code,report_title,category,status,original_storage_path,original_file_name,file_sha256) values ($1,$2,'FIXTURE','Fixture','Lab','Verification Required',$3,'synthetic.pdf','fixture')",[report,patient,original]);
  const state = async () => (await db.query("select status,review_revision,explained_storage_path from laboratory_reports where id=$1",[report])).rows[0];
  const decide = (rev,path) => db.query("select decide_report($1,$2,'approved',true,'fixture',$3)",[report,rev,path]);

  // Direct status release, direct Verified bypass, and direct identity bypass rejected
  await assert.rejects(db.query("update laboratory_reports set status='Approved' where id=$1",[report]),/Reviewer decision/);
  await assert.rejects(db.query("update laboratory_reports set status='Verified',patient_identity_verified=true where id=$1",[report]),/Use verification or explanation RPC/);
  await assert.rejects(db.query("update laboratory_reports set patient_identity_verified=true where id=$1",[report]),/Use verify_report_revision/);
  // Direct approval insert rejected by RLS
  await asUser(reviewer);
  await assert.rejects(db.query("insert into report_approvals(report_id,reviewer_id,decision) select $1,id,'approved' from staff_profiles where user_id=$2",[report,reviewer]));
  await assert.rejects(decide((await state()).review_revision,null),/incomplete/);

  // --- Unresolved values & direct verification bypass blocked ---
  await asUser(staff);
  // Cannot fabricate verified_by_staff=true on direct INSERT
  await assert.rejects(
    db.query("insert into extracted_test_results(id,report_id,category,test_code,test_name,result_value,classification,verified_by_staff,needs_verification) values ($1,$2,'Lab','GLU','Glucose','95.5','within_range',true,false)",[marker,report]),
    /Use verify_report_revision/
  );
  // Insert unresolved marker + legitimate qualitative marker
  await db.query("insert into extracted_test_results(id,report_id,category,test_code,test_name,result_value,classification,unreadable_flag,needs_verification) values ($1,$2,'Lab','GLU','Glucose','Pending','unclassified',false,true)",[marker,report]);
  await db.query("insert into extracted_test_results(id,report_id,category,test_code,test_name,result_value,classification,unreadable_flag,needs_verification) values ($1,$2,'Lab','HBSAG','HBsAg','Not Detected','within_range',false,true)",[qualMarker,report]);
  // Direct UPDATE to fabricate verified_by_staff=true is blocked
  await assert.rejects(
    db.query("update extracted_test_results set verified_by_staff=true,needs_verification=false where id=$1",[qualMarker]),
    /Use verify_report_revision/
  );

  // Every unresolved placeholder value is rejected by verify_report_revision (single & bulk)
  for (const unresolved of ["", "   ", "???", "N/A", "n/a", "Pending", "  pending  ", "QNS", "TNP", "Hemolyzed", "Unreadable", "Unknown", "---"]) {
    const rev = (await state()).review_revision;
    await assert.rejects(
      db.query("select verify_report_revision($1,$2,$3::jsonb,false,true,'test')",[
        report, rev, JSON.stringify([{id:marker,test_name:"Glucose",result_value:unresolved,numeric_value:null,unit:"mg/dL",reference_range_raw:"70-100",reference_min:70,reference_max:100,reference_comparator:"range",lab_flag:null,classification:"unclassified",unreadable_flag:false,verified_by_staff:true}])
      ]),
      /Unresolved result/
    );
  }
  // Bulk verify_all blocked while marker has 'Pending'
  await assert.rejects(
    db.query("select verify_report_revision($1,$2,'[]'::jsonb,true,true,'bulk')",[report,(await state()).review_revision]),
    /Unresolved results/
  );

  // Resolve marker to 95.5 and verify both numeric & qualitative ('Not Detected') via verify_report_revision RPC
  await db.query("select verify_report_revision($1,$2,$3::jsonb,false,true,'verified both')",[
    report,
    (await state()).review_revision,
    JSON.stringify([
      {id:marker,test_name:"Glucose",result_value:"95.5",numeric_value:95.5,unit:"mg/dL",reference_range_raw:"70-100",reference_min:70,reference_max:100,reference_comparator:"range",lab_flag:null,classification:"within_range",unreadable_flag:false,verified_by_staff:true},
      {id:qualMarker,test_name:"HBsAg",result_value:"Not Detected",numeric_value:null,unit:"",reference_range_raw:"Not Detected",reference_min:null,reference_max:null,reference_comparator:"qualitative",lab_flag:null,classification:"within_range",unreadable_flag:false,verified_by_staff:true},
    ]),
  ]);
  assert.equal((await state()).status, "Verified");

  // Direct INSERT/UPDATE/DELETE on ai_explanations blocked for authenticated staff
  await assert.rejects(
    db.query("insert into ai_explanations(report_id,summary_text,ai_mode) values ($1,'Bypass summary','live')",[report])
  );

  // Save explanations via save_report_explanations RPC
  const rows = [
    {summary_text:"Synthetic summary",ai_mode:"live",edited_by_reviewer:false},
    {test_result_id:marker,what_it_measures:"Synthetic measurement",what_value_means:"Source value",range_relation:"Source range",limitations:"Fixture limitation",doctor_discussion:"Discuss with doctor",ai_mode:"live",edited_by_reviewer:false},
    {test_result_id:qualMarker,what_it_measures:"Qualitative antigen check",what_value_means:"Not Detected",range_relation:"Normal",limitations:"Screening assay",doctor_discussion:"Discuss with doctor",ai_mode:"live",edited_by_reviewer:false},
  ];
  const draft = (rev) => db.query("select save_report_explanations($1,$2,$3)",[report,rev,JSON.stringify(rows)]);
  const prior = (await state()).review_revision;
  await draft(prior);
  await assert.rejects(draft(prior),/Stale/);

  // Reviewer approval + audit log + inactive reviewer block + patient isolation + post-release amendment
  const revision = (await state()).review_revision;
  const path = `explained/${patient}/${report}/${revision}_fixture.pdf`;
  await db.exec("reset role");
  await db.query("insert into storage.objects(bucket_id,name) values ('lab-reports',$1)",[path]);
  await asUser(staff);
  await assert.rejects(decide(revision,path),/Reviewer required/);
  await asUser(owner); assert.equal(await state(),undefined);
  await asUser(reviewer); await decide(revision,path);
  const approvedState = await state();
  assert.equal(approvedState.status,"Ready to Send");
  await db.exec("reset role");
  assert.equal((await db.query("select count(*)::int as c from audit_logs where entity_id=$1 and action='Report Approved & Released'",[report])).rows[0].c, 1);
  // Deactivated reviewer cannot read reports or approve reports
  await db.query("update staff_profiles set active=false where user_id=$1",[reviewer]);
  await asUser(reviewer);
  assert.equal(await state(), undefined);
  await assert.rejects(decide(approvedState.review_revision,path),/Reviewer required/);
  await db.exec("reset role");
  await db.query("update staff_profiles set active=true where user_id=$1",[reviewer]);
  await asUser(owner); assert.equal((await state()).explained_storage_path,path);
  await asUser(other); assert.equal(await state(),undefined);
  // Post-release amendment revokes release, clears explained PDF & stale explanations, rotates revision
  await asUser(staff);
  await db.query("update extracted_test_results set result_value='97' where id=$1",[marker]);
  assert.equal((await state()).status,"Verification Required");
  assert.equal((await state()).explained_storage_path,null);
  assert.equal((await db.query("select id from ai_explanations where report_id=$1",[report])).rows.length,0);
  await asUser(owner); assert.equal(await state(),undefined);
  await asUser(reviewer); await assert.rejects(decide(revision,path),/stale/);
});
