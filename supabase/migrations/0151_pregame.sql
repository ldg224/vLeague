-- S-61: the pre-match show runs before the published time, so the match itself kicks off on it. A match's result and file therefore open 150 seconds
-- before kick-off (KEEP IN STEP with PREGAME in js/dashboard-data.js), and Stakes closes at least 3 minutes before, so nobody can bet on a score that
-- can already be read. stakes_match_over() is unchanged: a match still ends within the hour after kick-off.

-- Bets close first, then the results open.
update public.stakes_settings set lock_minutes = 3 where lock_minutes < 3;
alter table public.stakes_settings alter column lock_minutes set default 3;
alter table public.stakes_settings drop constraint if exists stakes_lock_before_pregame;
alter table public.stakes_settings add constraint stakes_lock_before_pregame check (lock_minutes >= 3);

create or replace function public.match_on_air(p_starts_at timestamptz, p_postponed boolean) returns boolean
language sql stable set search_path = public as $$
  select p_starts_at is not null and not coalesce(p_postponed, false) and p_starts_at - interval '150 seconds' <= now()
$$;
grant execute on function public.match_on_air(timestamptz, boolean) to anon, authenticated;

alter policy results_read on public.results using (
  public.is_office() or exists (select 1 from public.fixtures f where f.id = results.fixture and public.match_on_air(f.starts_at, f.postponed)));

create or replace function public.match_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_office() or exists (
    select 1 from public.fixtures f
    where f.id = regexp_replace(p_name, '\.json\.gz$', '') and public.match_on_air(f.starts_at, f.postponed));
$$;
