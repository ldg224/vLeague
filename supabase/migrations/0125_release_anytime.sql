-- Release players any time (S-56, the managers' vote of 14 December 2026). Safe to re-run. Needs 0091 to 0096.
--   Releases   go through straight away, window or not. Made while a round is being played, they wait in the queue until it ends.
--   Free ones  office_settings.releases_per_window is now the free releases per SEASON (the column keeps its old name). Past it, the 0096 fee.
--              Releases already made this season count; nobody is charged for past ones.
--   Season     season_started_at: the office starts a new one in the Editor (office_new_season), which starts the count again and clears the fees.
--   Back       a club cannot sign a player it released this season.
--   Finals     from the last regular-season round's line-up lock until the new season starts, squads are locked: no releases, signings or trades.
--   Signings   window only, unless the office switches signings_anytime on. While it is on, a player released this season can only be signed
--              once the next round after his release has been played.
--   Trades     window only, as before.
--   Squad      at least 11 players (was 15); the least of each position is unchanged.

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'office_settings' and column_name = 'season_started_at') then
    alter table public.office_settings add column season_started_at timestamptz not null default '2026-10-01 00:00:00+10';   -- before this season's first release
    update public.office_settings set squad_min = 11 where id = 1;
  end if;
end $$;
alter table public.office_settings add column if not exists signings_anytime boolean not null default false;

-- ---------------------------------------------------------------- when a move may happen

create or replace function public.office_season_start() returns timestamptz
language sql stable security definer set search_path = public as $$
  select season_started_at from public.office_settings where id = 1
$$;
revoke all on function public.office_season_start() from public, anon, authenticated;

-- The finals lock. The last regular round is the last week with a league match that is no final, once finals are on the fixture list after it
-- (so a season planned a few rounds at a time never locks early). Preseason, cup and test matches do not count.
create or replace function public.office_finals_locked() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from (select max(f.week) as week from public.fixtures f left join public.rounds r on r.week = f.week
          where f.stage is null and f.cup is null and f.week <> 99 and coalesce(r.kind, '') <> 'preseason') l
    join public.deadlines d on d.week = l.week
    where coalesce(d.locked_at, d.locks_at) <= now()
      and coalesce(d.locked_at, d.locks_at) > public.office_season_start()
      and exists (select 1 from public.fixtures f where f.stage is not null and f.cup is null and f.week <> 99 and f.week > l.week))
$$;
revoke all on function public.office_finals_locked() from public, anon, authenticated;

create or replace function public.office_no_finals() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.office_finals_locked() then raise exception 'Squads are locked for the finals. Moves start again next season.'; end if;
end $$;
revoke all on function public.office_no_finals() from public, anon, authenticated;

-- 'open' when this kind of move happens now; otherwise why it waits: 'finals', 'round', 'closed' or 'not_yet'.
create or replace function public.office_move_status(p_kind text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.office_finals_locked() then 'finals'
    when public.office_round_live() is not null then 'round'
    when p_kind = 'release' then 'open'
    when p_kind = 'sign' and (select signings_anytime from public.office_settings where id = 1) then 'open'
    else public.office_window_status() end
$$;
revoke all on function public.office_move_status(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- who can sign a released player

-- True while signings are allowed any time and no whole round has been played since his latest release.
create or replace function public.office_registration_wait(p_player text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select signings_anytime from public.office_settings where id = 1), false) and exists (
    select 1
    from (select max(m.made_at) as at from public.office_moves m
          where m.kind = 'release' and m.undone_at is null and p_player = any (m.players_out) and m.made_at >= public.office_season_start()) r
    where r.at is not null and not exists (
      select 1 from public.deadlines d
      where d.week <> 99 and coalesce(d.locked_at, d.locks_at) > r.at and coalesce(d.locked_at, d.locks_at) <= now()
        and exists (select 1 from public.fixtures f where f.week = d.week and f.starts_at is not null and not f.postponed)
        and not exists (select 1 from public.fixtures f where f.week = d.week and f.starts_at is not null and not f.postponed
                        and (not public.stakes_match_over(f.starts_at, f.postponed) or not exists (select 1 from public.results x where x.fixture = f.id)))))
$$;
revoke all on function public.office_registration_wait(text) from public, anon, authenticated;

-- Why this club cannot sign this free agent, or null.
create or replace function public.office_sign_block(p_club text, p_player text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.office_moves m where m.club = p_club and m.kind = 'release' and m.undone_at is null
                 and p_player = any (m.players_out) and m.made_at >= public.office_season_start())
      then 'You released him this season, so you can’t sign him back until next season.'
    when public.office_registration_wait(p_player) then 'He was just released. Clubs can sign him once the next round has been played.' end
$$;
revoke all on function public.office_sign_block(text, text) from public, anon, authenticated;

-- The free agents this club cannot sign: { player: why }.
create or replace function public.office_blocked_json(p_club text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(x.id, x.why) filter (where x.why is not null), '{}'::jsonb)
  from (select p.id, public.office_sign_block(p_club, p.id) as why from public.players p
        where p.club is null and exists (select 1 from public.office_moves m where m.kind = 'release' and m.undone_at is null
                                         and p.id = any (m.players_out) and m.made_at >= public.office_season_start())) x
$$;
revoke all on function public.office_blocked_json(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- the moves (as 0093 and 0096, with the rules above)

create or replace function public.office_do_release(p_club text, p_player text, p_by uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare c public.office_settings := public.office_cfg(); pl public.players; used int; b0 int; mid bigint; fid bigint;
begin
  perform public.office_lock_clubs(array[p_club]);
  select * into pl from public.players where id = p_player for update;
  if not found or pl.club is distinct from p_club then raise exception 'That player is no longer in the squad.'; end if;
  select count(*) into used from public.office_moves
  where club = p_club and kind = 'release' and undone_at is null and made_at >= public.office_season_start();
  perform public.office_check(p_club, array[p_player], '{}');   -- a release always lowers the bill (the fee is a tenth of the wage)
  b0 := public.office_bill(p_club);
  update public.players set club = null where id = p_player;
  perform public.office_clean_sheets(p_club, array[p_player]);
  perform public.office_void_offers(array[p_player]);
  if used >= c.releases_per_window then
    insert into public.office_release_fees (club, player, wage, fee)
    values (p_club, p_player, coalesce(pl.value, 0)::int, public.office_release_fee(coalesce(pl.value, 0)::int)) returning id into fid;
  end if;
  insert into public.office_moves (kind, club, players_out, bill_before, bill_after, made_by)
  values ('release', p_club, array[p_player], b0, public.office_bill(p_club), p_by) returning id into mid;
  if fid is not null then update public.office_release_fees set move_id = mid where id = fid; end if;
  return mid;
end $$;
revoke all on function public.office_do_release(text, text, uuid) from public, anon, authenticated;

create or replace function public.office_do_sign(p_club text, p_player text, p_by uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare pl public.players; b0 int; mid bigint;
begin
  perform public.office_lock_clubs(array[p_club]);
  select * into pl from public.players where id = p_player for update;
  if not found then raise exception 'No such player.'; end if;
  if pl.club is not null then raise exception 'He is no longer a free agent (he is at %).', pl.club; end if;
  if public.office_sign_block(p_club, p_player) is not null then raise exception '%', public.office_sign_block(p_club, p_player); end if;
  perform public.office_check(p_club, '{}', array[p_player]);
  b0 := public.office_bill(p_club);
  update public.players set club = p_club where id = p_player;
  perform public.office_void_offers(array[p_player]);
  insert into public.office_moves (kind, club, players_in, bill_before, bill_after, made_by)
  values ('sign', p_club, array[p_player], b0, public.office_bill(p_club), p_by) returning id into mid;
  return mid;
end $$;
revoke all on function public.office_do_sign(text, text, uuid) from public, anon, authenticated;

-- Each waiting move goes through as soon as its own kind may: a release when the round ends, a trade when the window opens.
create or replace function public.office_process_queue() returns int
language plpgsql security definer set search_path = public as $$
declare q public.office_queue; mid bigint; n int := 0;
begin
  if not exists (select 1 from public.office_queue where status = 'queued') or exists (select 1 from public.drafts where status in ('live', 'paused')) then return 0; end if;
  for q in select * from public.office_queue where status = 'queued' order by created_at, id for update skip locked loop
    continue when public.office_move_status(q.kind) <> 'open';
    continue when q.kind = 'sign' and public.office_registration_wait(q.player);   -- he can sign once the next round has been played
    begin
      if q.kind = 'release' then mid := public.office_do_release(q.club, q.player, q.created_by);
      elsif q.kind = 'sign' then mid := public.office_do_sign(q.club, q.player, q.created_by);
      else mid := public.office_do_trade(q.offer_id, q.created_by);
      end if;
      update public.office_queue set status = 'done', move_id = mid, processed_at = now() where id = q.id;
      n := n + 1;
    exception when others then
      update public.office_queue set status = 'failed', note = sqlerrm, processed_at = now() where id = q.id;
      if q.kind = 'trade' then
        update public.office_offers set status = 'void', note = sqlerrm, decided_at = now() where id = q.offer_id and status = 'queued';
      end if;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.office_process_queue() from public, anon;
grant execute on function public.office_process_queue() to authenticated;

create or replace function public.office_release(p_player text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); my text := public.office_my_club();
begin
  perform public.office_tidy();
  perform public.office_no_draft();
  perform public.office_no_finals();
  if public.office_move_status('release') = 'open' then
    perform public.office_process_queue();   -- earlier moves first
    return public.office_do_release(my, p_player, me);
  end if;
  perform public.office_lock_clubs(array[my]);
  if not exists (select 1 from public.players where id = p_player and club = my) then raise exception 'That player is not in your squad.'; end if;
  if exists (select 1 from public.office_queue where status = 'queued' and kind = 'release' and player = p_player) then
    raise exception 'His release is already waiting for the round to end.';
  end if;
  insert into public.office_queue (club, kind, player, created_by) values (my, 'release', p_player, me);
  return null;
end $$;
revoke all on function public.office_release(text) from public, anon;
grant execute on function public.office_release(text) to authenticated;

create or replace function public.office_sign(p_player text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); my text := public.office_my_club();
begin
  perform public.office_tidy();
  perform public.office_no_draft();
  perform public.office_no_finals();
  if public.office_move_status('sign') = 'open' then
    perform public.office_process_queue();
    return public.office_do_sign(my, p_player, me);
  end if;
  if not exists (select 1 from public.players where id = p_player and club is null) then raise exception 'That player is not a free agent.'; end if;
  if public.office_sign_block(my, p_player) is not null then raise exception '%', public.office_sign_block(my, p_player); end if;
  if exists (select 1 from public.office_queue where status = 'queued' and kind = 'sign' and player = p_player and club = my) then
    raise exception 'You already have his signing waiting.';
  end if;
  insert into public.office_queue (club, kind, player, created_by) values (my, 'sign', p_player, me);
  return null;
end $$;
revoke all on function public.office_sign(text) from public, anon;
grant execute on function public.office_sign(text) to authenticated;

create or replace function public.office_respond(p_offer bigint, p_accept boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); my text := public.office_my_club(); o public.office_offers;
begin
  perform public.office_tidy();
  o := public.office_lock_offer(p_offer);
  if o.id is null or o.to_club <> my then raise exception 'No such offer to your club.'; end if;
  if o.status <> 'pending' then raise exception 'That offer is no longer open (%).', o.status; end if;
  if not coalesce(p_accept, false) then
    update public.office_offers set status = 'rejected', decided_by = me, decided_at = now() where id = o.id;
    return null;
  end if;
  perform public.office_no_draft();
  perform public.office_no_finals();
  perform public.office_check_offer(o.from_club, o.to_club, o.give, o.get);   -- it must work as things stand when accepted
  if public.office_move_status('trade') = 'open' then
    update public.office_offers set decided_by = me where id = o.id;
    return public.office_do_trade(o.id, me);
  end if;
  update public.office_offers set status = 'queued', decided_by = me, decided_at = now() where id = o.id;
  insert into public.office_queue (club, other_club, kind, offer_id, created_by) values (my, o.from_club, 'trade', o.id, me);
  return null;
end $$;
revoke all on function public.office_respond(bigint, boolean) from public, anon;
grant execute on function public.office_respond(bigint, boolean) to authenticated;

-- ---------------------------------------------------------------- the office

create or replace function public.office_save_settings(p jsonb) returns public.office_settings
language plpgsql security definer set search_path = public as $$
declare c public.office_settings; k text; st0 text; st1 text;
  keys text[] := array['cap', 'over_limit', 'releases_per_window', 'window_open', 'opens_at', 'closes_at', 'pos_min', 'squad_min', 'squad_max', 'signings_anytime'];
begin
  if not public.is_office() then raise exception 'Only the league office can change Office settings.'; end if;
  for k in select jsonb_object_keys(p) loop
    if not (k = any (keys)) then raise exception 'unknown setting %', k; end if;
  end loop;
  if p ? 'pos_min' and (jsonb_typeof(p -> 'pos_min') <> 'object'
      or exists (select 1 from jsonb_each(p -> 'pos_min') e where e.key not in ('GK', 'DEF', 'MID', 'FWD') or jsonb_typeof(e.value) <> 'number' or (e.value)::text::int not between 0 and 11)) then
    raise exception 'those settings are out of range (each position''s minimum from 0 to 11)';
  end if;
  select * into c from public.office_settings where id = 1 for update;
  st0 := public.office_window_status();
  update public.office_settings set
    cap                 = coalesce((p ->> 'cap')::int, cap),
    over_limit          = coalesce((p ->> 'over_limit')::int, over_limit),
    releases_per_window = coalesce((p ->> 'releases_per_window')::int, releases_per_window),
    window_open         = coalesce((p ->> 'window_open')::boolean, window_open),
    opens_at            = case when p ? 'opens_at' then nullif(p ->> 'opens_at', '')::timestamptz else opens_at end,
    closes_at           = case when p ? 'closes_at' then nullif(p ->> 'closes_at', '')::timestamptz else closes_at end,
    pos_min             = case when p ? 'pos_min' then pos_min || (p -> 'pos_min') else pos_min end,
    squad_min           = coalesce((p ->> 'squad_min')::int, squad_min),
    squad_max           = coalesce((p ->> 'squad_max')::int, squad_max),
    signings_anytime    = coalesce((p ->> 'signings_anytime')::boolean, signings_anytime),
    window_started_at   = case when coalesce((p ->> 'window_open')::boolean, window_open) and not window_open then now() else window_started_at end,
    updated_at          = now()
  where id = 1 returning * into c;
  -- 0094: switching the window on while its closing time has already passed would leave it shut (22 Nov 2026). Clear the old dates instead,
  -- so YES means open until switched off. Dates sent in the same save are kept as given.
  if (p ->> 'window_open')::boolean and not (p ? 'closes_at') and c.closes_at is not null and c.closes_at <= now() then
    update public.office_settings set opens_at = null, closes_at = null where id = 1 returning * into c;
  end if;
  st1 := public.office_window_status();
  if st0 in ('closed', 'not_yet') and st1 in ('open', 'round') then
    update public.office_settings set window_started_at = now() where id = 1 returning * into c;
  end if;
  perform public.office_tidy();
  perform public.office_process_queue();
  return c;
exception when check_violation then
  raise exception 'those settings are out of range (a cap from 0 to 10,000,000, an over-cap limit from 0 to 1,000,000, 0 to 50 releases, a squad of 11 to 40 with the most at least the fewest, a window that closes after it opens)';
end $$;
revoke all on function public.office_save_settings(jsonb) from public, anon;
grant execute on function public.office_save_settings(jsonb) to authenticated;

-- A new season: every club's free releases start again, its release fees are cleared, and the finals lock comes off.
create or replace function public.office_new_season() returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_office() then raise exception 'Only the league office can start a new season.'; end if;
  perform 1 from public.clubs order by code for update;   -- as every move locks, so none is half way through
  update public.office_settings set season_started_at = now(), updated_at = now() where id = 1;
  update public.office_release_fees set cleared_at = now(), cleared_by = auth.uid(), note = 'new season' where cleared_at is null;
  return now();
end $$;
revoke all on function public.office_new_season() from public, anon;
grant execute on function public.office_new_season() to authenticated;

create or replace function public.office_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare my text := public.office_my_club(); c public.office_settings; b int; used int; st text;
begin
  perform public.office_tidy();
  perform public.office_process_queue();
  c := public.office_cfg(); st := public.office_window_status();
  b := public.office_bill(my);
  select count(*) into used from public.office_moves
  where club = my and kind = 'release' and undone_at is null and made_at >= public.office_season_start();
  return jsonb_build_object(
    'club', my, 'cap', c.cap, 'wage_bill', b, 'room', c.cap - b, 'over_cap', b > c.cap,
    'window', jsonb_build_object('status', st, 'open', st = 'open', 'window_open', c.window_open, 'opens_at', c.opens_at, 'closes_at', c.closes_at,
                                 'round_week', public.office_round_live()),
    'moves', jsonb_build_object('release', public.office_move_status('release'), 'sign', public.office_move_status('sign'), 'trade', public.office_move_status('trade')),
    'signings_anytime', c.signings_anytime,
    'blocked', public.office_blocked_json(my),
    'releases', jsonb_build_object('limit', c.releases_per_window, 'used', used, 'left', greatest(0, c.releases_per_window - used),
                                   'queued', (select count(*) from public.office_queue where status = 'queued' and kind = 'release' and club = my),
                                   'fee_pct', 10),
    'fees', public.office_fees(my),
    'release_fees', public.office_fees_json(my),
    'roster', public.office_roster_json(my),
    'squad', public.office_squad_json(my),
    'offers_in', public.office_offers_json('in', my),
    'offers_out', public.office_offers_json('out', my),
    'queue', public.office_queue_json(my),
    'penalties_applied', exists (select 1 from public.points_adjustments where reason = 'Cap penalty' and undone_at is null)) || public.office_cap_json(b);
end $$;
revoke all on function public.office_state() from public, anon;
grant execute on function public.office_state() to authenticated;
