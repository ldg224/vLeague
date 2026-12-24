-- 0125 (S-56): releases any time, the season's count, the round and finals locks, no signing back, the signings switch and its wait, a new season.
do $$
declare t1 text; t2 text; t3 text; l1 text; fa text; fb text; st jsonb; mv bigint; q bigint; o bigint; w int;
begin
  -- a club with more than 16 players on the live project gives up its cheapest spare ones (rolled back), as the tests set a most of 16
  while exists (select 1 from public.players where club = 'SKS' having count(*) > 16) loop
    update public.players set club = null where id = (select p.id from public.players p where p.club = 'SKS'
      and (select count(*) from public.players o where o.club = 'SKS' and o.position = p.position) > 4 order by p.value, p.id limit 1);
  end loop;
  update public.office_settings set cap = 10000000, squad_min = 11, window_open = false;
  t1 := pg_temp.pl('TUR', 'MID', 1); t2 := pg_temp.pl('TUR', 'DEF', 1); t3 := pg_temp.pl('TUR', 'MID', 2); l1 := pg_temp.pl('LAU', 'MID', 1);
  fa := pg_temp.pl(null, 'MID', 1); fb := pg_temp.pl(null, 'MID', 2);
  perform pg_temp.ok('setup: squads are not locked for the finals', not public.office_finals_locked());

  -- ---- window closed: a release happens now, a signing and a trade still wait
  perform pg_temp.act('tur');
  mv := public.office_release(t1);
  st := public.office_state();
  perform pg_temp.ok('closed window: the release goes through at once', mv is not null and pg_temp.club_of(t1) is null);
  perform pg_temp.ok('state: releases open, signings and trades closed', st -> 'moves' = '{"release": "open", "sign": "closed", "trade": "closed"}'::jsonb, st ->> 'moves');
  perform pg_temp.ok('state: he is listed as one you cannot sign back', st -> 'blocked' ->> t1 like '%until next season%', st ->> 'blocked');
  perform pg_temp.err('signing back is refused', format('select public.office_sign(%L)', t1), 'until next season');
  perform pg_temp.act('lau');
  perform pg_temp.ok('another club is not blocked (signings window only: no wait)', not (public.office_state() -> 'blocked' ? t1));
  perform pg_temp.ok('a signing still waits for the window', public.office_sign(fa) is null and pg_temp.club_of(fa) is null);
  o := public.office_offer('TUR', array[l1], array[t3]);
  perform pg_temp.act('tur');
  perform pg_temp.ok('an accepted trade still waits for the window', public.office_respond(o, true) is null and pg_temp.club_of(l1) = 'LAU');

  -- ---- 0126: the count starts again without a new season; signing back stays blocked
  perform pg_temp.act('su');
  update public.office_settings set releases_from = now() + interval '1 second';
  perform pg_temp.act('tur');
  st := public.office_state();
  perform pg_temp.ok('fresh count: none used, and he still cannot be signed back', (st #>> '{releases,used}')::int = 0 and st -> 'blocked' ? t1, st ->> 'releases');
  perform pg_temp.act('su');
  update public.office_settings set releases_from = now() - interval '1 minute';
  perform pg_temp.act('tur');

  -- ---- signings any time
  perform pg_temp.err('a manager cannot switch signings on', 'select public.office_save_settings(''{"signings_anytime": true}'')', 'Only the league office');
  perform pg_temp.act('office');
  perform public.office_save_settings('{"signings_anytime": true}');
  perform pg_temp.act('su');
  perform pg_temp.ok('switched on: the waiting signing goes through, the trade still waits', pg_temp.club_of(fa) = 'LAU' and (select status from public.office_queue where offer_id = o) = 'queued'
    or (select note like '%16 at most%' from public.office_queue where player = fa and kind = 'sign' and club = 'LAU' and offer_id is null order by id desc limit 1), (select string_agg(kind || ' ' || status || ' ' || coalesce(note, ''), '; ') from public.office_queue where club in ('TUR', 'LAU')));
  update public.players set club = null where id = pg_temp.pl('SKS', 'MID', 1);   -- room for one
  perform pg_temp.act('sks');
  perform pg_temp.err('a newly released player cannot be signed yet', format('select public.office_sign(%L)', t1), 'next round has been played');
  perform pg_temp.act('su');
  update public.office_settings set window_open = true;
  perform pg_temp.ok('0130: with the window open he does not have to wait, but his old club still cannot sign him', public.office_sign_block('SKS', t1) is null and public.office_sign_block('TUR', t1) like '%until next season%');
  update public.office_settings set window_open = false;
  perform pg_temp.act('sks');
  perform pg_temp.ok('a free agent nobody released can be signed at once', public.office_sign(fb) is not null and pg_temp.club_of(fb) = 'SKS');
  perform pg_temp.act('su');
  update public.players set club = null where id = fb;

  -- ---- a round: everything waits; after it the released player can sign
  update public.office_moves set made_at = now() - interval '30 seconds' where id = mv;
  insert into public.rounds (week) values (97) on conflict (week) do nothing;
  insert into public.fixtures (id, week, home, away, starts_at) values ('zz-office-97', 97, 'TUR', 'LAU', now() - interval '61 minutes');
  insert into public.deadlines (week, locks_at) values (97, now() - interval '10 seconds') on conflict (week) do update set locks_at = excluded.locks_at, locked_at = null;
  perform pg_temp.act('tur');
  perform pg_temp.ok('round: a release waits', public.office_release(t2) is null and pg_temp.club_of(t2) = 'TUR' and public.office_state() #>> '{moves,release}' = 'round');
  perform pg_temp.err('round: the same release twice is refused', format('select public.office_release(%L)', t2), 'already waiting');
  perform pg_temp.act('su');
  perform pg_temp.ok('round: he still cannot be signed while it is played', public.office_registration_wait(t1));
  insert into public.results (fixture, summary) values ('zz-office-97', '{}'::jsonb);
  perform public.office_process_queue();
  perform pg_temp.ok('round over: the waiting release goes through', pg_temp.club_of(t2) is null);
  perform pg_temp.act('sks');
  perform pg_temp.ok('round over: the earlier released player can be signed', public.office_sign(t1) is not null and pg_temp.club_of(t1) = 'SKS');
  perform pg_temp.err('round over: the one released after it waits for the next', format('select public.office_sign(%L)', t2), 'next round has been played');

  -- ---- the squad's least
  perform pg_temp.act('su');
  update public.office_settings set pos_min = '{"GK": 0, "DEF": 0, "MID": 0, "FWD": 0}'::jsonb;
  update public.players set club = null where id in (select id from public.players where club = 'TUR' order by value offset 11);
  perform pg_temp.act('tur');
  perform pg_temp.err('squad: an 11-player squad cannot release', format('select public.office_release(%L)', (select id from public.players where club = 'TUR' order by id limit 1)), 'at least 11');

  -- ---- the finals lock
  perform pg_temp.act('su');
  insert into public.rounds (week) values (98) on conflict (week) do nothing;
  insert into public.fixtures (id, week, home, away, starts_at, stage) values ('zz-office-98', 98, 'TUR', 'LAU', now() + interval '5 days', 'GF');
  perform pg_temp.ok('finals: locked from the last regular round''s line-up lock', public.office_finals_locked());
  update public.office_settings set window_open = true;
  perform pg_temp.act('lau');
  perform pg_temp.err('finals: no releases', format('select public.office_release(%L)', pg_temp.pl('LAU', 'DEF', 1)), 'locked for the finals');
  perform pg_temp.err('finals: no signings', format('select public.office_sign(%L)', pg_temp.pl(null, 'DEF', 1)), 'locked for the finals');
  perform pg_temp.ok('finals: the state says so', public.office_state() -> 'moves' = '{"release": "finals", "sign": "finals", "trade": "finals"}'::jsonb);
  perform pg_temp.act('su');
  perform pg_temp.ok('finals: a waiting trade keeps waiting, window or not', (select status from public.office_queue where offer_id = o) = 'queued');

  -- ---- a new season
  update public.office_settings set releases_per_window = 0, window_open = false;
  insert into public.office_release_fees (club, player, wage, fee) values ('TUR', t2, 5000, 500);
  perform pg_temp.act('tur');
  perform pg_temp.err('new season: managers cannot start one', 'select public.office_new_season()', 'Only the league office');
  perform pg_temp.act('anon');
  perform pg_temp.err('new season: nor can a guest', 'select public.office_new_season()', 'permission denied');
  perform pg_temp.act('office');
  perform public.office_new_season();
  perform pg_temp.act('su');
  update public.office_moves set made_at = now() - interval '1 second' where made_at = now();   -- (one transaction: its moves are older than the new season)
  perform pg_temp.ok('new season: the finals lock is off and the fees are cleared', not public.office_finals_locked() and public.office_fees('TUR') = 0);
  perform pg_temp.act('tur');
  st := public.office_state();
  perform pg_temp.ok('new season: the count starts again and nobody is blocked', (st #>> '{releases,used}')::int = 0 and st -> 'blocked' = '{}'::jsonb, st ->> 'blocked');
  perform pg_temp.err('grants: the helpers are not callable', 'select public.office_finals_locked()', 'permission denied');
  perform pg_temp.act('su');
end $$;
select name, ok, detail from t_log order by n;
