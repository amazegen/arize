-- Student-only, opt-in rollout. No school, reviewer or enrollment is enabled here.
do $$ begin
 if to_regclass('public.student_schools') is null then
  raise exception 'Student Edition backend required';
 end if;
end $$;

create table public.student_signup_reviewers (
 user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.student_signup_school_settings (
 school_id uuid primary key references public.student_schools(id) on delete cascade,
 enabled boolean not null default false,
 review_reference text not null check(char_length(trim(review_reference)) between 3 and 200),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now()
);
create table public.student_signup_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 school_id uuid references public.student_schools(id),
 requested_school_name text check(requested_school_name is null or (char_length(trim(requested_school_name)) between 3 and 160 and requested_school_name !~ '[<>\r\n]')),
 preferred_name text not null check(char_length(trim(preferred_name)) between 1 and 50),
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 revision integer not null default 1 check(revision > 0),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 email_status text not null default 'not_applicable' check(email_status in ('not_applicable','pending','sending','accepted','failed')),
 email_attempts integer not null default 0 check(email_attempts between 0 and 3),
 email_lease uuid,
 email_lease_until timestamptz,
 check(school_id is not null or requested_school_name is not null),
 check(status<>'approved' or school_id is not null)
);
create index student_signup_pending on public.student_signup_requests(status,submitted_at,id);
create table public.student_signup_audit (
 id bigint generated always as identity primary key,
 request_id uuid not null references public.student_signup_requests(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 event text not null check(event in ('submitted','approved','declined')),
 review_reference text,
 created_at timestamptz not null default now()
);
alter table public.student_signup_reviewers enable row level security;
alter table public.student_signup_school_settings enable row level security;
alter table public.student_signup_requests enable row level security;
alter table public.student_signup_audit enable row level security;
revoke all on public.student_signup_reviewers,public.student_signup_school_settings,public.student_signup_requests,public.student_signup_audit from public,anon,authenticated;
grant select(id,user_id) on public.student_signup_requests to authenticated;
create policy student_signup_own_status on public.student_signup_requests for select to authenticated
 using(user_id=(select auth.uid()));

-- The explicit reviewer allowlist is provisioned separately for Curtis's verified
-- operator UUID. Other project admins, school staff and counselors cannot approve.
create function student_admin_private.is_signup_reviewer() returns boolean
language sql stable security definer set search_path='' as $$
 select student_admin_private.is_operator() and exists(
  select 1 from public.student_signup_reviewers r join auth.users u on u.id=r.user_id
  where r.user_id=(select auth.uid()) and u.email_confirmed_at is not null and coalesce(u.is_anonymous,false)=false);
$$;
revoke all on function student_admin_private.is_signup_reviewer() from public,anon;
grant execute on function student_admin_private.is_signup_reviewer() to authenticated;
create function public.student_signup_review_allowed() returns boolean
language sql stable security invoker set search_path='' as $$ select student_admin_private.is_signup_reviewer(); $$;
revoke all on function public.student_signup_review_allowed() from public,anon;
grant execute on function public.student_signup_review_allowed() to authenticated;

-- Public directory contains ONLY explicitly opened school IDs/display names.
-- No counselor contact settings, school approvals, membership or counts.
create function public.student_signup_schools() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name,s.id),'[]'::jsonb)
 from public.student_schools s join public.student_signup_school_settings c on c.school_id=s.id where c.enabled;
$$;
revoke all on function public.student_signup_schools() from public;
grant execute on function public.student_signup_schools() to anon,authenticated;

create function public.student_signup_state() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=(select auth.uid()); r public.student_signup_requests;
begin
 if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into r from public.student_signup_requests where user_id=u;
 return jsonb_build_object('emailVerified',exists(select 1 from auth.users where id=u and email_confirmed_at is not null),'accessReady',public.is_active_student(),
  'request',case when r.id is null then null else jsonb_build_object('id',r.id,'schoolId',r.school_id,
   'schoolName',coalesce((select name from public.student_schools where id=r.school_id),r.requested_school_name),
   'requestedSchoolName',r.requested_school_name,'preferredName',r.preferred_name,
   'status',r.status,'revision',r.revision,'submittedAt',r.submitted_at) end);
end $$;
revoke all on function public.student_signup_state() from public,anon;
grant execute on function public.student_signup_state() to authenticated;

create function public.student_request_school_access(p_school uuid,p_name text,p_school_name text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=(select auth.uid()); r public.student_signup_requests;
begin
 if u is null or not exists(select 1 from auth.users where id=u and email_confirmed_at is not null
  and coalesce(is_anonymous,false)=false) then raise exception 'Verify your email first' using errcode='42501'; end if;
 if p_name is null or char_length(trim(p_name)) not between 1 and 50 or p_name ~ '[<>\r\n]' then raise exception 'Invalid preferred name' using errcode='22023'; end if;
 if (p_school is not null and p_school_name is not null) or (p_school is null and (p_school_name is null or char_length(trim(p_school_name)) not between 3 and 160 or p_school_name ~ '[<>\r\n]'))
  then raise exception 'Choose a listed school or enter its name, not both' using errcode='22023'; end if;
 -- Shared lock with the existing enrollment manager prevents an invite racing
 -- an application into two different schools. One immutable request per account
 -- makes repeated submits idempotent and prevents request/school-change spam.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,3));
 if exists(select 1 from public.student_operators where user_id=u)
  or exists(select 1 from public.student_staff_memberships where user_id=u)
  or exists(select 1 from public.student_staff_applications where user_id=u)
  or exists(select 1 from public.student_pilot_memberships where user_id=u)
  then raise exception 'Account already has a reviewed access path' using errcode='42501'; end if;
 select * into r from public.student_signup_requests where user_id=u for update;
 if r.id is not null then
  if r.school_id is not distinct from p_school and r.requested_school_name is not distinct from trim(p_school_name) and r.preferred_name=trim(p_name) and r.status='pending' then return public.student_signup_state(); end if;
  raise exception 'Request already recorded; contact the pilot coordinator' using errcode='23505';
 end if;
 -- Unlisted requests are available only while the pilot is accepting requests.
 -- They create neither a school nor membership. Closing all schools pauses them.
 if (p_school is not null and not exists(select 1 from public.student_signup_school_settings where school_id=p_school and enabled))
  or (p_school is null and not exists(select 1 from public.student_signup_school_settings where enabled))
  then raise exception 'School is not accepting requests' using errcode='22023'; end if;
 insert into public.student_signup_requests(user_id,school_id,requested_school_name,preferred_name) values(u,p_school,trim(p_school_name),trim(p_name)) returning * into r;
 insert into public.student_signup_audit(request_id,actor_id,event) values(r.id,u,'submitted');
 return public.student_signup_state();
end $$;
revoke all on function public.student_request_school_access(uuid,text,text) from public,anon;
grant execute on function public.student_request_school_access(uuid,text,text) to authenticated;

create function public.student_signup_review_queue(p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not student_admin_private.is_signup_reviewer() then raise exception 'Designated reviewer required' using errcode='42501'; end if;
 if p_page is null or p_page not between 0 and 1000 then raise exception 'Invalid page' using errcode='22023'; end if;
 return jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(x)) from (
  select r.id,r.revision,r.preferred_name as "preferredName",u.email,coalesce(s.name,r.requested_school_name) as "schoolName",r.school_id as "schoolId",r.requested_school_name as "requestedSchoolName",
   r.status,r.submitted_at as "submittedAt",r.email_status as "emailStatus",r.email_attempts as "emailAttempts"
  from public.student_signup_requests r join auth.users u on u.id=r.user_id left join public.student_schools s on s.id=r.school_id
  order by (r.status='pending') desc,r.submitted_at desc,r.id limit 51 offset p_page*50
 ) x),'[]'::jsonb));
end $$;
revoke all on function public.student_signup_review_queue(integer) from public,anon;
grant execute on function public.student_signup_review_queue(integer) to authenticated;

create function public.student_review_signup(p_request uuid,p_revision integer,p_approve boolean,p_reference text,p_verified boolean,p_school uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.student_signup_requests; decision text; target_school uuid;
begin
 if not student_admin_private.is_signup_reviewer() then raise exception 'Designated reviewer required' using errcode='42501'; end if;
 if p_approve is null or p_verified is distinct from true or p_reference is null or char_length(trim(p_reference)) not between 3 and 200
  then raise exception 'Verification and review reference required' using errcode='22023'; end if;
 select * into r from public.student_signup_requests where id=p_request;
 if r.id is null then raise exception 'Request not found' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(r.user_id::text,3));
 select * into r from public.student_signup_requests where id=p_request for update;
 decision:=case when p_approve then 'approved' else 'declined' end;
 if r.status=decision and r.revision=p_revision+1 then
  if p_school is not null and r.school_id is distinct from p_school then raise exception 'Reviewed school cannot change on replay' using errcode='40001'; end if;
  return jsonb_build_object('id',r.id,'status',r.status,'revision',r.revision);
 end if;
 if r.status<>'pending' or r.revision is distinct from p_revision then raise exception 'Request changed; refresh before reviewing' using errcode='40001'; end if;
 if not exists(select 1 from auth.users where id=r.user_id and email_confirmed_at is not null and coalesce(is_anonymous,false)=false)
  then raise exception 'Verified student email required' using errcode='42501'; end if;
 if exists(select 1 from public.student_operators where user_id=r.user_id)
  or exists(select 1 from public.student_staff_memberships where user_id=r.user_id)
  or exists(select 1 from public.student_staff_applications where user_id=r.user_id)
  or exists(select 1 from public.student_pilot_memberships where user_id=r.user_id)
  then raise exception 'Account access changed; review enrollment separately' using errcode='40001'; end if;
 if p_approve then
  if r.school_id is not null and p_school is not null and r.school_id<>p_school
   then raise exception 'A listed-school request cannot be reassigned by approval' using errcode='22023'; end if;
  target_school:=coalesce(r.school_id,p_school);
  if target_school is null or not exists(select 1 from public.student_signup_school_settings where school_id=target_school and enabled)
   then raise exception 'School requests are closed' using errcode='22023'; end if;
  insert into public.student_pilot_memberships(user_id,school_id,status,consent_verified_at)
   values(r.user_id,target_school,'active',now());
  insert into public.student_enrollment_audit(student_id,operator_id,school_id,status,review_reference)
   values(r.user_id,(select auth.uid()),target_school,'active',trim(p_reference));
 end if;
 update public.student_signup_requests set school_id=case when p_approve then target_school else school_id end,status=decision,revision=revision+1,reviewed_at=now(),reviewed_by=(select auth.uid()),
  email_status=case when p_approve then 'pending' else 'not_applicable' end where id=r.id;
 insert into public.student_signup_audit(request_id,actor_id,event,review_reference) values(r.id,(select auth.uid()),decision,trim(p_reference));
 return jsonb_build_object('id',r.id,'status',decision,'revision',r.revision+1);
end $$;
revoke all on function public.student_review_signup(uuid,integer,boolean,text,boolean,uuid) from public,anon;
grant execute on function public.student_review_signup(uuid,integer,boolean,text,boolean,uuid) to authenticated;

-- The older invite/activate tool must not bypass the designated-reviewer queue.
create or replace function public.student_manage_enrollment(p_user uuid,p_school uuid,p_status text,p_reference text,p_confirmed boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m public.student_pilot_memberships;
begin
 if not student_admin_private.is_operator() then raise exception 'Operator access required' using errcode='42501'; end if;
 if p_confirmed is distinct from true or p_status not in ('invited','active','revoked') or p_reference is null or char_length(trim(p_reference)) not between 3 and 200 then raise exception 'Verified review reference required' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,3));
 if exists(select 1 from public.student_signup_requests where user_id=p_user and status<>'approved')
  then raise exception 'Use the designated student signup review queue' using errcode='42501'; end if;
 if p_status='active' and exists(select 1 from public.student_signup_requests where user_id=p_user)
  and not student_admin_private.is_signup_reviewer() then raise exception 'Designated reviewer required' using errcode='42501'; end if;
 if exists(select 1 from public.student_operators where user_id=p_user) or exists(select 1 from public.student_staff_memberships where user_id=p_user) or exists(select 1 from public.student_staff_applications where user_id=p_user) then raise exception 'Use a separate student account' using errcode='42501'; end if;
 if not exists(select 1 from public.student_schools where id=p_school) then raise exception 'School not found' using errcode='22023'; end if;
 select * into m from public.student_pilot_memberships where user_id=p_user for update;
 if m.user_id is null then
  if p_status<>'invited' then raise exception 'Invite the student first' using errcode='22023'; end if;
  insert into public.student_pilot_memberships(user_id,school_id,status) values(p_user,p_school,'invited');
 else
  if m.school_id<>p_school or p_status='invited' then raise exception 'Enrollment already exists; school transfers need a separate review' using errcode='22023'; end if;
  update public.student_pilot_memberships set status=p_status,consent_verified_at=case when p_status='active' then now() else consent_verified_at end where user_id=p_user;
 end if;
 insert into public.student_enrollment_audit(student_id,operator_id,school_id,status,review_reference) values(p_user,(select auth.uid()),p_school,p_status,trim(p_reference));
end $$;

create function public.student_signup_school_controls(p_school uuid default null,p_enabled boolean default null,p_reference text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not student_admin_private.is_signup_reviewer() then raise exception 'Designated reviewer required' using errcode='42501'; end if;
 if p_school is not null then
  if p_enabled is null or p_reference is null or char_length(trim(p_reference)) not between 3 and 200 then raise exception 'Verified school review required' using errcode='22023'; end if;
  insert into public.student_signup_school_settings(school_id,enabled,review_reference,updated_by) values(p_school,p_enabled,trim(p_reference),(select auth.uid()))
   on conflict(school_id) do update set enabled=excluded.enabled,review_reference=excluded.review_reference,updated_by=excluded.updated_by,updated_at=now();
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'enabled',coalesce(c.enabled,false)) order by s.name,s.id)
  from public.student_schools s left join public.student_signup_school_settings c on c.school_id=s.id),'[]'::jsonb);
end $$;
revoke all on function public.student_signup_school_controls(uuid,boolean,text) from public,anon;
grant execute on function public.student_signup_school_controls(uuid,boolean,text) to authenticated;

-- Prevent pending/declined student requests from becoming adult applications.
create or replace function public.student_apply_staff(p_name text,p_school text,p_role text) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid:=(select auth.uid());
begin
 if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,3));
 if exists(select 1 from public.student_pilot_memberships where user_id=u)
  or exists(select 1 from public.student_signup_requests where user_id=u)
  then raise exception 'Use a separate verified adult staff account' using errcode='42501'; end if;
 if exists(select 1 from public.student_staff_memberships where user_id=u and active) then raise exception 'Account already has staff access'; end if;
 if exists(select 1 from public.student_staff_applications where user_id=u and status='approved') then raise exception 'Contact the operator to restore or change reviewed access'; end if;
 insert into public.student_staff_applications(user_id,display_name,school_name,requested_role) values(u,trim(p_name),trim(p_school),p_role)
 on conflict(user_id) do update set display_name=excluded.display_name,school_name=excluded.school_name,requested_role=excluded.requested_role,
  status='pending',submitted_at=now(),reviewed_at=null,reviewed_by=null where student_staff_applications.status='declined';
end $$;

-- Bounded notification outbox. Only the server can claim/finish, after the
-- designated reviewer authorized the decision. Retry cannot send after revocation.
create function public.student_claim_signup_email(p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.student_signup_requests; token uuid:=gen_random_uuid(); address text;
begin
 select * into r from public.student_signup_requests where id=p_request for update;
 if r.id is null or r.status<>'approved' or r.email_status='accepted' or r.email_attempts>=3 or r.reviewed_at is null or r.reviewed_at < now()-interval '23 hours'
  or r.email_lease_until>now() then return null; end if;
 if not exists(select 1 from public.student_pilot_memberships where user_id=r.user_id and school_id=r.school_id and status='active' and consent_verified_at is not null)
  then return null; end if;
 select email into address from auth.users where id=r.user_id and email_confirmed_at is not null;
 if address is null then return null; end if;
 update public.student_signup_requests set email_status='sending',email_attempts=email_attempts+1,email_lease=token,email_lease_until=now()+interval '2 minutes' where id=r.id;
 return jsonb_build_object('id',r.id,'revision',r.revision,'email',address,'lease',token);
end $$;
create function public.student_finish_signup_email(p_request uuid,p_lease uuid,p_accepted boolean) returns void
language sql security definer set search_path='' as $$
 update public.student_signup_requests set email_status=case when p_accepted then 'accepted' else 'failed' end,email_lease=null,email_lease_until=null
 where id=p_request and email_lease=p_lease and email_status='sending';
$$;
revoke all on function public.student_claim_signup_email(uuid),public.student_finish_signup_email(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.student_claim_signup_email(uuid),public.student_finish_signup_email(uuid,uuid,boolean) to service_role;
