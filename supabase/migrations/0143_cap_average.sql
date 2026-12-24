-- Cap penalties from the average wage bill (the user, 24 Dec 2026). Safe to re-run. Needs 0092, 0096 and 0125. Additive.
-- Before: the points came from the wage bill at the moment the office applied them, so a club could play over the cap for weeks and release players
-- at the end for nothing. Now they come from the club's average over its league matches from cap_avg_from (1 January 2027, Melbourne time).
--
--   Recorded  when a week's line-ups lock (deadlines.locked_at is set), every club's wage bill and the cap go into office_cap_bills. Unlocking the
--             week takes them out again. A failure here never stops the lock.
--   Counts    a club's bill in a week counts once for each league match it has that week: not friendlies, cup-only rounds, finals, week 99 or a
--             postponed match (it counts in the week it moves to). A week off does not count.
--   Average   avg(bill - cap) over those matches, below the cap counting as below, through the 0092 ladder (office_penalty_points).
--   Applied   still by the office at the end of the regular season (office_apply_cap_penalties), now from the averages.
--
--   office_cap_averages()   signed in: { cap, from, applied, clubs: [{ club, name, played, left, sum_over, avg_bill, avg_over, points, applied_points }] }
--   office_cap_report() is left as it was (points from the bill now), for pages opened before the update.
-- Season 2's 0140 (not applied) also replaces office_apply_cap_penalties: it must be written again on top of this one.

alter table public.office_settings add column if not exists cap_avg_from timestamptz not null default '2027-01-01 00:00:00+11';

create table if not exists public.office_cap_bills (
  week        int not null,
  club        text not null references public.clubs (code) on update cascade on delete cascade,
  bill        int not null,
  cap         int not null,
  recorded_at timestamptz not null default now(),
  primary key (week, club)
);
alter table public.office_cap_bills enable row level security;
revoke all on public.office_cap_bills from anon, authenticated;

create or replace function public.office_cap_record() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.locked_at is null then
      delete from public.office_cap_bills where week = new.week;
    elsif new.week <> 99 then
      insert into public.office_cap_bills (week, club, bill, cap)
      select new.week, cl.code, public.office_bill(cl.code), s.cap
      from public.clubs cl cross join public.office_settings s
      where s.id = 1 and cl.status is distinct from 'withdrawn' and cl.status is distinct from 'pending'
      on conflict (week, club) do update set bill = excluded.bill, cap = excluded.cap, recorded_at = excluded.recorded_at;
    end if;
  exception when others then raise warning 'office_cap_record: week % failed: %', new.week, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.office_cap_record() from public, anon, authenticated;
drop trigger if exists deadlines_cap_bills on public.deadlines;
create trigger deadlines_cap_bills after update of locked_at on public.deadlines
  for each row when (old.locked_at is distinct from new.locked_at) execute function public.office_cap_record();

-- One row per club: how many of its league matches are in the average, how many are to come, and the sums.
create or replace function public.office_cap_sums() returns table (club text, name text, played int, togo int, sum_over bigint, avg_bill int, avg_over int, points int)
language sql stable security definer set search_path = public as $$
  with s as (select greatest(cap_avg_from, season_started_at) as since from public.office_settings where id = 1),
  m as (   -- every league match, once for each club in it
    select c.code, f.postponed, b.bill, b.cap, d.locked_at, d.locks_at, exists (select 1 from public.results x where x.fixture = f.id) as done
    from public.fixtures f
    cross join lateral (values (f.home), (f.away)) c(code)
    cross join s
    left join public.rounds r on r.week = f.week
    left join public.deadlines d on d.week = f.week
    left join public.office_cap_bills b on b.week = f.week and b.club = c.code and b.recorded_at >= s.since
    where f.stage is null and f.week <> 99 and coalesce(r.kind, 'regular') = 'regular' and coalesce(r.counts_for_ladder, true)),
  t as (
    select code, count(*) filter (where bill is not null and not coalesce(postponed, false))::int as played,
           count(*) filter (where not done and (coalesce(postponed, false) or (bill is null and locked_at is null and coalesce(locks_at, 'infinity') >= (select since from s))))::int as togo,
           coalesce(sum(bill - cap) filter (where not coalesce(postponed, false)), 0)::bigint as sum_over,
           round(avg(bill) filter (where not coalesce(postponed, false)))::int as avg_bill,
           round(avg(bill - cap) filter (where not coalesce(postponed, false)))::int as avg_over
    from m group by code)
  select cl.code, cl.name, coalesce(t.played, 0), coalesce(t.togo, 0), coalesce(t.sum_over, 0), t.avg_bill, t.avg_over, public.office_penalty_points(t.avg_over)
  from public.clubs cl left join t on t.code = cl.code
  where cl.status is distinct from 'withdrawn' and cl.status is distinct from 'pending'
$$;
revoke all on function public.office_cap_sums() from public, anon, authenticated;

create or replace function public.office_cap_averages() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.office_settings := public.office_cfg();
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  return jsonb_build_object('cap', c.cap, 'from', greatest(c.cap_avg_from, c.season_started_at),
    'applied', exists (select 1 from public.points_adjustments where reason = 'Cap penalty' and undone_at is null),
    'clubs', (select coalesce(jsonb_agg(jsonb_build_object('club', x.club, 'name', x.name, 'played', x.played, 'left', x.togo, 'sum_over', x.sum_over,
                'avg_bill', x.avg_bill, 'avg_over', x.avg_over, 'points', x.points,
                'applied_points', (select sum(a.points)::int from public.points_adjustments a where a.club = x.club and a.reason = 'Cap penalty' and a.undone_at is null))
                order by x.avg_over desc nulls last, x.club), '[]'::jsonb) from public.office_cap_sums() x));
end $$;
revoke all on function public.office_cap_averages() from public, anon;
grant execute on function public.office_cap_averages() to authenticated;

create or replace function public.office_apply_cap_penalties(p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.is_office() then raise exception 'Only the league office can apply cap penalties.'; end if;
  perform 1 from public.office_settings where id = 1 for update;   -- one apply at a time
  if exists (select 1 from public.points_adjustments where reason = 'Cap penalty' and undone_at is null) then
    raise exception 'Cap penalties have already been applied. Undo them first to apply them again.';
  end if;
  with ins as (
    insert into public.points_adjustments (club, points, reason, note, bill, over, created_by)
    select x.club, -x.points, 'Cap penalty', nullif(trim(p_note), ''), x.avg_bill, x.avg_over, auth.uid()
    from public.office_cap_sums() x where x.points > 0
    returning club, points, bill, over)
  select coalesce(jsonb_agg(jsonb_build_object('club', club, 'points', points, 'wage_bill', bill, 'over', over) order by points, club), '[]'::jsonb) into res from ins;
  return res;
end $$;
revoke all on function public.office_apply_cap_penalties(text) from public, anon;
grant execute on function public.office_apply_cap_penalties(text) to authenticated;
