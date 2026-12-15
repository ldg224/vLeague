-- Every club starts with its free releases again from 15 December 2026 (the user, S-56). Safe to re-run. Needs 0125.
-- releases_from: free releases are counted from here. It is apart from season_started_at, so the reset does not let a club sign back a player it
-- released earlier this season. A new season moves both.

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'office_settings' and column_name = 'releases_from') then
    alter table public.office_settings add column releases_from timestamptz not null default now();
  end if;
end $$;

create or replace function public.office_releases_start() returns timestamptz
language sql stable security definer set search_path = public as $$
  select greatest(releases_from, season_started_at) from public.office_settings where id = 1
$$;
revoke all on function public.office_releases_start() from public, anon, authenticated;

create or replace function public.office_do_release(p_club text, p_player text, p_by uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare c public.office_settings := public.office_cfg(); pl public.players; used int; b0 int; mid bigint; fid bigint;
begin
  perform public.office_lock_clubs(array[p_club]);
  select * into pl from public.players where id = p_player for update;
  if not found or pl.club is distinct from p_club then raise exception 'That player is no longer in the squad.'; end if;
  select count(*) into used from public.office_moves
  where club = p_club and kind = 'release' and undone_at is null and made_at >= public.office_releases_start();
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

create or replace function public.office_new_season() returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_office() then raise exception 'Only the league office can start a new season.'; end if;
  perform 1 from public.clubs order by code for update;   -- as every move locks, so none is half way through
  update public.office_settings set season_started_at = now(), releases_from = now(), updated_at = now() where id = 1;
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
  where club = my and kind = 'release' and undone_at is null and made_at >= public.office_releases_start();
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
