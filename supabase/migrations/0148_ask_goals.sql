-- S-60 (25 Dec 2026): the league bot can answer who scored and when, the Summer Cup groups, past champions and how many free releases are left.
--   ask_facts()  as 0147, and also each match's goals and best player, the cup groups and the honours in History.
--   ask_start()  as 0147, and also the asker's free releases left (counted as office_state() does).
-- Additive. Safe to re-run.

create or replace function public.ask_facts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clubs', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'short', short_name, 'manager', manager_name) order by code) from public.clubs where status = 'active'),
    'players', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'pos', position, 'off', offense, 'def', defense, 'value', value, 'club', club) order by id) from public.players),
    'rounds', (select jsonb_agg(jsonb_build_object('week', week, 'kind', kind, 'table', counts_for_ladder, 'locks', (select d.locks_at from public.deadlines d where d.week = r.week))) from public.rounds r),
    'office', (select jsonb_build_object('cap', cap, 'open', window_open and now() >= coalesce(opens_at, now()) and now() < coalesce(closes_at, 'infinity'), 'closes', closes_at, 'anytime', signings_anytime,
        'over_limit', over_limit) from public.office_settings where id = 1),
    'fees', (select coalesce(jsonb_object_agg(club, fee), '{}') from (select club, sum(fee) as fee from public.office_release_fees where cleared_at is null group by club) x),
    -- who went where, oldest first (to: null = released), because a ban follows the player (js/simulate.js, suspensions)
    'moves', (select coalesce(jsonb_agg(jsonb_build_object('at', m.made_at, 'player', x.player, 'to', x.dest) order by m.made_at), '[]') from public.office_moves m
      cross join lateral (select unnest(m.players_in) as player, m.club as dest union all select unnest(m.players_out), m.other_club) x where m.undone_at is null),
    'cup_groups', (select coalesce(jsonb_agg(jsonb_build_object('cup', cup, 'grp', grp, 'club', club) order by grp, seed), '[]') from public.cup_groups),
    'honours', (select coalesce(jsonb_agg(jsonb_build_object('league', l.name, 'season', s.name, 'comp', c.name, 'place', a.place, 'club', a.club, 'past', t.name, 'manager', t.manager_name) order by l.sort, s.sort, c.sort, a.place desc), '[]')
      from public.history_awards a join public.history_seasons s on s.id = a.season left join public.history_leagues l on l.id = s.league
      left join public.history_competitions c on c.id = a.competition left join public.history_past_teams t on t.id = a.past_team),
    'points', (select coalesce(jsonb_agg(jsonb_build_object('club', club, 'points', points, 'reason', reason)), '[]') from public.points_adjustments where undone_at is null),
    'fixtures', (select jsonb_agg(jsonb_build_object('id', f.id, 'week', f.week, 'home', f.home, 'away', f.away, 'at', f.starts_at, 'cup', f.cup, 'stage', f.stage,
        -- an hour after kick-off, so a match people are still watching is never given away
        'result', case when f.starts_at < now() - interval '1 hour' then (select jsonb_build_object('home', r.summary->'home', 'away', r.summary->'away', 'cards', r.summary->'cards', 'stats', r.summary->'stats', 'motm', r.summary->'motm',
            'goals', (select jsonb_agg(jsonb_build_object('team', g->'team', 'who', g->'scorer_name', 'min', g->'minute', 'by', g->'assist_name', 'pen', g->'pen', 'og', g->'own_goal')) from jsonb_array_elements(coalesce(nullif(r.summary->'goals', 'null'), '[]')) g), 'players',
            (select jsonb_object_agg(p.key, (select jsonb_object_agg(s.key, s.value) from jsonb_each(p.value) s where s.key in ('min', 'r', 'g', 'a', 'sh', 'xg', 'kp', 'tk', 'int', 'sv', 'yc', 'rc') and s.value <> '0'))
             from jsonb_each(r.summary->'players') p))
                                                                         from public.results r where r.fixture = f.id) end) order by f.starts_at)
      from public.fixtures f where f.week <> 99 and f.starts_at is not null and not coalesce(f.postponed, false)))
$$;
revoke all on function public.ask_facts() from public, anon, authenticated;
grant execute on function public.ask_facts() to service_role;

create or replace function public.ask_start() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  per_person constant int := 30;  everyone constant int := 450;
  me public.profiles; mine int; total int; sheet jsonb; log jsonb; items jsonb;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role not in ('manager', 'office') then return jsonb_build_object('error', 'Only managers can ask the league bot.'); end if;
  perform pg_advisory_xact_lock(hashtext('ask_start'));   -- one at a time, so two quick questions can't both take the last one
  delete from public.ask_uses where asked_at < now() - interval '2 days';
  select count(*) filter (where user_id = me.id), count(*) into mine, total from public.ask_uses where asked_at > now() - interval '1 day';
  if (select count(*) from public.ask_log l where l.user_id = me.id and l.blocked and l.asked_at > now() - interval '1 day') >= 3 then
    return jsonb_build_object('error', 'The league bot is paused for you until tomorrow, after three blocked questions.', 'left', 0); end if;
  if mine >= per_person then return jsonb_build_object('error', format('That’s your %s questions for today. Ask again tomorrow.', per_person), 'left', 0); end if;
  if total >= everyone then return jsonb_build_object('error', 'The league has used all of today’s questions. Ask again tomorrow.', 'left', 0); end if;
  insert into public.ask_uses (user_id) values (me.id);
  select jsonb_build_object('formation', s.formation, 'lineup', s.lineup, 'bench', s.bench, 'captain', s.captain, 'tactics', s.tactics)
    into sheet from public.team_sheets s where s.club = me.club;
  if me.club is not null then
    select jsonb_agg(jsonb_build_object('week', w.week, 'formation', w.formation, 'tactics', w.tactics, 'random', w.random, 'boost', w.boost, 'items', w.items) order by w.week)
      into log from public.week_sheets w where w.club = me.club and w.locked_at is not null;
    -- what is left of each match item, by the same count as the team sheet's (item_uses, 0104)
    select jsonb_object_agg(i.item, greatest(0, i.n - (select count(*) from public.item_uses(me.club) u where u.item = i.item)))
      into items from (select item, count(*) as n from public.club_items where club = me.club and item = any (public.match_item_codes()) group by item) i;
  end if;
  return jsonb_build_object('user', me.id, 'club', me.club, 'sheet', sheet, 'left', per_person - mine - 1, 'log', log, 'items', coalesce(items, '{}'),
    'releases', case when me.club is not null then (select greatest(0, o.releases_per_window + public.office_release_extra(me.club) - (select count(*) from public.office_moves v
      where v.club = me.club and v.kind = 'release' and v.undone_at is null and v.made_at >= public.office_releases_start())) from public.office_settings o where o.id = 1) end,
    'boosts', case when me.club is not null then greatest(0, public.boost_allowance(me.club) - (select count(*) from public.boost_weeks(me.club))) end);
end $$;
revoke all on function public.ask_start() from public, anon;
grant execute on function public.ask_start() to authenticated;
