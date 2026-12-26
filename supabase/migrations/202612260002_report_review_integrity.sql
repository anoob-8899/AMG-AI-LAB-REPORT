begin;
create or replace function private.is_lab_staff() returns boolean
language sql stable security definer set search_path='' as $$
 select exists (select from public.user_roles u join public.staff_profiles s using(user_id)
   where u.user_id=auth.uid() and s.active and u.role in ('laboratory_admin','laboratory_staff','authorized_reviewer'))
$$;
create or replace function private.is_authorized_reviewer() returns boolean
language sql stable security definer set search_path='' as $$
 select exists (select from public.user_roles u join public.staff_profiles s using(user_id)
   where u.user_id=auth.uid() and s.active and u.role in ('laboratory_admin','authorized_reviewer'))
$$;
create or replace function private.is_lab_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists (select from public.user_roles u join public.staff_profiles s using(user_id)
   where u.user_id=auth.uid() and s.active and u.role = 'laboratory_admin')
$$;

alter table public.laboratory_reports alter column report_date drop not null,
  add column if not exists review_revision uuid not null default gen_random_uuid();
alter table public.report_approvals add column if not exists reviewed_revision uuid;
alter table public.extracted_test_results add column if not exists source_row integer check (source_row > 0);

create or replace function private.released(s text) returns boolean language sql immutable set search_path='' as $$
 select s in ('Approved','Ready to Send','Sent','Delivered','Viewed')
$$;

create or replace function private.is_unresolved_result(val text, unreadable boolean) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(unreadable, false)
   or val is null
   or btrim(val) = ''
   or lower(regexp_replace(btrim(val), '\s+', ' ', 'g')) ~ '^(\?+|n/?a|pending|qns|tnp|hemolyzed|unreadable|illegible|blurred|unknown|missing|[-–—]+)$'
$$;

create or replace function private.guard_report() returns trigger language plpgsql set search_path='' as $$
declare via_rpc text := coalesce(current_setting('amg.via_rpc', true), '');
begin
  if tg_op = 'INSERT' then
    if new.status not in ('Uploaded','Extracting','Verification Required') or new.patient_identity_verified or new.explained_storage_path is not null
      or new.original_storage_path not like ('originals/'||new.patient_id||'/'||new.id||'/%') then
      raise exception 'Invalid initial report'; end if;
    return new;
  end if;
  if (new.id,new.patient_id,new.original_storage_path,new.file_sha256,new.original_file_name,new.report_code) is distinct from
     (old.id,old.patient_id,old.original_storage_path,old.file_sha256,old.original_file_name,old.report_code) then
    raise exception 'Original report binding is immutable'; end if;
  if (new.category,new.report_title,new.report_date,new.extracted_patient_metadata,new.laboratory_notes,new.patient_identity_verified)
     is distinct from
     (old.category,old.report_title,old.report_date,old.extracted_patient_metadata,old.laboratory_notes,old.patient_identity_verified) then
    new.explained_storage_path := null;
    new.review_revision := gen_random_uuid();
    if new.status <> 'Verified' then new.status := 'Verification Required'; end if;
  end if;
  if current_user in ('authenticated','anon') then
    if new.explained_storage_path is distinct from old.explained_storage_path and new.explained_storage_path is not null then
      raise exception 'Artifact requires reviewer decision'; end if;
    if private.released(new.status) and not private.released(old.status) then
      raise exception 'Reviewer decision required'; end if;
    if new.status in ('Verified','Awaiting Review') and new.status is distinct from old.status
       and via_rpc not in ('verify','explain') then
      raise exception 'Use verification or explanation RPC'; end if;
    if new.patient_identity_verified and not old.patient_identity_verified and via_rpc <> 'verify' then
      raise exception 'Use verify_report_revision to confirm identity'; end if;
    if new.review_revision is distinct from old.review_revision then new.review_revision := gen_random_uuid(); end if;
  end if;
  if not private.released(new.status) then new.explained_storage_path := null; end if;
  if new.status in ('Verified','Awaiting Review') and
    (not new.patient_identity_verified or not exists (select from public.extracted_test_results t where t.report_id=new.id)
      or exists (select from public.extracted_test_results t where t.report_id=new.id and
      (not t.verified_by_staff or t.needs_verification or private.is_unresolved_result(t.result_value, t.unreadable_flag)))) then
    raise exception 'Identity and verified results required'; end if;
  return new;
end $$;
drop trigger if exists guard_report on public.laboratory_reports;
create trigger guard_report before insert or update on public.laboratory_reports for each row execute function private.guard_report();

create or replace function private.require_result_recheck() returns trigger language plpgsql set search_path='' as $$
declare via_rpc text := coalesce(current_setting('amg.via_rpc', true), '');
begin
 if tg_op = 'INSERT' then
   if current_user in ('authenticated','anon') and (new.verified_by_staff or new.verified_by is not null or not new.needs_verification) then
     raise exception 'Use verify_report_revision to verify results'; end if;
   if private.is_unresolved_result(new.result_value, new.unreadable_flag) then
     new.unreadable_flag := true;
     new.verified_by_staff := false;
     new.verified_by := null;
     new.needs_verification := true;
   end if;
   return new;
 end if;
 if (to_jsonb(new) - array['verified_by_staff','verified_by','needs_verification','unreadable_flag']) is distinct from
    (to_jsonb(old) - array['verified_by_staff','verified_by','needs_verification','unreadable_flag'])
    and via_rpc <> 'verify' then
   new.verified_by_staff:=false;
   new.verified_by:=null;
   new.needs_verification:=true;
 end if;
 if current_user in ('authenticated','anon') and via_rpc <> 'verify'
    and ((new.verified_by_staff and not old.verified_by_staff)
      or (new.verified_by is distinct from old.verified_by and new.verified_by is not null)
      or (not new.needs_verification and old.needs_verification)) then
   raise exception 'Use verify_report_revision to verify results'; end if;
 if new.verified_by_staff and private.is_unresolved_result(new.result_value, new.unreadable_flag) then
   raise exception 'Unresolved result'; end if;
 return new;
end $$;
drop trigger if exists require_result_recheck on public.extracted_test_results;
create trigger require_result_recheck before insert or update on public.extracted_test_results
 for each row execute function private.require_result_recheck();

create or replace function private.invalidate_child_review() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if tg_op='UPDATE' and old.report_id<>new.report_id then raise exception 'Report binding is immutable'; end if;
  if tg_op='DELETE' then target:=old.report_id; else target:=new.report_id; end if;
  update public.laboratory_reports set review_revision=gen_random_uuid(),explained_storage_path=null,
    status=case when tg_table_name='extracted_test_results' then 'Verification Required'
                when patient_identity_verified and status <> 'Verification Required' then 'Verified' else 'Verification Required' end
    where id=target;
  if tg_table_name='extracted_test_results' then
    delete from public.ai_explanations where report_id=target;
  end if;
  return null;
end $$;
drop trigger if exists amendment on public.extracted_test_results;
create trigger amendment after insert or update or delete on public.extracted_test_results
 for each row execute function private.invalidate_child_review();
drop trigger if exists explanation_revision on public.ai_explanations;
create trigger explanation_revision after insert or update or delete on public.ai_explanations
 for each row execute function private.invalidate_child_review();

create or replace function private.invalidate_report_details() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from public.ai_explanations where report_id=new.id;
  return null;
end $$;
drop trigger if exists report_amendment on public.laboratory_reports;
create trigger report_amendment after update on public.laboratory_reports for each row
 when ((new.category,new.report_title,new.report_date,new.extracted_patient_metadata,new.patient_identity_verified,new.laboratory_notes)
 is distinct from (old.category,old.report_title,old.report_date,old.extracted_patient_metadata,old.patient_identity_verified,old.laboratory_notes))
 execute function private.invalidate_report_details();

create or replace function private.invalidate_patient_review() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.laboratory_reports set patient_identity_verified=false,status='Verification Required',
   review_revision=gen_random_uuid(),explained_storage_path=null where patient_id=new.id;
 return null;
end $$;
drop trigger if exists patient_identity_changed on public.patients;
create trigger patient_identity_changed after update on public.patients for each row
 when ((new.full_name,new.age,new.sex,new.patient_code,new.user_id,new.date_of_birth,new.deleted_at) is distinct from
       (old.full_name,old.age,old.sex,old.patient_code,old.user_id,old.date_of_birth,old.deleted_at)) execute function private.invalidate_patient_review();

drop policy if exists "reviewer_insert_approvals" on public.report_approvals;
drop policy if exists "staff_all_explanations" on public.ai_explanations;
create policy "staff_select_explanations" on public.ai_explanations
  for select to authenticated using (private.is_lab_staff());

drop policy if exists "staff_storage_update_lab_reports" on storage.objects;
drop policy if exists "staff_storage_delete_lab_reports" on storage.objects;
alter policy "staff_storage_insert_lab_reports" on storage.objects with check (
  bucket_id = 'lab-reports'
  and private.is_lab_staff()
  and array_length(string_to_array(name, '/'), 1) = 4
  and split_part(name, '/', 1) = 'originals'
  and split_part(name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  and split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  and split_part(name, '/', 4) <> ''
  and split_part(name, '/', 4) not like '%..%'
  and lower(split_part(name, '/', 4)) like '%.pdf'
  and exists (
    select 1 from public.patients p
    where p.id = split_part(name, '/', 2)::uuid
      and p.deleted_at is null
  )
  and not exists (
    select 1 from public.laboratory_reports r
    where r.id = split_part(name, '/', 3)::uuid
      and r.patient_id <> split_part(name, '/', 2)::uuid
  )
);

create or replace function public.decide_report(p_report uuid,p_revision uuid,p_decision text,p_reviewed boolean,p_notes text,p_path text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.laboratory_reports; reviewer uuid; target_status text;
begin
 if not private.is_authorized_reviewer() then raise exception 'Reviewer required'; end if;
 select id into strict reviewer from public.staff_profiles where user_id=auth.uid() and active;
 select * into strict r from public.laboratory_reports where id=p_report for update;
 if r.review_revision is distinct from p_revision or p_decision is null or p_decision not in ('approved','correction_requested')
    or length(p_notes)>1000 then raise exception 'Invalid or stale review'; end if;
 if p_decision='approved' then
   if p_reviewed is not true or r.status<>'Awaiting Review' or not r.patient_identity_verified
     or p_path is null or not starts_with(p_path,'explained/'||r.patient_id||'/'||r.id||'/'||p_revision||'_')
     or not exists (select from storage.objects where bucket_id='lab-reports' and name=p_path)
     or not exists (select from public.extracted_test_results where report_id=r.id)
     or (select count(*) from public.ai_explanations where report_id=r.id and test_result_id is null)<>1
     or not exists (select from public.ai_explanations where report_id=r.id and test_result_id is null and btrim(summary_text)<>'')
     or exists (select from public.ai_explanations e where e.report_id=r.id and e.test_result_id is not null
          and not exists (select from public.extracted_test_results t where t.id=e.test_result_id and t.report_id=r.id))
     or exists (select from public.extracted_test_results t where t.report_id=r.id and
       (not t.verified_by_staff or t.needs_verification or private.is_unresolved_result(t.result_value, t.unreadable_flag) or
        (select count(*) from public.ai_explanations e where e.report_id=r.id and e.test_result_id=t.id)<>1 or
        not exists (select from public.ai_explanations e where e.report_id=r.id and e.test_result_id=t.id
         and btrim(e.what_it_measures)<>'' and btrim(e.what_value_means)<>'' and btrim(e.range_relation)<>''
         and btrim(e.limitations)<>'' and btrim(e.doctor_discussion)<>''))) then
       raise exception 'Report is incomplete or unresolved'; end if;
   target_status:='Ready to Send';
 else
   target_status:='Verification Required'; p_path:=null;
 end if;
 perform set_config('amg.via_rpc', 'decide', true);
 insert into public.report_approvals(report_id,reviewer_id,decision,reviewer_notes,reviewed_revision)
 values(r.id,reviewer,p_decision,p_notes,p_revision);
 update public.laboratory_reports set status=target_status,explained_storage_path=p_path,
   updated_at=now(),review_revision=gen_random_uuid() where id=r.id;
 insert into public.report_processing_history(report_id,from_status,to_status,changed_by,note)
 values(r.id,r.status,target_status,auth.uid(),p_notes);
 insert into public.audit_logs(actor_user_id,actor_role,entity_type,entity_id,action,details)
 values(
   auth.uid(),
   coalesce((select role from public.user_roles where user_id=auth.uid() and role in ('laboratory_admin','authorized_reviewer') limit 1), 'authorized_reviewer'),
   'laboratory_report',
   r.id,
   case when p_decision='approved' then 'Report Approved & Released' else 'Correction Requested' end,
   jsonb_build_object('decision',p_decision,'reviewed_revision',p_revision,'reviewer_notes',p_notes,'explained_storage_path',p_path)
 );
end $$;
revoke all on function public.decide_report(uuid,uuid,text,boolean,text,text) from public,anon;
grant execute on function public.decide_report(uuid,uuid,text,boolean,text,text) to authenticated;

-- Serialize AI writes with corrections and release. A stale generation cannot replace a newer draft.
create or replace function public.save_report_explanations(p_report uuid,p_revision uuid,p_rows jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare revision uuid;
begin
 if not private.is_lab_staff() then raise exception 'Staff required'; end if;
 select review_revision into strict revision from public.laboratory_reports where id=p_report
 and status in ('Verified','Awaiting Review') and patient_identity_verified for update;
 if revision is distinct from p_revision then raise exception 'Stale report'; end if;
 perform set_config('amg.via_rpc', 'explain', true);
 delete from public.ai_explanations where report_id=p_report;
 insert into public.ai_explanations(report_id,test_result_id,summary_text,what_it_measures,what_value_means,
   range_relation,limitations,doctor_discussion,ai_mode,model_name,edited_by_reviewer)
 select p_report,x.test_result_id,x.summary_text,x.what_it_measures,x.what_value_means,x.range_relation,
   x.limitations,x.doctor_discussion,x.ai_mode,x.model_name,x.edited_by_reviewer
 from jsonb_to_recordset(p_rows) x(test_result_id uuid,summary_text text,what_it_measures text,
   what_value_means text,range_relation text,limitations text,doctor_discussion text,ai_mode text,
   model_name text,edited_by_reviewer boolean);
 update public.laboratory_reports set status='Awaiting Review',updated_at=now() where id=p_report;
end $$;
revoke all on function public.save_report_explanations(uuid,uuid,jsonb) from public,anon;
grant execute on function public.save_report_explanations(uuid,uuid,jsonb) to authenticated;

-- Lock the revision staff actually saw, so a stale bulk confirmation cannot verify later edits.
create or replace function public.verify_report_revision(p_report uuid,p_revision uuid,p_updates jsonb,
  p_verify_all boolean,p_identity boolean,p_notes text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.laboratory_reports; item record; profile uuid; confirmed boolean; target text;
begin
 if not private.is_lab_staff() then raise exception 'Staff required'; end if;
 select id into strict profile from public.staff_profiles where user_id=auth.uid() and active;
 select * into strict r from public.laboratory_reports where id=p_report for update;
 if r.review_revision is distinct from p_revision or jsonb_typeof(p_updates) is distinct from 'array'
   or not exists(select from public.extracted_test_results where report_id=p_report)
   or (jsonb_array_length(p_updates)=0 and not coalesce(p_verify_all,false) and p_identity is null)
   then raise exception 'No current review action'; end if;
 perform set_config('amg.via_rpc', 'verify', true);
 for item in select * from jsonb_to_recordset(p_updates) x(id uuid,test_name text,result_value text,
   numeric_value numeric,unit text,reference_range_raw text,reference_min numeric,reference_max numeric,
   reference_comparator text,lab_flag text,classification text,unreadable_flag boolean,verified_by_staff boolean)
 loop
   if item.verified_by_staff and private.is_unresolved_result(item.result_value, item.unreadable_flag) then
     raise exception 'Unresolved result'; end if;
   update public.extracted_test_results set test_name=item.test_name,result_value=item.result_value,
    numeric_value=item.numeric_value,unit=item.unit,reference_range_raw=item.reference_range_raw,
    reference_min=item.reference_min,reference_max=item.reference_max,reference_comparator=item.reference_comparator,
    lab_flag=item.lab_flag,classification=item.classification,unreadable_flag=item.unreadable_flag,
    verified_by_staff=item.verified_by_staff,needs_verification=not item.verified_by_staff,
    verified_by=case when item.verified_by_staff then profile end where id=item.id and report_id=p_report;
   if not found then raise exception 'Unknown result'; end if;
 end loop;
 if p_verify_all then
   if jsonb_array_length(p_updates)>0 or exists(select from public.extracted_test_results where report_id=p_report
     and private.is_unresolved_result(result_value, unreadable_flag)) then raise exception 'Unresolved results'; end if;
   update public.extracted_test_results set verified_by_staff=true,needs_verification=false,verified_by=profile where report_id=p_report;
 end if;
 confirmed:=coalesce(p_identity,r.patient_identity_verified);
 target:=case when confirmed and not exists(select from public.extracted_test_results where report_id=p_report
    and (not verified_by_staff or needs_verification or private.is_unresolved_result(result_value, unreadable_flag)))
    then 'Verified' else 'Verification Required' end;
 update public.laboratory_reports set status=target,patient_identity_verified=confirmed,
   review_revision=gen_random_uuid(),updated_at=now() where id=p_report;
 insert into public.report_processing_history(report_id,from_status,to_status,changed_by,note)
 values(r.id,r.status,target,auth.uid(),p_notes);
end $$;
revoke all on function public.verify_report_revision(uuid,uuid,jsonb,boolean,boolean,text) from public,anon;
grant execute on function public.verify_report_revision(uuid,uuid,jsonb,boolean,boolean,text) to authenticated;

-- Covering indexes for foreign keys (resolves Supabase performance advisor lints)
create index if not exists idx_audit_logs_actor on public.audit_logs (actor_user_id);
create index if not exists idx_consent_recorded_by on public.consent_records (recorded_by);
create index if not exists idx_test_results_verified_by on public.extracted_test_results (verified_by);
create index if not exists idx_reports_uploaded_by on public.laboratory_reports (uploaded_by);
create index if not exists idx_notifications_report on public.notifications (report_id);
create index if not exists idx_pap_granted_by on public.patient_access_permissions (granted_by);
create index if not exists idx_approvals_reviewer on public.report_approvals (reviewer_id);
create index if not exists idx_history_changed_by on public.report_processing_history (changed_by);
create index if not exists idx_tokens_patient on public.secure_report_access_tokens (patient_id);
commit;
