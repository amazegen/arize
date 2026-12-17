\set ON_ERROR_STOP on
-- Run after tests/db-bootstrap.sql, supabase/schema.sql, the billing migrations,
-- 20261106220254_mainline_membership_launch.sql and
-- 20261216180000_align_core_friday_reflection_week.sql on a disposable local cluster.
begin;
grant usage on schema public to authenticated;
grant select on public.friday_reflections to authenticated;
insert into auth.users(id) values('2d6e5bed-2a98-4c8a-a588-6c835370513a');
insert into public.profiles(id) values('2d6e5bed-2a98-4c8a-a588-6c835370513a') on conflict do nothing;
-- Sunday that starts the current week, and the Sunday before it.
create temp table fixture_weeks as select (date_trunc('week',now()+interval '1 day')-interval '1 day')::date as this_sunday;
grant select on fixture_weeks to authenticated;
insert into public.friday_reflections(user_id,content,week_of)
 select '2d6e5bed-2a98-4c8a-a588-6c835370513a'::uuid,'current week',this_sunday from fixture_weeks union all
 select '2d6e5bed-2a98-4c8a-a588-6c835370513a'::uuid,'last week',this_sunday-7 from fixture_weeks;
update public.membership_launch set enabled=true,stripe_mode='test';
set local role authenticated;
set local request.jwt.claim.sub='2d6e5bed-2a98-4c8a-a588-6c835370513a';
do $$ begin
 if arize_billing_private.has_plus() then raise exception 'Fixture user unexpectedly has Plus'; end if;
 if not exists(select 1 from public.friday_reflections where content='current week') then raise exception 'Core cannot see the current Sunday-start week reflection'; end if;
 if exists(select 1 from public.friday_reflections where content='last week') then raise exception 'Core can see last week''s reflection'; end if;
end $$;
reset role;
update public.membership_launch set enabled=false;
set local role authenticated;
set local request.jwt.claim.sub='2d6e5bed-2a98-4c8a-a588-6c835370513a';
do $$ begin
 if (select count(*) from public.friday_reflections) <> 2 then raise exception 'Billing off must show full reflection history'; end if;
end $$;
reset role;
rollback;
\echo Friday reflection window assertions passed (transaction rolled back).
