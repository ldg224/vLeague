-- Finals matches before the teams are known (the user, 4 Dec 2026): a match can have a name ("Game 1") and, for either
-- side, words instead of a club ("Winner Game 1"). The office picks the real club later; then the club shows, and the
-- match's name stays. Safe to re-run.
alter table public.fixtures add column if not exists name text;
alter table public.fixtures add column if not exists home_label text;
alter table public.fixtures add column if not exists away_label text;
alter table public.fixtures drop constraint if exists fixtures_name_len;
alter table public.fixtures add constraint fixtures_name_len check (name is null or char_length(name) between 1 and 40);
alter table public.fixtures drop constraint if exists fixtures_labels_len;
alter table public.fixtures add constraint fixtures_labels_len check ((home_label is null or char_length(home_label) between 1 and 40) and (away_label is null or char_length(away_label) between 1 and 40));

-- A side is a club or words, never neither.
alter table public.fixtures alter column home drop not null;
alter table public.fixtures alter column away drop not null;
alter table public.fixtures drop constraint if exists fixtures_side_named;
alter table public.fixtures add constraint fixtures_side_named check ((home is not null or home_label is not null) and (away is not null or away_label is not null));

-- A match can't be played (no result, no team sheet sim) until both clubs are in.
create or replace function public.result_needs_teams() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (select 1 from public.fixtures f where f.id = new.fixture and (f.home is null or f.away is null)) then
    raise exception 'pick both clubs before this match is played';
  end if;
  return new;
end $$;
revoke all on function public.result_needs_teams() from public, anon, authenticated;
drop trigger if exists results_need_teams on public.results;
create trigger results_need_teams before insert or update on public.results for each row execute function public.result_needs_teams();

-- Fixture ids hold the clubs' codes; a side with no club yet is "tbc" (gf-tbc-tbc, then gf-ade-neg once the clubs are in).
create or replace function public.fixture_ids_by_round() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is not null and not public.is_office() then raise exception 'only the league office can renumber fixtures'; end if;

  create temp table if not exists _fx_map (old text primary key, new text not null) on commit drop;
  delete from _fx_map;
  insert into _fx_map (old, new)
  with wk as (
    select week from public.fixtures where week <> 99 union select week from public.rounds where week <> 99
  ), lab as (
    select w.week, r.kind, r.name, coalesce(r.numbered, true) as numbered, r.number_override,
           case when r.kind = 'preseason' then 'p'
                when (r.numbered = false or r.kind = 'finals') and (r.name ~* 'grand|semi' or r.kind = 'finals') then 'f'
                when coalesce(r.numbered, true) then 'r'
                else 'x' end as cat
    from wk w left join public.rounds r on r.week = w.week
  ), coded as (
    select week, case cat
      when 'p' then 'p' || row_number() over (partition by cat order by week)
      when 'r' then 'r' || coalesce(number_override, row_number() over (partition by cat order by week))
      when 'f' then case when name ~* 'grand' then 'gf' when name ~* 'elimination' then 'ef' when name ~* 'third' then 'tp' else 'sf' end
      else 'w' || week end as code
    from lab
  ), base as (
    select f.id, c.code || '-' || coalesce(lower(f.home), 'tbc') || '-' || coalesce(lower(f.away), 'tbc') as b,
           row_number() over (partition by c.code || '-' || coalesce(lower(f.home), 'tbc') || '-' || coalesce(lower(f.away), 'tbc') order by f.starts_at nulls last, f.id) as k
    from public.fixtures f join coded c on c.week = f.week
  )
  select id, b || case when k > 1 then '-' || k else '' end from base
  where id <> b || case when k > 1 then '-' || k else '' end;
  get diagnostics n = row_count;
  if n = 0 then return 0; end if;

  -- remember the old ids (an id that is now a current fixture's again is no alias any more)
  delete from public.fixture_aliases a using _fx_map m where a.old = m.new;
  -- two steps, so a new id can take an old one that is itself moving
  update public.fixtures f set id = 'tmp-' || substr(md5(m.old), 1, 24) from _fx_map m where f.id = m.old;
  update public.fixtures f set id = m.new from _fx_map m where f.id = 'tmp-' || substr(md5(m.old), 1, 24);

  insert into public.fixture_aliases (old, fixture) select m.old, m.new from _fx_map m where not exists (select 1 from public.fixtures f where f.id = m.old)
    on conflict (old) do update set fixture = excluded.fixture, renamed_at = now();
  update public.user_settings s set prefs = jsonb_set(s.prefs, '{revealed}',
      (select coalesce(jsonb_agg(coalesce(m.new, x)), '[]'::jsonb) from jsonb_array_elements_text(s.prefs -> 'revealed') x left join _fx_map m on m.old = x))
    where jsonb_typeof(s.prefs -> 'revealed') = 'array' and exists (select 1 from jsonb_array_elements_text(s.prefs -> 'revealed') x join _fx_map m on m.old = x);
  -- (mail_accounts is a view over user_settings, so it follows)

  -- Goal of the Week: a candidate carries its fixture and its key "<fixture>:<goal id>"; finalists and votes hold keys
  update public.gotw_rounds g set candidates = (
      select coalesce(jsonb_agg(case when m.new is null then e else e || jsonb_build_object('fixture', m.new, 'key', m.new || ':' || split_part(e ->> 'key', ':', 2)) end order by o), '[]'::jsonb)
      from jsonb_array_elements(g.candidates) with ordinality as t(e, o) left join _fx_map m on m.old = e ->> 'fixture')
    where exists (select 1 from jsonb_array_elements(g.candidates) e join _fx_map m on m.old = e ->> 'fixture');
  update public.gotw_rounds g set finalists = (
      select coalesce(array_agg(coalesce(m.new || ':' || split_part(x, ':', 2), x) order by o), '{}')
      from unnest(g.finalists) with ordinality as t(x, o) left join _fx_map m on m.old = split_part(x, ':', 1))
    where exists (select 1 from unnest(g.finalists) x join _fx_map m on m.old = split_part(x, ':', 1));
  update public.gotw_votes v set pick = m.new || ':' || split_part(v.pick, ':', 2) from _fx_map m where m.old = split_part(v.pick, ':', 1);

  return n;
end $$;
revoke all on function public.fixture_ids_by_round() from public, anon;
grant execute on function public.fixture_ids_by_round() to authenticated;

-- Stakes: a match gets lines, odds and a place on the slate only once both clubs are in (a final whose sides are still words has none).
-- The bodies are the live ones (0074, 0090, 0090), each with only the two-clubs condition added.
CREATE OR REPLACE FUNCTION public.stakes_make_week(p_week integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.stakes_settings := public.stakes_cfg(); lk timestamptz := public.stakes_round_lock(p_week); have int; need int; added int := 0; r record; usual numeric; per_match int;
begin
  if not c.betting_open or lk is null or lk <= now() then return 0; end if;
  if exists (select 1 from public.rounds where week = p_week and kind = 'preseason') then return 0; end if;   -- preseason rounds have no stakes
  if lk - make_interval(days => c.lines_days) > now() then return 0; end if;                                  -- not out yet: lines_days before the first game
  -- every open match gets a win / draw / win pick for the game predictors; they never count towards the round's limit
  if c.score_all then
    insert into public.stakes_lines (fixture, kind, featured)
    select f.id, 'result', false from public.fixtures f
    where f.week = p_week and not f.postponed and f.starts_at is not null and f.home is not null and f.away is not null
      and not exists (select 1 from public.stakes_lines l where l.fixture = f.id and l.kind in ('score', 'result'))
    on conflict do nothing;
  end if;
  select count(*)::int into have from public.stakes_lines l join public.fixtures f on f.id = l.fixture where f.week = p_week and l.kind = 'player';
  need := c.lines_per_week - have;
  if need <= 0 then return 0; end if;
  for r in
    with open_fx as (
      select f.id, f.home, f.away from public.fixtures f where f.week = p_week and not f.postponed and f.starts_at is not null and f.home is not null and f.away is not null
    ), clubs as (
      select o.id as fixture, x.club from open_fx o cross join lateral (values (o.home), (o.away)) x(club)
    ), sheets as (
      select cl.fixture, cl.club,
             coalesce((select ws.lineup from public.week_sheets ws where ws.week = p_week and ws.club = cl.club and ws.lineup <> '{}'::jsonb),
                      (select s.sheet -> 'lineup' from public.submitted_sheets s where s.week = p_week and s.club = cl.club)) as lineup
      from clubs cl
    ), pool as (
      -- a submitted team sheet gives the starters; until it is in, the whole squad is the pool (a player who does not start is refunded)
      select sh.fixture, p.id as player_id, p.position, p.value
      from sheets sh, jsonb_each_text(sh.lineup) e join public.players p on p.id = e.value
      where sh.lineup is not null and sh.lineup <> '{}'::jsonb
      union all
      select sh.fixture, p.id, p.position, p.value
      from sheets sh join public.players p on p.club = sh.club
      where sh.lineup is null or sh.lineup = '{}'::jsonb
    ), picked as (
      select po.*, o.opts[1 + abs(hashtext(po.player_id || ':' || p_week)) % cardinality(o.opts)] as stat
      from pool po
      cross join lateral (select array(select s from unnest(case po.position when 'GK' then array['sv'] when 'DEF' then array['tk'] when 'MID' then array['pas'] else array['sot', 'g', 'sh'] end) s
                                       where s = any (c.stats)) as opts) o
      where cardinality(o.opts) > 0
    )
    select s.* from picked s
    where not exists (select 1 from public.stakes_lines l where l.fixture = s.fixture and l.player_id = s.player_id)
    order by s.value desc, s.player_id
  loop
    exit when added >= need;
    select count(*)::int into per_match from public.stakes_lines where fixture = r.fixture and kind = 'player';
    if per_match >= c.lines_per_match then continue; end if;
    usual := public.stakes_usual(r.player_id, r.position, r.stat);
    insert into public.stakes_lines (fixture, kind, player_id, stat, line)
    values (r.fixture, 'player', r.player_id, r.stat, greatest(0.5, floor(usual * (1 + c.line_adjust / 100.0)) + 0.5))
    on conflict do nothing;
    if found then added := added + 1; end if;
  end loop;
  return added;
end $function$;

CREATE OR REPLACE FUNCTION public.stakes_price_week(p_week integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.stakes_settings := public.stakes_cfg(); r record; o record; n int := 0; keep numeric := 1 - c.result_margin / 100.0;
begin
  for r in select l.id, f.id as fixture from public.stakes_lines l join public.fixtures f on f.id = l.fixture
           where f.week = p_week and l.kind = 'result' and f.starts_at > now() and not coalesce(f.postponed, false) and f.home is not null and f.away is not null loop
    select * into o from public.stakes_site_odds(r.fixture);
    if o.ph is null then continue; end if;
    update public.stakes_lines set p_home = round(o.ph, 4), p_draw = round(o.pd, 4), p_away = round(o.pa, 4),
      mult_home = least(c.result_max_mult, greatest(1.05, round(keep / greatest(o.ph, .0001), 2))),
      mult_draw = least(c.result_max_mult, greatest(1.05, round(keep / greatest(o.pd, .0001), 2))),
      mult_away = least(c.result_max_mult, greatest(1.05, round(keep / greatest(o.pa, .0001), 2)))
    where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.stakes_slate()
 RETURNS TABLE(line_id bigint, kind text, featured boolean, fixture text, week integer, home text, away text, starts_at timestamp with time zone, locks_at timestamp with time zone, player_id text, player_name text, team text, pos text, stat text, line numeric, usual numeric, usual_n integer, usual_src text, usual_pre integer, usual_mins integer, mult_home numeric, mult_draw numeric, mult_away numeric, p_home numeric, p_draw numeric, p_away numeric, my_side text, my_result text, my_home integer, my_away integer, my_stake integer, my_status text, my_mult numeric, my_mult2 numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c public.stakes_settings := public.stakes_cfg(); w int;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'sign in first'; end if;
  if not c.visible and not public.is_office() then raise exception 'Stakes is not open yet'; end if;
  for w in select x.week from public.fixtures x where not x.postponed and x.starts_at is not null group by x.week
           having min(x.starts_at) > now() and min(x.starts_at) - make_interval(days => c.lines_days) <= now() order by 1 loop
    perform public.stakes_make_week(w);
  end loop;
  for w in select x.week from public.fixtures x where not x.postponed and x.starts_at is not null group by x.week
           having max(x.starts_at) > now() and min(x.starts_at) - make_interval(days => c.lines_days) <= now() order by 1 loop
    perform public.stakes_price_week(w);
  end loop;
  return query
    with live as (
      select x.week as wk, public.stakes_round_lock(x.week) as lk from public.fixtures x
      where not x.postponed and x.starts_at is not null and not exists (select 1 from public.rounds r where r.week = x.week and r.kind = 'preseason')
      group by x.week
      having min(x.starts_at) - make_interval(days => c.lines_days) <= now()
         and bool_or(not public.stakes_match_over(x.starts_at, x.postponed) or not exists (select 1 from public.results rs where rs.fixture = x.id))
    )
    select l.id, l.kind, l.featured, f.id, f.week, f.home, f.away, f.starts_at, lv.lk,
           l.player_id, p.name, p.club, p.position, l.stat, l.line,
           round(ui.val, 1), ui.n, ui.src, ui.pre, ui.mins,
           l.mult_home, l.mult_draw, l.mult_away, l.p_home, l.p_draw, l.p_away,
           k.side, k.result, k.pred_home, k.pred_away, k.stake, k.status, k.mult, k.mult2
    from public.stakes_lines l
    join public.fixtures f on f.id = l.fixture
    join live lv on lv.wk = f.week
    left join public.players p on p.id = l.player_id
    left join lateral public.stakes_usual_info(l.player_id, p.position, l.stat) ui on l.kind = 'player'
    left join public.stakes_picks k on k.line_id = l.id and k.user_id = me
    where not f.postponed and f.home is not null and f.away is not null and (l.kind = 'player' or c.score_all)
    order by f.week, l.kind desc, p.value desc nulls last, f.starts_at, l.id;
end $function$;
