-- S-60 (24 Dec 2026): the league bot gives real transfer advice, so ask_facts() (0144) also returns the wage cap, the transfer window and each club's
-- release fees, all of which every manager already sees in the Office. Nothing else changes. Safe to re-run.

create or replace function public.ask_facts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clubs', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'short', short_name, 'manager', manager_name) order by code) from public.clubs where status = 'active'),
    'players', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'pos', position, 'off', offense, 'def', defense, 'value', value, 'club', club) order by id) from public.players),
    'rounds', (select jsonb_agg(jsonb_build_object('week', week, 'kind', kind, 'table', counts_for_ladder)) from public.rounds),
    'office', (select jsonb_build_object('cap', cap, 'open', window_open and now() >= coalesce(opens_at, now()) and now() < coalesce(closes_at, 'infinity'), 'closes', closes_at, 'anytime', signings_anytime,
        'over_limit', over_limit) from public.office_settings where id = 1),
    'fees', (select coalesce(jsonb_object_agg(club, fee), '{}') from (select club, sum(fee) as fee from public.office_release_fees where cleared_at is null group by club) x),
    'points', (select coalesce(jsonb_agg(jsonb_build_object('club', club, 'points', points, 'reason', reason)), '[]') from public.points_adjustments where undone_at is null),
    'fixtures', (select jsonb_agg(jsonb_build_object('id', f.id, 'week', f.week, 'home', f.home, 'away', f.away, 'at', f.starts_at, 'cup', f.cup, 'stage', f.stage,
        -- an hour after kick-off, so a match people are still watching is never given away
        'result', case when f.starts_at < now() - interval '1 hour' then (select jsonb_build_object('home', r.summary->'home', 'away', r.summary->'away', 'cards', r.summary->'cards', 'players',
            (select jsonb_object_agg(p.key, (select jsonb_object_agg(s.key, s.value) from jsonb_each(p.value) s where s.key in ('min', 'r', 'g', 'a', 'sh', 'xg', 'kp', 'tk', 'int', 'sv', 'yc', 'rc') and s.value <> '0'))
             from jsonb_each(r.summary->'players') p))
                                                                         from public.results r where r.fixture = f.id) end) order by f.starts_at)
      from public.fixtures f where f.week <> 99 and f.starts_at is not null and not coalesce(f.postponed, false)))
$$;
revoke all on function public.ask_facts() from public, anon, authenticated;
grant execute on function public.ask_facts() to service_role;
