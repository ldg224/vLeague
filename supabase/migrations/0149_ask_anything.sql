-- S-60 (25 Dec 2026, the user: "answer pretty much any question that a manager should be able to know about"): the league bot can see whatever the asker can
-- open on the site, and nothing more.
--   ask_facts()  as 0148, and also grounds and mottos, line-ups the match page shows, moves in full, cap averages, league news, Goal of the Week, open Stakes.
--                Nothing here is private to a club: other clubs' tactics, items, offers, picks and private posts are left out.
--   ask_start()  as 0148, and also the asker's own Coins, picks, trade offers and waiting moves, and the titles of posts sent only to their club.
-- Additive. Safe to re-run.

create or replace function public.ask_facts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clubs', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'short', short_name, 'manager', manager_name, 'stadium', stadium, 'motto', motto) order by code) from public.clubs where status = 'active'),
    'players', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'pos', position, 'off', offense, 'def', defense, 'value', value, 'club', club) order by id) from public.players),
    'rounds', (select jsonb_agg(jsonb_build_object('week', week, 'kind', kind, 'name', name, 'byes', byes, 'table', counts_for_ladder, 'locks', (select d.locks_at from public.deadlines d where d.week = r.week))) from public.rounds r),
    'office', (select jsonb_build_object('cap', cap, 'open', window_open and now() >= coalesce(opens_at, now()) and now() < coalesce(closes_at, 'infinity'), 'closes', closes_at, 'anytime', signings_anytime,
        'over_limit', over_limit) from public.office_settings where id = 1),
    'fees', (select coalesce(jsonb_object_agg(club, fee), '{}') from (select club, sum(fee) as fee from public.office_release_fees where cleared_at is null group by club) x),
    -- who went where, oldest first (to: null = released), because a ban follows the player (js/simulate.js, suspensions)
    'moves', (select coalesce(jsonb_agg(jsonb_build_object('at', m.made_at, 'kind', m.kind, 'from', x.src, 'player', x.player, 'to', x.dest) order by m.made_at), '[]') from public.office_moves m
      cross join lateral (select unnest(m.players_in) as player, m.club as dest, m.other_club as src union all select unnest(m.players_out), case when m.kind = 'trade' then m.other_club end, m.club) x where m.undone_at is null),
    -- the rest of what every manager can already open on the site
    'postponed', (select coalesce(jsonb_agg(jsonb_build_object('week', week, 'home', home, 'away', away)), '[]') from public.fixtures where postponed),
    'caps', (select coalesce(jsonb_agg(jsonb_build_object('club', x.club, 'played', x.played, 'avg_over', x.avg_over, 'points', x.points)), '[]') from public.office_cap_sums() x),
    -- line-ups the match page shows: each club's last three locked ones and any already submitted for a round to come. Never tactics, boosts or items.
    'lineups', (select coalesce(jsonb_agg(jsonb_build_object('week', w.week, 'club', w.club, 'formation', w.formation, 'lineup', w.lineup, 'captain', w.captain, 'random', w.random)), '[]')
      from (select s.*, row_number() over (partition by s.club order by f.starts_at desc) as n from public.week_sheets s join public.fixtures f on f.week = s.week and s.club in (f.home, f.away)
            where s.locked_at is not null and s.week <> 99 and not coalesce(f.postponed, false)) w where w.n <= 3),
    'submitted', (select coalesce(jsonb_agg(jsonb_build_object('week', d.week, 'club', x.club, 'formation', x.formation, 'lineup', x.lineup, 'captain', x.captain)), '[]')
      from public.deadlines d cross join lateral public.submitted_lineups(d.week, (select array_agg(code) from public.clubs where status = 'active')) x where d.locked_at is null and d.week <> 99),
    'news', (select coalesce(jsonb_agg(jsonb_build_object('at', n.created_at, 'title', n.title, 'body', left(n.body, 700)) order by n.id desc), '[]')
      from (select * from public.news where audience is null and kind = 'post' order by id desc limit 8) n),
    'gotw', (select coalesce(jsonb_agg(jsonb_build_object('week', g.week, 'status', g.status, 'closes', g.closes_at, 'finalists', (select jsonb_agg(jsonb_build_object('who', c->'scorerName', 'team', c->'team', 'minute', c->'minute', 'home', c->'home', 'away', c->'away',
        'votes', case when g.status = 'closed' or g.closes_at <= now() then (select count(*) from public.gotw_votes v where v.week = g.week and v.pick = c->>'key') end)) from jsonb_array_elements(g.candidates) c where c->>'key' = any (g.finalists))) order by g.week), '[]')
      from public.gotw_rounds g where g.status <> 'picking'),
    'stakes', (select jsonb_build_object('on', s.visible and s.betting_open, 'start', s.start_coins, 'daily', s.daily_topup, 'pays', s.multiplier, 'min', s.min_stake, 'days', s.lines_days,
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('fixture', l.fixture, 'kind', l.kind, 'player', l.player_id, 'stat', l.stat, 'line', l.line, 'ph', l.p_home, 'pd', l.p_draw, 'pa', l.p_away, 'mh', l.mult_home, 'md', l.mult_draw, 'ma', l.mult_away)), '[]')
          from public.stakes_lines l join public.fixtures f on f.id = l.fixture where f.starts_at > now() and l.featured)) from public.stakes_settings s where s.id = 1 and s.visible),
    'cup_groups', (select coalesce(jsonb_agg(jsonb_build_object('cup', cup, 'grp', grp, 'club', club) order by grp, seed), '[]') from public.cup_groups),
    'honours', (select coalesce(jsonb_agg(jsonb_build_object('league', l.name, 'season', s.name, 'comp', c.name, 'place', a.place, 'club', a.club, 'past', t.name, 'manager', t.manager_name) order by l.sort, s.sort, c.sort, a.place desc), '[]')
      from public.history_awards a join public.history_seasons s on s.id = a.season left join public.history_leagues l on l.id = s.league
      left join public.history_competitions c on c.id = a.competition left join public.history_past_teams t on t.id = a.past_team),
    'points', (select coalesce(jsonb_agg(jsonb_build_object('club', club, 'points', points, 'reason', reason)), '[]') from public.points_adjustments where undone_at is null),
    'fixtures', (select jsonb_agg(jsonb_build_object('id', f.id, 'week', f.week, 'home', f.home, 'away', f.away, 'at', f.starts_at, 'cup', f.cup, 'stage', f.stage,
        -- an hour after kick-off, so a match people are still watching is never given away
        'result', case when f.starts_at < now() - interval '1 hour' then (select jsonb_build_object('home', r.summary->'home', 'away', r.summary->'away', 'cards', r.summary->'cards', 'stats', r.summary->'stats', 'motm', r.summary->'motm',
            'goals', (select jsonb_agg(jsonb_build_object('team', g->'team', 'who', g->'scorer_name', 'min', g->'minute', 'by', g->'assist_name', 'pen', g->'pen', 'og', g->'own_goal')) from jsonb_array_elements(coalesce(nullif(r.summary->'goals', 'null'), '[]')) g), 'players',
            (select jsonb_object_agg(p.key, (select jsonb_object_agg(s.key, s.value) from jsonb_each(p.value) s where s.key in ('min', 'r', 'g', 'a', 'sh', 'xg', 'kp', 'tk', 'int', 'sv', 'yc', 'rc', 'sot', 'pas', 'pc', 'clr', 'blk', 'dr', 'gc', 'fl', 'km', 'slot') and s.value <> '0'))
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
  me public.profiles; mine int; total int; sheet jsonb; log jsonb; items jsonb; own jsonb;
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
  -- The asker's own corner of the site, by the same rules as its pages (each table's read policy): their Stakes, offers, waiting moves and private posts (titles only).
  own := jsonb_build_object(
    'coins', (select w.coins from public.stakes_wallets w where w.user_id = me.id),
    'picks', (select jsonb_agg(jsonb_build_object('status', k.status, 'side', coalesce(k.result, k.side), 'stake', k.stake, 'payout', k.payout, 'player', l.player_id, 'stat', l.stat, 'line', l.line, 'home', f.home, 'away', f.away, 'at', f.starts_at) order by k.id desc)
      from (select * from public.stakes_picks where user_id = me.id order by id desc limit 12) k join public.stakes_lines l on l.id = k.line_id join public.fixtures f on f.id = l.fixture),
    'board', (select jsonb_agg(jsonb_build_object('rank', b.rank, 'name', b.name, 'coins', b.coins, 'won', b.won, 'settled', b.settled) order by b.rank) from public.stakes_board() b),
    'offers', (select jsonb_agg(jsonb_build_object('from', o.from_club, 'to', o.to_club, 'give', o.give, 'get', o.get, 'status', o.status, 'at', o.created_at) order by o.id desc)
      from (select * from public.office_offers where me.club in (from_club, to_club) order by id desc limit 10) o),
    'queue', (select jsonb_agg(jsonb_build_object('kind', q.kind, 'player', q.player, 'club', q.club, 'other', q.other_club)) from public.office_queue q where q.status = 'queued' and me.club in (q.club, q.other_club)),
    'posts', (select jsonb_agg(jsonb_build_object('at', n.created_at, 'title', n.title) order by n.id desc) from (select * from public.news where me.club = any (audience) order by id desc limit 5) n));
  return jsonb_build_object('own', own, 'user', me.id, 'club', me.club, 'sheet', sheet, 'left', per_person - mine - 1, 'log', log, 'items', coalesce(items, '{}'),
    'releases', case when me.club is not null then (select greatest(0, o.releases_per_window + public.office_release_extra(me.club) - (select count(*) from public.office_moves v
      where v.club = me.club and v.kind = 'release' and v.undone_at is null and v.made_at >= public.office_releases_start())) from public.office_settings o where o.id = 1) end,
    'boosts', case when me.club is not null then greatest(0, public.boost_allowance(me.club) - (select count(*) from public.boost_weeks(me.club))) end);
end $$;
revoke all on function public.ask_start() from public, anon;
grant execute on function public.ask_start() to authenticated;
