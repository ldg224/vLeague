-- Season break friendlies (the user, 16 Dec 2026): a round Type 'friendly', one match to a round, so each match's line-ups lock an hour before its own kick-off.
-- A friendly counts for nothing: no table or stats (counts_for_ladder false), no Stakes, no Boosted Captain or items, no odds or "usual" numbers made from it,
-- and bans are neither picked up nor served in it (js/simulate.js). It is not "the next round" for signing a player who was just released, and never the
-- last round that locks squads for the finals.
-- Transfer window: a friendly holds up only its own two clubs, from its line-up lock until it is over and its result is in. Everyone else carries on.
-- A move made meanwhile by one of the two (or a trade with one of them) waits in the queue, as during a round. League rounds still pause it for all.
-- Safe to re-run. Replaces functions from the live definitions of 16 Dec 2026; the 1-argument office_move_status stays. Needs 0128.

alter table public.rounds drop constraint if exists rounds_kind_check;
alter table public.rounds add constraint rounds_kind_check check (kind in ('regular', 'special', 'finals', 'preseason', 'friendly'));

-- The friendly this club is in the middle of (its week), or null.
create or replace function public.office_club_friendly(p_club text) returns int
language sql stable security definer set search_path = public as $$
  select min(d.week) from public.deadlines d join public.rounds r on r.week = d.week and r.kind = 'friendly'
  where coalesce(d.locked_at, d.locks_at) <= now()
    and exists (select 1 from public.fixtures f where f.week = d.week and p_club in (f.home, f.away) and f.starts_at is not null and not f.postponed
                and (not public.stakes_match_over(f.starts_at, f.postponed)
                     or (f.starts_at <= now() and not exists (select 1 from public.results x where x.fixture = f.id))))
$$;
revoke all on function public.office_club_friendly(text) from public, anon, authenticated;

-- When a kind of move can happen for this club (and, for a trade, the other one): as for the league, but 'round' while either is playing a friendly.
create or replace function public.office_move_status(p_kind text, p_club text, p_other text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.office_move_status(p_kind) = 'open' and (public.office_club_friendly(p_club) is not null or public.office_club_friendly(p_other) is not null) then 'round'
    else public.office_move_status(p_kind) end
$$;
revoke all on function public.office_move_status(text, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.office_round_live()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select min(d.week) from public.deadlines d
  where d.week <> 99 and not exists (select 1 from public.rounds rf where rf.week = d.week and rf.kind = 'friendly')   -- a friendly only holds its own two clubs (office_club_friendly)
    and coalesce(d.locked_at, d.locks_at) <= now()
    and exists (select 1 from public.fixtures f where f.week = d.week and f.starts_at is not null and not f.postponed
                and (not public.stakes_match_over(f.starts_at, f.postponed)
                     or (f.starts_at <= now() and not exists (select 1 from public.results r where r.fixture = f.id))))
$function$;

CREATE OR REPLACE FUNCTION public.office_process_queue()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare q public.office_queue; mid bigint; n int := 0;
begin
  if not exists (select 1 from public.office_queue where status = 'queued') or exists (select 1 from public.drafts where status in ('live', 'paused')) then return 0; end if;
  for q in select * from public.office_queue where status = 'queued' order by created_at, id for update skip locked loop
    continue when public.office_move_status(q.kind, q.club, q.other_club) <> 'open';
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
end $function$;

CREATE OR REPLACE FUNCTION public.office_release(p_player text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); my text := public.office_my_club();
begin
  perform public.office_tidy();
  perform public.office_no_draft();
  perform public.office_no_finals();
  if public.office_move_status('release', my, null) = 'open' then
    perform public.office_process_queue();   -- earlier moves first
    return public.office_do_release(my, p_player, me);
  end if;
  perform public.office_lock_clubs(array[my]);
  if not exists (select 1 from public.players where id = p_player and club = my) then raise exception 'That player is not in your squad.'; end if;
  if exists (select 1 from public.office_queue where status = 'queued' and kind = 'release' and player = p_player) then
    raise exception 'His release is already waiting for the game to end.';
  end if;
  insert into public.office_queue (club, kind, player, created_by) values (my, 'release', p_player, me);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.office_sign(p_player text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); my text := public.office_my_club();
begin
  perform public.office_tidy();
  perform public.office_no_draft();
  perform public.office_no_finals();
  if public.office_move_status('sign', my, null) = 'open' then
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
end $function$;

CREATE OR REPLACE FUNCTION public.office_respond(p_offer bigint, p_accept boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if public.office_move_status('trade', my, o.from_club) = 'open' then
    update public.office_offers set decided_by = me where id = o.id;
    return public.office_do_trade(o.id, me);
  end if;
  update public.office_offers set status = 'queued', decided_by = me, decided_at = now() where id = o.id;
  insert into public.office_queue (club, other_club, kind, offer_id, created_by) values (my, o.from_club, 'trade', o.id, me);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.office_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare my text := public.office_my_club(); c public.office_settings; b int; used int; st text;
begin
  perform public.office_tidy();
  perform public.office_process_queue();
  c := public.office_cfg(); st := public.office_window_status();
  if st = 'open' and public.office_club_friendly(my) is not null then st := 'round'; end if;   -- this club's own friendly is on
  b := public.office_bill(my);
  select count(*) into used from public.office_moves
  where club = my and kind = 'release' and undone_at is null and made_at >= public.office_releases_start();
  return jsonb_build_object(
    'club', my, 'cap', c.cap, 'wage_bill', b, 'room', c.cap - b, 'over_cap', b > c.cap,
    'window', jsonb_build_object('status', st, 'open', st = 'open', 'window_open', c.window_open, 'opens_at', c.opens_at, 'closes_at', c.closes_at,
                                 'round_week', public.office_round_live(), 'friendly', public.office_club_friendly(my) is not null),
    'moves', jsonb_build_object('release', public.office_move_status('release', my, null), 'sign', public.office_move_status('sign', my, null), 'trade', public.office_move_status('trade', my, null)),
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
end $function$;

CREATE OR REPLACE FUNCTION public.office_finals_locked()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from (select max(f.week) as week from public.fixtures f left join public.rounds r on r.week = f.week
          where f.stage is null and f.cup is null and f.week <> 99 and coalesce(r.kind, '') not in ('preseason', 'friendly')) l
    join public.deadlines d on d.week = l.week
    where coalesce(d.locked_at, d.locks_at) <= now()
      and coalesce(d.locked_at, d.locks_at) > public.office_season_start()
      and exists (select 1 from public.fixtures f where f.stage is not null and f.cup is null and f.week <> 99 and f.week > l.week))
$function$;

CREATE OR REPLACE FUNCTION public.office_registration_wait(p_player text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select signings_anytime from public.office_settings where id = 1), false) and exists (
    select 1
    from (select max(m.made_at) as at from public.office_moves m
          where m.kind = 'release' and m.undone_at is null and p_player = any (m.players_out) and m.made_at >= public.office_season_start()) r
    where r.at is not null and not exists (
      select 1 from public.deadlines d
      where d.week <> 99 and not exists (select 1 from public.rounds rf where rf.week = d.week and rf.kind = 'friendly') and coalesce(d.locked_at, d.locks_at) > r.at and coalesce(d.locked_at, d.locks_at) <= now()
        and exists (select 1 from public.fixtures f where f.week = d.week and f.starts_at is not null and not f.postponed)
        and not exists (select 1 from public.fixtures f where f.week = d.week and f.starts_at is not null and not f.postponed
                        and (not public.stakes_match_over(f.starts_at, f.postponed) or not exists (select 1 from public.results x where x.fixture = f.id)))))
$function$;

CREATE OR REPLACE FUNCTION public.submit_team_sheet(p_week integer, p_sheet jsonb)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me text := public.my_club(); d public.deadlines; at timestamptz := now(); lim int; its jsonb; k text; v jsonb; pre boolean;
begin
  if me is null then raise exception 'Your account isn''t linked to a club.'; end if;
  if p_sheet is null or jsonb_typeof(p_sheet) <> 'object' or jsonb_typeof(coalesce(p_sheet->'lineup', '{}')) <> 'object' then
    raise exception 'That team sheet isn''t complete.';
  end if;
  select * into d from public.deadlines where week = p_week;
  if d.week is null then raise exception 'That round has no deadline yet, so it can''t take a team sheet.'; end if;
  if d.locked_at is not null or d.locks_at <= now() then raise exception 'That round has locked: its team sheets can''t change.'; end if;
  if not exists (select 1 from public.fixtures where week = p_week and me in (home, away) and not coalesce(postponed, false)) then
    raise exception 'Your club doesn''t play in that round.';
  end if;
  pre := exists (select 1 from public.rounds r where r.week = p_week and r.kind = 'preseason');
  if exists (select 1 from public.rounds r where r.week = p_week and r.kind = 'friendly') and (p_sheet->'boost' = 'true'::jsonb or public.sheet_items(p_sheet) is not null) then
    raise exception 'Boosted Captain and items can''t be used in a friendly.';
  end if;
  if p_sheet->'boost' = 'true'::jsonb then
    if not public.sheet_boosted(p_sheet) then raise exception 'Boosted Captain needs a captain in your XI.'; end if;
    if pre then raise exception 'Boosted Captain can''t be used in preseason.'; end if;
    lim := public.boost_allowance(me);
    if (select count(*) from public.boost_weeks(me) b where b.week <> p_week) >= lim then
      raise exception 'You''ve used all % Boosted Captain uses this season.', lim;
    end if;
  end if;
  if p_sheet ? 'items' and jsonb_typeof(p_sheet->'items') not in ('object', 'null') then raise exception 'That item pick isn''t right.'; end if;
  its := public.sheet_items(p_sheet);
  if its is not null then
    if (select count(*) from jsonb_object_keys(its)) > 1 then raise exception 'Only one item can be used in a match.'; end if;
    select e.key, e.value into k, v from jsonb_each(its) e;
    if not (k = any (public.match_item_codes())) then raise exception 'That item can''t be used in a match.'; end if;
    if pre and k <> 'golden_captain' then raise exception 'Items can''t be used in preseason (only the Golden Captain can).'; end if;
    if k = 'golden_captain' and p_sheet->'boost' = 'true'::jsonb then
      raise exception 'The Golden Captain replaces the Boosted Captain: use one or the other.';
    end if;
    if k = 'golden_captain' and not exists (select 1 from jsonb_each_text(coalesce(p_sheet->'lineup', '{}')) x where x.value = p_sheet->>'captain') then
      raise exception 'The Golden Captain needs a captain in your XI.';
    end if;
    if k in ('sports_drink', 'golden_boots') then
      if jsonb_typeof(v) not in ('string', 'number') or not exists (select 1 from jsonb_each_text(coalesce(p_sheet->'lineup', '{}')) x where x.value = v #>> '{}') then
        raise exception 'Pick a player in your XI for that item.';
      end if;
      if k = 'golden_boots' and not exists (select 1 from public.players p where p.id::text = v #>> '{}' and p.club = me and p.position in ('FWD', 'MID')) then
        raise exception 'Golden boots are for a forward or midfielder.';
      end if;
    elsif v <> 'true'::jsonb then
      raise exception 'That item pick isn''t right.';
    end if;
    if (select count(*) from public.club_items i where i.club = me and i.item = k)
       <= (select count(*) from public.item_uses(me) u where u.item = k and u.week <> p_week) then
      raise exception 'Your club has none of that item left.';
    end if;
  end if;
  insert into public.submitted_sheets (club, week, sheet, submitted_at, submitted_by) values (me, p_week, p_sheet, at, auth.uid())
  on conflict (club, week) do update set sheet = excluded.sheet, submitted_at = excluded.submitted_at, submitted_by = excluded.submitted_by;
  return at;
end $function$;

CREATE OR REPLACE FUNCTION public.office_submit_team_sheet(p_club text, p_week integer, p_sheet jsonb)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me text := p_club; d public.deadlines; at timestamptz := now(); lim int; its jsonb; k text; v jsonb; pre boolean;
begin
  if not public.is_office() then raise exception 'Only the league office can do that.'; end if;
  if not exists (select 1 from public.clubs where code = me) then raise exception 'There is no club with that code.'; end if;
  if exists (select 1 from jsonb_each_text(case when jsonb_typeof(p_sheet->'lineup') = 'object' then p_sheet->'lineup' else '{}' end) x
             where not exists (select 1 from public.players p where p.id::text = x.value and p.club = me)) then
    raise exception 'That line-up has a player who isn''t at the club.';
  end if;
  if p_sheet is null or jsonb_typeof(p_sheet) <> 'object' or jsonb_typeof(coalesce(p_sheet->'lineup', '{}')) <> 'object' then
    raise exception 'That team sheet isn''t complete.';
  end if;
  select * into d from public.deadlines where week = p_week;
  if d.week is null then raise exception 'That round has no deadline yet, so it can''t take a team sheet.'; end if;
  if d.locked_at is not null or d.locks_at <= now() then raise exception 'That round has locked: its team sheets can''t change.'; end if;
  if not exists (select 1 from public.fixtures where week = p_week and me in (home, away) and not coalesce(postponed, false)) then
    raise exception 'Your club doesn''t play in that round.';
  end if;
  pre := exists (select 1 from public.rounds r where r.week = p_week and r.kind = 'preseason');
  if exists (select 1 from public.rounds r where r.week = p_week and r.kind = 'friendly') and (p_sheet->'boost' = 'true'::jsonb or public.sheet_items(p_sheet) is not null) then
    raise exception 'Boosted Captain and items can''t be used in a friendly.';
  end if;
  if p_sheet->'boost' = 'true'::jsonb then
    if not public.sheet_boosted(p_sheet) then raise exception 'Boosted Captain needs a captain in your XI.'; end if;
    if pre then raise exception 'Boosted Captain can''t be used in preseason.'; end if;
    lim := public.boost_allowance(me);
    if (select count(*) from public.boost_weeks(me) b where b.week <> p_week) >= lim then
      raise exception 'You''ve used all % Boosted Captain uses this season.', lim;
    end if;
  end if;
  if p_sheet ? 'items' and jsonb_typeof(p_sheet->'items') not in ('object', 'null') then raise exception 'That item pick isn''t right.'; end if;
  its := public.sheet_items(p_sheet);
  if its is not null then
    if (select count(*) from jsonb_object_keys(its)) > 1 then raise exception 'Only one item can be used in a match.'; end if;
    select e.key, e.value into k, v from jsonb_each(its) e;
    if not (k = any (public.match_item_codes())) then raise exception 'That item can''t be used in a match.'; end if;
    if pre and k <> 'golden_captain' then raise exception 'Items can''t be used in preseason (only the Golden Captain can).'; end if;
    if k = 'golden_captain' and p_sheet->'boost' = 'true'::jsonb then
      raise exception 'The Golden Captain replaces the Boosted Captain: use one or the other.';
    end if;
    if k = 'golden_captain' and not exists (select 1 from jsonb_each_text(coalesce(p_sheet->'lineup', '{}')) x where x.value = p_sheet->>'captain') then
      raise exception 'The Golden Captain needs a captain in your XI.';
    end if;
    if k in ('sports_drink', 'golden_boots') then
      if jsonb_typeof(v) not in ('string', 'number') or not exists (select 1 from jsonb_each_text(coalesce(p_sheet->'lineup', '{}')) x where x.value = v #>> '{}') then
        raise exception 'Pick a player in your XI for that item.';
      end if;
      if k = 'golden_boots' and not exists (select 1 from public.players p where p.id::text = v #>> '{}' and p.club = me and p.position in ('FWD', 'MID')) then
        raise exception 'Golden boots are for a forward or midfielder.';
      end if;
    elsif v <> 'true'::jsonb then
      raise exception 'That item pick isn''t right.';
    end if;
    if (select count(*) from public.club_items i where i.club = me and i.item = k)
       <= (select count(*) from public.item_uses(me) u where u.item = k and u.week <> p_week) then
      raise exception 'Your club has none of that item left.';
    end if;
  end if;
  insert into public.submitted_sheets (club, week, sheet, submitted_at, submitted_by) values (me, p_week, p_sheet, at, auth.uid())
  on conflict (club, week) do update set sheet = excluded.sheet, submitted_at = excluded.submitted_at, submitted_by = excluded.submitted_by;
  return at;
end $function$;

CREATE OR REPLACE FUNCTION public.ssf_standin_daily()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mgr uuid; off uuid; t int := public.advent_today(); i record; s record; v jsonb; pid text;
begin
  if now() >= timestamptz '2027-02-01 00:00 Australia/Melbourne' then
    perform cron.unschedule('vleague-ssf-standin'); return;
  end if;
  select id into mgr from public.profiles where club = 'SSF' and role = 'manager' limit 1;
  select id into off from public.profiles where club = 'TUR' and role = 'office' limit 1;
  if mgr is not null and t between 1 and 24 and not exists (select 1 from public.advent_opens where club = 'SSF' and day = t) then
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
      perform public.advent_open(t);
    exception when others then raise warning 'ssf_standin_daily: door failed: %', sqlerrm; end;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', off, 'role', 'authenticated')::text, true);
  for i in
    select c.item from (select item, source, row_number() over (partition by item order by split_part(source, ':', 2)) rn from public.club_items
                        where club = 'SSF' and item = any (public.match_item_codes()) and item <> 'golden_captain') c
    where c.rn > (select count(*) from public.item_uses('SSF') u where u.item = c.item)
    order by case when c.source ~ '^advent:\d+$' then split_part(c.source, ':', 2)::int else 0 end
  loop
    for s in
      select x.week, x.sheet from public.submitted_sheets x join public.deadlines d on d.week = x.week join public.rounds r on r.week = x.week
      join public.profiles p on p.id = x.submitted_by and p.role = 'office'
      where x.club = 'SSF' and d.locked_at is null and d.locks_at > now() and d.locks_at < timestamptz '2027-02-01 00:00 Australia/Melbourne'
        and r.kind not in ('preseason', 'friendly') and public.sheet_items(x.sheet) is null and x.sheet->'boost' is distinct from 'true'::jsonb
        and exists (select 1 from public.fixtures f where f.week = x.week and 'SSF' in (f.home, f.away) and not coalesce(f.postponed, false))
      order by d.locks_at
    loop
      v := 'true'::jsonb;
      if i.item = 'sports_drink' then v := s.sheet->'captain';
      elsif i.item = 'golden_boots' then
        select p.id::text into pid from jsonb_each_text(s.sheet->'lineup') l join public.players p on p.id::text = l.value
        where p.club = 'SSF' and p.position in ('FWD', 'MID')
        order by (p.id::text = s.sheet->>'captain') desc, (p.position = 'FWD') desc, p.offense desc, p.id limit 1;
        v := to_jsonb(pid);
      end if;
      begin
        perform public.office_submit_team_sheet('SSF', s.week, s.sheet || jsonb_build_object('items', jsonb_build_object(i.item, v)));
        exit;   -- placed
      exception when others then raise warning 'ssf_standin_daily: round % failed: %', s.week, sqlerrm; end;
    end loop;
  end loop;
  perform set_config('request.jwt.claims', '', true);
end $function$;

CREATE OR REPLACE FUNCTION public.stakes_make_week(p_week integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.stakes_settings := public.stakes_cfg(); lk timestamptz := public.stakes_round_lock(p_week); have int; need int; added int := 0; r record; usual numeric; per_match int;
begin
  if not c.betting_open or lk is null or lk <= now() then return 0; end if;
  if exists (select 1 from public.rounds where week = p_week and kind in ('preseason', 'friendly')) then return 0; end if;   -- preseason rounds and friendlies have no stakes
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

CREATE OR REPLACE FUNCTION public.stakes_place(p_line bigint, p_side text, p_stake integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c public.stakes_settings := public.stakes_cfg(); f public.fixtures; kd text; bal int; pid bigint; lk timestamptz;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'sign in first'; end if;
  if not c.betting_open then raise exception 'Stakes is closed for now'; end if;
  if p_side not in ('over', 'under') then raise exception 'pick over or under'; end if;
  select fx.* into f from public.stakes_lines l join public.fixtures fx on fx.id = l.fixture where l.id = p_line;
  if not found then raise exception 'no such line'; end if;
  if exists (select 1 from public.rounds where week = f.week and kind in ('preseason', 'friendly')) then raise exception 'Stakes is only for the real season, not preseason or friendlies'; end if;
  select l.kind into kd from public.stakes_lines l where l.id = p_line;
  if kd <> 'player' then raise exception 'this one is a win, draw or win pick'; end if;
  lk := public.stakes_round_lock(f.week);
  if lk is null or lk <= now() or f.postponed then raise exception 'picks for this round have closed'; end if;
  perform 1 from public.stakes_wallets where user_id = me for update;
  if not found then raise exception 'open your wallet first'; end if;
  select coins into bal from public.stakes_wallets where user_id = me;
  if p_stake is null or p_stake < c.min_stake then raise exception 'the smallest stake is % Coins', c.min_stake; end if;
  if c.max_stake > 0 and p_stake > c.max_stake then raise exception 'the biggest stake is % Coins', c.max_stake; end if;
  if p_stake > bal then raise exception 'not enough Coins'; end if;
  if exists (select 1 from public.stakes_picks where user_id = me and line_id = p_line) then raise exception 'you already picked this line'; end if;
  insert into public.stakes_picks (user_id, line_id, side, stake, mult) values (me, p_line, p_side, p_stake, c.multiplier) returning id into pid;
  return public.stakes_move(me, -p_stake, 'stake', pid);
end $function$;

CREATE OR REPLACE FUNCTION public.stakes_place_result(p_line bigint, p_result text, p_stake integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c public.stakes_settings := public.stakes_cfg(); f public.fixtures; kd text; bal int; pid bigint; mult numeric; lk timestamptz; ln public.stakes_lines;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'sign in first'; end if;
  if not c.betting_open then raise exception 'Stakes is closed for now'; end if;
  if p_result not in ('home', 'draw', 'away') then raise exception 'pick a home win, a draw or an away win'; end if;
  select fx.* into f from public.stakes_lines l join public.fixtures fx on fx.id = l.fixture where l.id = p_line;
  if not found then raise exception 'no such line'; end if;
  if exists (select 1 from public.rounds where week = f.week and kind in ('preseason', 'friendly')) then raise exception 'Stakes is only for the real season, not preseason or friendlies'; end if;
  select * into ln from public.stakes_lines l where l.id = p_line;
  kd := ln.kind;
  if kd <> 'result' then raise exception 'this one is not a win, draw or win pick'; end if;
  lk := public.stakes_round_lock(f.week);
  if lk is null or lk <= now() or f.postponed then raise exception 'picks for this round have closed'; end if;
  perform 1 from public.stakes_wallets where user_id = me for update;
  if not found then raise exception 'open your wallet first'; end if;
  select coins into bal from public.stakes_wallets where user_id = me;
  if p_stake is null or p_stake < c.min_stake then raise exception 'the smallest stake is % Coins', c.min_stake; end if;
  if c.max_stake > 0 and p_stake > c.max_stake then raise exception 'the biggest stake is % Coins', c.max_stake; end if;
  if p_stake > bal then raise exception 'not enough Coins'; end if;
  if exists (select 1 from public.stakes_picks where user_id = me and line_id = p_line) then raise exception 'you already picked this match'; end if;
  if ln.mult_home is null then
    perform public.stakes_price_week(f.week);
    select * into ln from public.stakes_lines l where l.id = p_line;
  end if;
  mult := coalesce(case p_result when 'home' then ln.mult_home when 'away' then ln.mult_away else ln.mult_draw end,
                   case when p_result = 'draw' then c.result_draw_mult else c.result_win_mult end);
  insert into public.stakes_picks (user_id, line_id, result, stake, mult) values (me, p_line, p_result, p_stake, mult) returning id into pid;
  return public.stakes_move(me, -p_stake, 'stake', pid);
end $function$;

CREATE OR REPLACE FUNCTION public.stakes_place_score(p_line bigint, p_home integer, p_away integer, p_stake integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); c public.stakes_settings := public.stakes_cfg(); f public.fixtures; kd text; bal int; pid bigint;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'sign in first'; end if;
  if not c.betting_open then raise exception 'Stakes is closed for now'; end if;
  if p_home is null or p_away is null or p_home not between 0 and 20 or p_away not between 0 and 20 then raise exception 'predict a score from 0 to 20 for each side'; end if;
  select fx.* into f from public.stakes_lines l join public.fixtures fx on fx.id = l.fixture where l.id = p_line;
  if not found then raise exception 'no such line'; end if;
  if exists (select 1 from public.rounds where week = f.week and kind = 'friendly') then raise exception 'Stakes is only for the real season, not friendlies'; end if;
  select l.kind into kd from public.stakes_lines l where l.id = p_line;
  if kd <> 'score' then raise exception 'this one is an over/under'; end if;
  if f.starts_at is null or f.starts_at - make_interval(mins => c.lock_minutes) <= now() or f.postponed then raise exception 'this match is closed'; end if;
  perform 1 from public.stakes_wallets where user_id = me for update;
  if not found then raise exception 'open your wallet first'; end if;
  select coins into bal from public.stakes_wallets where user_id = me;
  if p_stake is null or p_stake < c.min_stake then raise exception 'the smallest stake is % Coins', c.min_stake; end if;
  if c.max_stake > 0 and p_stake > c.max_stake then raise exception 'the biggest stake is % Coins', c.max_stake; end if;
  if p_stake > bal then raise exception 'not enough Coins'; end if;
  if exists (select 1 from public.stakes_picks where user_id = me and line_id = p_line) then raise exception 'you already predicted this match'; end if;
  insert into public.stakes_picks (user_id, line_id, pred_home, pred_away, stake, mult, mult2) values (me, p_line, p_home, p_away, p_stake, c.score_exact_mult, c.score_result_mult) returning id into pid;
  return public.stakes_move(me, -p_stake, 'stake', pid);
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
      where not x.postponed and x.starts_at is not null and not exists (select 1 from public.rounds r where r.week = x.week and r.kind in ('preseason', 'friendly'))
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

CREATE OR REPLACE FUNCTION public.stakes_chance_past(p_fixture text)
 RETURNS TABLE(home text, away text, hg integer, ag integer, starts_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select f.home, f.away, (r.summary ->> 'home')::int, (r.summary ->> 'away')::int, f.starts_at
  from public.fixtures me, public.fixtures f
  join public.results r on r.fixture = f.id
  left join public.rounds rd on rd.week = f.week
  where me.id = p_fixture and f.id <> me.id and coalesce(f.stage, '') = ''
    and coalesce(rd.counts_for_ladder, true) and coalesce(rd.kind, '') not in ('preseason', 'friendly')
    and public.stakes_match_over(f.starts_at, f.postponed)
    and (me.starts_at is null or f.starts_at < me.starts_at)
    and r.summary ->> 'home' is not null and r.summary ->> 'away' is not null
$function$;

CREATE OR REPLACE FUNCTION public.stakes_club_rating(p_club text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mine numeric; lg numeric; gd numeric; n int;
begin
  with top as (select club, value, row_number() over (partition by club order by value desc) rn from public.players where club is not null),
       t as (select club, avg(value) v from top where rn <= 11 group by club)
  select (select v from t where club = p_club), avg(v) into mine, lg from t;
  select coalesce(sum(case when f.home = p_club then (r.summary ->> 'home')::int - (r.summary ->> 'away')::int else (r.summary ->> 'away')::int - (r.summary ->> 'home')::int end), 0), count(*)::int
    into gd, n
  from public.results r join public.fixtures f on f.id = r.fixture
  where (f.home = p_club or f.away = p_club) and not exists (select 1 from public.rounds rf where rf.week = f.week and rf.kind = 'friendly') and r.summary ->> 'home' is not null and r.summary ->> 'away' is not null and public.stakes_match_over(f.starts_at, f.postponed);
  return 6 * (coalesce(mine, lg) / nullif(lg, 0) - 1) + 0.3 * gd / (n + 6);
end $function$;

CREATE OR REPLACE FUNCTION public.stakes_usual_info(p_player text, p_pos text, p_stat text)
 RETURNS TABLE(val numeric, n integer, src text, pre integer, mins integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare own_stat numeric; own_min numeric; c int; pc int; pos_stat numeric; pos_min numeric; prior numeric; k constant numeric := 180;
  fallback numeric := case p_stat when 'sv' then 3.5 when 'sot' then 1.5 when 'tk' then 2.5 when 'g' then 0.5 when 'sh' then 3 else 32.5 end;
begin
  select coalesce(sum(coalesce((v.value ->> p_stat)::numeric, 0)), 0), coalesce(sum((v.value ->> 'min')::numeric), 0), count(*)::int,
         count(*) filter (where exists (select 1 from public.rounds rn where rn.week = f.week and rn.kind = 'preseason'))::int
    into own_stat, own_min, c, pc
  from public.results r join public.fixtures f on f.id = r.fixture, jsonb_each(r.summary -> 'players') v(key, value)
  where v.key = p_player and coalesce((v.value ->> 'min')::numeric, 0) > 0 and public.stakes_match_over(f.starts_at, f.postponed) and not exists (select 1 from public.rounds rf where rf.week = f.week and rf.kind = 'friendly');
  select sum(coalesce((v.value ->> p_stat)::numeric, 0)), sum((v.value ->> 'min')::numeric) into pos_stat, pos_min
  from public.results r join public.fixtures f on f.id = r.fixture, jsonb_each(r.summary -> 'players') v(key, value)
  join public.players pl on pl.id = v.key
  where pl.position = p_pos and coalesce((v.value ->> 'min')::numeric, 0) > 0 and public.stakes_match_over(f.starts_at, f.postponed) and not exists (select 1 from public.rounds rf where rf.week = f.week and rf.kind = 'friendly');
  if coalesce(pos_min, 0) >= 90 then prior := pos_stat / pos_min * 90; end if;
  if own_min > 0 then
    return query select (own_stat + coalesce(prior, fallback) / 90 * k) / (own_min + k) * 90, c, (case when own_min >= k then 'own' else 'blend' end)::text, pc, own_min::int;
  elsif prior is not null then return query select prior, 0, 'position'::text, 0, 0;
  else return query select fallback, 0, 'default'::text, 0, 0; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.due_emails()
 RETURNS TABLE(user_id uuid, email text, name text, kind text, key text, data jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with
  open_deadlines as (select * from public.deadlines where locked_at is null and locks_at > now()),
  -- clubs that play in an open round and haven't submitted a team sheet for it (they'll get a random XI)
  unpicked as (select c.code, d.week from public.clubs c cross join open_deadlines d
               where c.status <> 'withdrawn'
                 and exists (select 1 from public.fixtures f where f.week = d.week and c.code in (f.home, f.away) and not coalesce(f.postponed, false))
                 and not exists (select 1 from public.submitted_sheets s where s.club = c.code and s.week = d.week)),
  reminders as (
    select a.user_id, a.email, a.name, 'deadline'::text as kind, d.week || '-' || lead.label as key,
           jsonb_build_object('week', d.week, 'locks_at', d.locks_at, 'club', a.club, 'friendly', exists (select 1 from public.rounds rf where rf.week = d.week and rf.kind = 'friendly')) as data
    from public.mail_accounts a
    cross join open_deadlines d
    join unpicked u on u.code = a.club and u.week = d.week
    cross join (values ('24h', interval '24 hours'), ('3h', interval '3 hours')) as lead(label, gap)
    where public.email_pref(a.prefs, 'deadline') in (lead.label, 'both')
      and now() >= public.send_at(d.locks_at, lead.gap)
  ),
  sent_back as (
    select a.user_id, a.email, a.name, 'sent_back', r.id::text,
           jsonb_build_object('note', r.office_note, 'club', r.club)
    from public.club_requests r
    join public.mail_accounts a on a.club = r.club
    where r.status = 'returned' and r.reviewed_at > now() - interval '2 days'
      and public.email_pref(a.prefs, 'sent_back') = 'true'
  ),
  lineups as (
    select a.user_id, a.email, a.name, 'lineups_out', d.week::text,
           jsonb_build_object('week', d.week, 'club', a.club, 'friendly', exists (select 1 from public.rounds rf where rf.week = d.week and rf.kind = 'friendly'))
    from public.deadlines d
    join public.mail_accounts a on a.club is not null
     and (not exists (select 1 from public.rounds rf where rf.week = d.week and rf.kind = 'friendly') or exists (select 1 from public.fixtures f where f.week = d.week and a.club in (f.home, f.away)))   -- a friendly's line-ups go to its two clubs only
    where d.locked_at > now() - interval '3 hours' and public.email_pref(a.prefs, 'lineups_out') = 'true'
      and extract(hour from now() at time zone 'Australia/Melbourne') between 8 and 21
  ),
  weekly as (
    select a.user_id, a.email, a.name, 'weekly', to_char(now() at time zone 'Australia/Melbourne', 'IYYY-IW'),
           jsonb_build_object('club', a.club)
    from public.mail_accounts a
    where public.email_pref(a.prefs, 'weekly') = 'true'
      and extract(isodow from now() at time zone 'Australia/Melbourne') = 1
      and extract(hour from now() at time zone 'Australia/Melbourne') >= 9
  ),
  office as (
    select a.user_id, a.email, a.name, 'office_digest', d.week::text,
           jsonb_build_object('week', d.week, 'locks_at', d.locks_at, 'friendly', exists (select 1 from public.rounds rf where rf.week = d.week and rf.kind = 'friendly'),
             'clubs', (select jsonb_agg(c.name order by c.name) from public.clubs c join unpicked u on u.code = c.code and u.week = d.week))
    from public.mail_accounts a
    cross join open_deadlines d
    where a.role = 'office' and public.email_pref(a.prefs, 'office_digest') = 'true'
      and now() >= public.send_at(d.locks_at, interval '24 hours')
      and exists (select 1 from unpicked u where u.week = d.week)
  ),
  -- Draft emails (0.29): to the manager whose pick is on the clock. Never in the draft's quiet time, never 10 pm to 8 am Melbourne.
  live_drafts as (
    select d.*, o.club as on_club from public.drafts d
    join public.draft_order o on o.draft = d.id and o.pick_no = d.current_pick
    where d.status = 'live' and d.pick_deadline is not null
      and (d.opens_at is null or now() >= d.opens_at) and (d.closes_at is null or now() <= d.closes_at)
      and public._quiet_end(now(), d.quiet) is null
      and extract(hour from now() at time zone 'Australia/Melbourne') between 8 and 21
  ),
  draft_on as (
    select a.user_id, a.email, a.name, d.id || '-' || d.current_pick || '-' || coalesce(extract(epoch from d.pick_started)::bigint, 0) as key, a.prefs,
           jsonb_build_object('draft', d.name, 'pick', d.current_pick, 'of', (select count(*) from public.draft_order x where x.draft = d.id),
             'deadline', d.pick_deadline, 'minutes', d.pick_minutes, 'timeout', d.on_timeout,
             'left_min', round(public._draft_active_seconds(now(), d.pick_deadline, d.quiet) / 60.0),
             'queued', (select count(*) from public.draft_queue q join public.players pl on pl.id = q.player and pl.club is null where q.draft = d.id and q.club = a.club),
             'auto_after', d.auto_after_minutes,
             'mode', coalesce((select p.mode from public.draft_prefs p where p.draft = d.id and p.club = a.club), 'on_miss'),
             'how', coalesce((select p.pick_how from public.draft_prefs p where p.draft = d.id and p.club = a.club), 'queue'),
             'mins', (select p.minutes from public.draft_prefs p where p.draft = d.id and p.club = a.club)) as data
    from live_drafts d join public.mail_accounts a on a.club = d.on_club
    -- a club on "the moment it's my turn" picks itself straight away, so there's nothing to tell it
    where coalesce((select p.mode from public.draft_prefs p where p.draft = d.id and p.club = a.club), 'on_miss') <> 'always'
  ),
  draft_turn as (
    select user_id, email, name, 'draft_turn'::text as kind, key, data from draft_on
    where public.email_pref(prefs, 'draft') in ('both', 'turn')
  ),
  draft_warn as (
    select o.user_id, o.email, o.name, 'draft_warn'::text as kind, o.key, o.data from draft_on o
    where public.email_pref(o.prefs, 'draft') = 'both' and (o.data->>'minutes')::int >= 180 and (o.data->>'left_min')::int <= 120
  ),
  everything as (
    select * from reminders union all select * from sent_back union all select * from lineups
    union all select * from weekly union all select * from office
    union all select * from draft_turn union all select * from draft_warn
  )
  select e.* from everything e
  where not exists (select 1 from public.email_log l where l.user_id = e.user_id and l.kind = e.kind and l.key = e.key)
$function$;
