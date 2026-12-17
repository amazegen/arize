-- MAINLINE ONLY. Review/apply separately; this file does not change any database by itself.
-- Core Friday reflection history used a Monday-start week (date_trunc('week')),
-- while goals and the app use a Sunday-start week. A reflection saved under the
-- current Sunday week_of would have been hidden from Core members all week.
-- Use the same Sunday-start window as mainline_goal_window. Plus is unchanged.
drop policy if exists mainline_reflection_window on public.friday_reflections;
create policy mainline_reflection_window on public.friday_reflections as restrictive for select to authenticated
 using((select arize_billing_private.has_plus()) or week_of>=(date_trunc('week',now()+interval '1 day')-interval '1 day')::date);
