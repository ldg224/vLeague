-- Simulate locks the week (user, 5 Dec 2026). Simulating a match before its week's line-up lock used to stop with "Simulate
-- after that". Now the Editor locks the week first: its lock time moves to now and lock_due_weeks() copies every club's
-- submitted sheet (or a random XI) into week_sheets, exactly as the timed lock does, so the match plays the managers' line-ups.
-- Managers can't change a sheet after that. A week that is already locked is left as it is. Additive and safe to re-run.
-- Needs 0005, 0104 (lock_due_weeks).
create or replace function public.office_lock_week(p_week int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare at timestamptz;
begin
  if not public.is_office() then raise exception 'Only the league office can lock a week.'; end if;
  select locked_at into at from public.deadlines where week = p_week for update;
  if not found then raise exception 'Week % has no line-up deadline yet. Add a kick-off to the week and it gets one.', p_week; end if;
  if at is not null then return at; end if;
  update public.deadlines set locks_at = least(locks_at, now()) where week = p_week;
  perform public.lock_due_weeks();
  select locked_at into at from public.deadlines where week = p_week;
  return at;
end $$;
revoke all on function public.office_lock_week(int) from public, anon;
grant execute on function public.office_lock_week(int) to authenticated;
