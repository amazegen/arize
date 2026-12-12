-- Synthetic only; included in the disposable Student RLS rollback transaction.
insert into auth.users(id,email,email_confirmed_at) values
 ('d1000000-0000-4000-8000-000000000001','signup-reviewer@example.test',now()),
 ('d1000000-0000-4000-8000-000000000002','signup-pending@example.test',now()),
 ('d1000000-0000-4000-8000-000000000003','signup-other-operator@example.test',now()),
 ('d1000000-0000-4000-8000-000000000004','signup-unconfirmed@example.test',null),
 ('d1000000-0000-4000-8000-000000000005','signup-declined@example.test',now()),
 ('d1000000-0000-4000-8000-000000000006','signup-teacher@example.test',now());
insert into public.student_operators(user_id) values('d1000000-0000-4000-8000-000000000001'),('d1000000-0000-4000-8000-000000000003');
insert into public.student_signup_reviewers values('d1000000-0000-4000-8000-000000000001');
insert into public.student_schools(id,name) values('d2000000-0000-4000-8000-000000000001','Signup open school'),('d2000000-0000-4000-8000-000000000002','Signup closed school');
insert into public.student_staff_memberships(user_id,school_id,role) values('d1000000-0000-4000-8000-000000000006','d2000000-0000-4000-8000-000000000001','teacher');
set local role anon;
do $$ begin
 if public.student_signup_schools()<>'[]'::jsonb then raise exception 'Schools opened automatically'; end if;
 begin perform public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Spoof');raise exception 'Anonymous application allowed';exception when insufficient_privilege then null;end;
 begin perform * from public.student_signup_requests;raise exception 'Anonymous request read allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claim.aal','aal1',true);
select public.student_signup_school_controls('d2000000-0000-4000-8000-000000000001',true,'Synthetic school review');
do $$ begin
 if jsonb_array_length(public.student_signup_schools())<>1 then raise exception 'School selector not allowlisted';end if;
 if (public.student_signup_schools()->0) ? 'counselor_url' or (public.student_signup_schools()->0) ? 'review_reference' then raise exception 'School metadata exposed';end if;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000004',true);
do $$ begin
 begin perform public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Unconfirmed');raise exception 'Unconfirmed student requested';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000002',true);
do $$ begin
 begin perform public.student_request_school_access('d2000000-0000-4000-8000-000000000002','Synthetic');raise exception 'Closed school requested';exception when invalid_parameter_value then null;end;
 perform public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Synthetic');
 perform public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Synthetic');
 if public.is_active_student() then raise exception 'Submission activated student';end if;
 if (select count(id) from public.student_signup_requests)<>1 then raise exception 'Duplicate request or cross-account access';end if;
 if (public.student_signup_state()->'request'->>'status')<>'pending' then raise exception 'Pending state missing';end if;
 if exists(select 1 from public.student_goals) or exists(select 1 from public.student_messages) then raise exception 'Pending request reads private data';end if;
 begin perform public.student_signup_review_queue();raise exception 'Student sees reviewer queue';exception when insufficient_privilege then null;end;
 begin update public.student_pilot_memberships set status='active' where user_id=auth.uid();raise exception 'Student self approves';exception when insufficient_privilege then null;end;
 begin insert into public.student_signup_reviewers values(auth.uid());raise exception 'Student self designates';exception when insufficient_privilege then null;end;
 begin perform public.student_claim_signup_email((public.student_signup_state()->'request'->>'id')::uuid);raise exception 'Student claims email';exception when insufficient_privilege then null;end;
 begin perform public.student_request_school_access('d2000000-0000-4000-8000-000000000002','Changed');raise exception 'Student changes requested school';exception when unique_violation then null;end;
 begin perform public.student_apply_staff('Spoof','School','school_staff');raise exception 'Pending student applies for staff';exception when insufficient_privilege then null;end;
 begin perform email_lease from public.student_signup_requests;raise exception 'Outbox lease exposed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000003',true);
do $$ declare id uuid;begin
 begin perform public.student_signup_review_queue();raise exception 'Other operator sees request queue';exception when insufficient_privilege then null;end;
 begin perform public.student_signup_school_controls('d2000000-0000-4000-8000-000000000002',true,'Spoof');raise exception 'Other operator opens school';exception when insufficient_privilege then null;end;
 begin perform public.student_manage_enrollment('d1000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000001','invited','Bypass attempt',true);raise exception 'Legacy manager bypass';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.student_signup_requests) then raise exception 'Other account reads student requests';end if;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000006',true);
do $$ begin
 begin perform public.student_signup_review_queue();raise exception 'Teacher reads queue';exception when insufficient_privilege then null;end;
 begin perform public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Teacher');raise exception 'Staff applies as student';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
do $$ declare id uuid;begin
 id:=(public.student_signup_review_queue()->'items'->0->>'id')::uuid;
 begin perform public.student_review_signup(id,1,true,'Review',false);raise exception 'Approval without verification';exception when invalid_parameter_value then null;end;
 begin perform public.student_review_signup(id,9,true,'Review',true);raise exception 'Stale approval';exception when serialization_failure then null;end;
 begin perform public.student_review_signup(id,1,true,'Review',true,'d2000000-0000-4000-8000-000000000002');raise exception 'Listed school reassigned by approval';exception when invalid_parameter_value then null;end;
 perform public.student_review_signup(id,1,true,'Synthetic consent reference',true);
 perform public.student_review_signup(id,1,true,'Synthetic consent reference',true);
 begin perform public.student_review_signup(id,1,false,'Contradiction',true);raise exception 'Opposing replay accepted';exception when serialization_failure then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from public.student_signup_audit where event='approved')<>1 then raise exception 'Approval replay duplicated audit';end if;
 if (select count(*) from public.student_enrollment_audit where student_id='d1000000-0000-4000-8000-000000000002')<>1 then raise exception 'Approval replay duplicated enrollment';end if;
 if not exists(select 1 from public.student_pilot_memberships where user_id='d1000000-0000-4000-8000-000000000002' and school_id='d2000000-0000-4000-8000-000000000001' and status='active' and consent_verified_at is not null) then raise exception 'Verified approval not active';end if;
end $$;
set local role service_role;
do $$ declare r jsonb;v_id uuid;begin
 -- Service claims need only the known UUID, never table read grants.
 reset role;
 select id into v_id from public.student_signup_requests where user_id='d1000000-0000-4000-8000-000000000002';
 set local role service_role;
 r:=public.student_claim_signup_email(v_id);
 if r is null or r->>'email'<>'signup-pending@example.test' then raise exception 'Approval outbox unavailable';end if;
 if public.student_claim_signup_email(v_id) is not null then raise exception 'Concurrent email claim accepted';end if;
 perform public.student_finish_signup_email(v_id,(r->>'lease')::uuid,true);
 if public.student_claim_signup_email(v_id) is not null then raise exception 'Accepted email duplicated';end if;
end $$;
reset role;
-- A new declined request never creates enrollment, and cannot self-resubmit.
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000005',true);
select public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Declined synthetic');
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
do $$ declare id uuid;begin
 select (x->>'id')::uuid into id from jsonb_array_elements(public.student_signup_review_queue()->'items') x where x->>'email'='signup-declined@example.test';
 perform public.student_review_signup(id,1,false,'Synthetic school mismatch',true);
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000005',true);
do $$ begin
 if public.is_active_student() then raise exception 'Declined student active';end if;
 begin perform public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Declined synthetic');raise exception 'Declined reapplication spam';exception when unique_violation then null;end;
end $$;
reset role;
-- Enrolled reviewer MFA remains required even with an allowlist row.
insert into auth.mfa_factors values(gen_random_uuid(),'d1000000-0000-4000-8000-000000000001','verified');
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claim.aal','aal1',true);
do $$ begin
 if public.student_signup_review_allowed() then raise exception 'Reviewer bypassed MFA';end if;
 begin perform public.student_signup_review_queue();raise exception 'Reviewer queue bypassed MFA';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.aal','aal2',true);
do $$ begin if not public.student_signup_review_allowed() then raise exception 'Verified reviewer denied';end if;end $$;
-- Revoking approved enrollment does not allow replaying approval to restore it.
select public.student_manage_enrollment('d1000000-0000-4000-8000-000000000002','d2000000-0000-4000-8000-000000000001','revoked','Synthetic revoke',true);
do $$ declare v_id uuid;begin
 select (x->>'id')::uuid into v_id from jsonb_array_elements(public.student_signup_review_queue()->'items') x where x->>'email'='signup-pending@example.test';
 perform public.student_review_signup(v_id,1,true,'Synthetic replay after revoke',true);
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000002',true);
do $$ begin if public.is_active_student() or (public.student_signup_state()->>'accessReady')::boolean then raise exception 'Revoked access remains active';end if;end $$;
reset role;
-- Bounded mail failure/recovery uses leases and never changes approval/access.
insert into auth.users(id,email,email_confirmed_at) values('d1000000-0000-4000-8000-000000000007','signup-mail-retry@example.test',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000007',true);
select public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Email retry synthetic');
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
do $$ declare v_id uuid;begin
 select (x->>'id')::uuid into v_id from jsonb_array_elements(public.student_signup_review_queue()->'items') x where x->>'email'='signup-mail-retry@example.test';
 perform public.student_signup_school_controls('d2000000-0000-4000-8000-000000000001',false,'Synthetic pause');
 begin perform public.student_review_signup(v_id,1,true,'Synthetic review',true);raise exception 'Closed school approval accepted';exception when invalid_parameter_value then null;end;
 perform public.student_signup_school_controls('d2000000-0000-4000-8000-000000000001',true,'Synthetic reopen');
 perform public.student_review_signup(v_id,1,true,'Synthetic review',true);
end $$;
reset role;
do $$ declare v_id uuid; c jsonb;begin
 select id into v_id from public.student_signup_requests where user_id='d1000000-0000-4000-8000-000000000007';
 for i in 1..3 loop
  set local role service_role;
  c:=public.student_claim_signup_email(v_id);
  if c is null then raise exception 'Mail retry missing';end if;
  perform public.student_finish_signup_email(v_id,gen_random_uuid(),true);
  if public.student_claim_signup_email(v_id) is not null then raise exception 'Forged lease releases mail claim';end if;
  perform public.student_finish_signup_email(v_id,(c->>'lease')::uuid,false);
  reset role;
 end loop;
 set local role service_role;
 if public.student_claim_signup_email(v_id) is not null then raise exception 'Unbounded email retry';end if;
 reset role;
 if not exists(select 1 from public.student_pilot_memberships where user_id='d1000000-0000-4000-8000-000000000007' and status='active' and consent_verified_at is not null) then raise exception 'Mail failure revoked access';end if;
end $$;
-- A missing school is an unverified request, never a new school or enrollment.
insert into auth.users(id,email,email_confirmed_at) values
 ('d1000000-0000-4000-8000-000000000008','signup-unlisted@example.test',now()),
 ('d1000000-0000-4000-8000-000000000009','signup-unlisted-decline@example.test',now()),
 ('d1000000-0000-4000-8000-000000000010','signup-unlisted-closed@example.test',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000008',true);
do $$ begin
 begin perform public.student_request_school_access(null,'Synthetic',null);raise exception 'Missing school label accepted';exception when invalid_parameter_value then null;end;
 begin perform public.student_request_school_access(null,'Synthetic','<invalid>');raise exception 'Unsafe school label accepted';exception when invalid_parameter_value then null;end;
 begin perform public.student_request_school_access('d2000000-0000-4000-8000-000000000001','Synthetic','Unlisted synthetic school');raise exception 'Mixed school request accepted';exception when invalid_parameter_value then null;end;
 perform public.student_request_school_access(null,'Synthetic','Unlisted synthetic school');
 perform public.student_request_school_access(null,'Synthetic','Unlisted synthetic school');
 if public.is_active_student() or (public.student_signup_state()->>'accessReady')::boolean then raise exception 'Unlisted request granted access';end if;
 if public.student_signup_state()->'request'->>'schoolId' is not null or public.student_signup_state()->'request'->>'requestedSchoolName'<>'Unlisted synthetic school' then raise exception 'Unlisted state lost';end if;
 begin perform public.student_apply_staff('Synthetic','School','teacher');raise exception 'Unlisted request bypassed student flow';exception when insufficient_privilege then null;end;
 begin perform public.student_request_school_access(null,'Synthetic','Different school');raise exception 'Unlisted request changed itself';exception when unique_violation then null;end;
end $$;
reset role;
do $$ begin
 if exists(select 1 from public.student_schools where name='Unlisted synthetic school') then raise exception 'Unlisted school created automatically';end if;
 if exists(select 1 from public.student_pilot_memberships where user_id='d1000000-0000-4000-8000-000000000008') then raise exception 'Unlisted membership created automatically';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000003',true);
do $$ begin
 begin perform public.student_review_signup((select id from public.student_signup_requests limit 1),1,true,'Spoof',true,'d2000000-0000-4000-8000-000000000001');raise exception 'Other operator resolved school';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
do $$ declare v_id uuid;begin
 select (x->>'id')::uuid into v_id from jsonb_array_elements(public.student_signup_review_queue()->'items') x where x->>'email'='signup-unlisted@example.test';
 if v_id is null then raise exception 'Unlisted request missing from review queue';end if;
 begin perform public.student_review_signup(v_id,1,true,'Verified review',true);raise exception 'Unlisted approval without school accepted';exception when invalid_parameter_value then null;end;
 begin perform public.student_review_signup(v_id,1,true,'Verified review',true,'d2000000-0000-4000-8000-000000000002');raise exception 'Unlisted approval to closed school accepted';exception when invalid_parameter_value then null;end;
 perform public.student_review_signup(v_id,1,true,'Verified school and consent review',true,'d2000000-0000-4000-8000-000000000001');
 perform public.student_review_signup(v_id,1,true,'Verified replay',true,'d2000000-0000-4000-8000-000000000001');
 begin perform public.student_review_signup(v_id,1,true,'Changed replay',true,'d2000000-0000-4000-8000-000000000002');raise exception 'School changed on replay';exception when serialization_failure then null;end;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000008',true);
do $$ begin
 if not public.is_active_student() or public.student_signup_state()->'request'->>'schoolId'<>'d2000000-0000-4000-8000-000000000001' or public.student_signup_state()->'request'->>'requestedSchoolName'<>'Unlisted synthetic school' then raise exception 'Verified school resolution not preserved';end if;
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000009',true);
select public.student_request_school_access(null,'Synthetic decline','Another unlisted school');
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
do $$ declare v_id uuid;begin
 select (x->>'id')::uuid into v_id from jsonb_array_elements(public.student_signup_review_queue()->'items') x where x->>'email'='signup-unlisted-decline@example.test';
 perform public.student_review_signup(v_id,1,false,'School outside pilot',true);
 perform public.student_signup_school_controls('d2000000-0000-4000-8000-000000000001',false,'Pause all requests');
end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000009',true);
do $$ begin if public.is_active_student() or public.student_signup_state()->'request'->>'status'<>'declined' then raise exception 'Unlisted decline granted access';end if;end $$;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000010',true);
do $$ begin
 begin perform public.student_request_school_access(null,'Synthetic paused','Paused unlisted school');raise exception 'Unlisted request bypassed global school pause';exception when invalid_parameter_value then null;end;
end $$;
reset role;
\echo 'Student self-signup, designated review, unlisted schools, outbox and isolation assertions passed.'
