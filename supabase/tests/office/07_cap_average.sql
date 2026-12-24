-- Cap penalties from the average wage bill (0143): recording at a real line-up lock, what counts, the average, unlocking, a postponed match, apply.
do $$
declare w1 int; w2 int; cupw int; frw int; x record; k text; b int; r jsonb; me jsonb; n int; tot int; ko timestamptz; fx text;
begin
  perform pg_temp.act('su');
  update public.office_settings set cap = 125000, over_limit = 30000, cap_avg_from = now() - interval '1 minute';
  delete from public.office_cap_bills;
  -- the first two league weeks to come that TUR plays in
  select min(f.week) into w1 from public.fixtures f join public.deadlines d on d.week = f.week join public.rounds o on o.week = f.week
   where d.locked_at is null and f.stage is null and o.kind = 'regular' and o.counts_for_ladder and 'TUR' in (f.home, f.away);
  select min(f.week) into w2 from public.fixtures f join public.deadlines d on d.week = f.week join public.rounds o on o.week = f.week
   where d.locked_at is null and f.stage is null and o.kind = 'regular' and o.counts_for_ladder and 'TUR' in (f.home, f.away) and f.week > w1;
  select min(o.week) into cupw from public.rounds o join public.deadlines d on d.week = o.week where not o.counts_for_ladder and d.locked_at is null and o.kind <> 'friendly';
  select min(o.week) into frw from public.rounds o join public.deadlines d on d.week = o.week where o.kind = 'friendly' and d.locked_at is null;
  select jsonb_path_query_first(jsonb_agg(to_jsonb(s)), '$[*] ? (@.club == "TUR")') into me from public.office_cap_sums() s; tot := (me ->> 'togo')::int;
  perform pg_temp.ok('start: nothing recorded, matches to come, no points', (me ->> 'played')::int = 0 and tot > 0 and (me ->> 'points')::int = 0, me::text);

  -- a real lock records every club
  b := public.office_bill('TUR');
  update public.deadlines set locks_at = now() where week = w1;
  perform public.lock_due_weeks();
  perform pg_temp.ok('lock: every club''s bill is recorded', (select count(*) from public.office_cap_bills where week = w1) = (select count(*) from public.clubs where status is distinct from 'withdrawn' and status is distinct from 'pending')
    and (select bill from public.office_cap_bills where week = w1 and club = 'TUR') = b);
  perform pg_temp.ok('lock: the sheets still lock', exists (select 1 from public.week_sheets where week = w1 and club = 'TUR'));
  select * into x from public.office_cap_sums() where club = 'TUR';
  perform pg_temp.ok('lock: one match in, one fewer to come', x.played = 1 and x.togo = tot - 1 and x.avg_bill = b and x.sum_over = b - 125000, to_jsonb(x)::text);
  perform pg_temp.ok('week off: a club without a match has nothing in', not exists (select 1 from public.office_cap_sums() s where s.played > 0
    and not exists (select 1 from public.fixtures f where f.week = w1 and s.club in (f.home, f.away))));

  -- friendlies and cup-only rounds do not count
  if frw is not null then update public.deadlines set locks_at = now() where week = frw; end if;
  if cupw is not null then update public.deadlines set locks_at = now() where week = cupw; end if;
  perform public.lock_due_weeks();
  perform pg_temp.ok('friendly and cup-only rounds do not count', (select max(played) from public.office_cap_sums()) = 1, coalesce(frw::text, '-') || ' ' || coalesce(cupw::text, '-'));

  -- the average: $27,000 over then $3,000 under = $12,000 over -> 6 points; and the ladder's edges
  update public.office_cap_bills set bill = 152000 where week = w1 and club = 'TUR';
  insert into public.office_cap_bills (week, club, bill, cap) values (w2, 'TUR', 122000, 125000);
  select * into x from public.office_cap_sums() where club = 'TUR';
  perform pg_temp.ok('average: over and under even out', x.played = 2 and x.avg_over = 12000 and x.avg_bill = 137000 and x.points = 6, to_jsonb(x)::text);
  update public.office_cap_bills set bill = 98000 where week = w2 and club = 'TUR';
  perform pg_temp.ok('average: on the cap is 0 points', (select points = 0 and avg_over = 0 from public.office_cap_sums() where club = 'TUR'));

  -- a postponed match leaves the average and is still to come
  update public.fixtures set postponed = true where week = w2 and 'TUR' in (home, away);
  select * into x from public.office_cap_sums() where club = 'TUR';
  perform pg_temp.ok('postponed: out of the average, still to come', x.played = 1 and x.avg_over = 27000 and x.togo = tot - 1, to_jsonb(x)::text);
  update public.fixtures set postponed = false where week = w2 and 'TUR' in (home, away);

  -- bills from before the start date do not count
  update public.office_cap_bills set recorded_at = now() - interval '1 day' where week = w2;
  perform pg_temp.ok('start date: older bills do not count', (select played = 1 from public.office_cap_sums() where club = 'TUR'));

  -- reads and apply
  perform pg_temp.act('lau');
  r := public.office_cap_averages();
  perform pg_temp.ok('read: a manager sees every club', jsonb_array_length(r -> 'clubs') > 8 and not (r ->> 'applied')::boolean and (r ->> 'cap')::int = 125000, left(r::text, 300));
  perform pg_temp.err('read: the table itself is closed', 'select * from public.office_cap_bills', 'permission denied');
  perform pg_temp.err('apply: not a manager', 'select public.office_apply_cap_penalties()', 'Only the league office');
  perform pg_temp.act('anon');
  perform pg_temp.err('read: not a guest', 'select public.office_cap_averages()', 'permission denied');
  perform pg_temp.act('office');
  r := public.office_apply_cap_penalties('test');
  perform pg_temp.act('su');
  perform pg_temp.ok('apply: from the average, not the bill now', (select points = -21 and bill = 152000 and over = 27000 from public.points_adjustments where club = 'TUR' and reason = 'Cap penalty' and undone_at is null), r::text);
  perform pg_temp.act('office'); perform public.office_undo_cap_penalties();

  -- unlocking the week takes its bills out
  perform public.office_unlock_week(w1);
  perform pg_temp.act('su');
  perform pg_temp.ok('unlock: the week''s bills go', not exists (select 1 from public.office_cap_bills where week = w1));
end $$;
select name, ok, detail from t_log order by n;
