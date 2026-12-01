-- Advent calendar dealt per club (S-53, the user, 1 Dec 2026: "different for everyone, you get something random spread across for each
-- person"). Every club gets the same 24 items, but doors 2-11 and 13-23 are in the club's own random order. Door 1 (already opened by then),
-- door 12 (+1 Boosted Captain) and door 24 (Golden Captain) are the same for everyone. No item falls on two days running.
--   advent_club_days  a club's own deal: (club, day) -> item, amount. Private (no grants): advent_state shows an item only once its door is open.
--   advent_deal(club) deals a club its order if it hasn't one yet (random(), so nobody can work it out from this public file).
-- Every club is dealt now; a club added later is dealt when it first opens a door. advent_days stays as the item pool and the fixed doors.
-- advent_state and advent_open are as 0103 except that they read the club's deal. Additive and safe to re-run (a deal is never redealt).

create table if not exists public.advent_club_days (
  club   text not null references public.clubs (code) on delete cascade,
  day    int  not null references public.advent_days (day),
  item   text not null,
  amount int  not null check (amount > 0),
  primary key (club, day)
);
alter table public.advent_club_days enable row level security;
revoke all on public.advent_club_days from anon, authenticated;

create or replace function public.advent_deal(p_club text) returns void
language plpgsql security definer set search_path = public as $$
declare fixed int[] := array[1, 12, 24]; days int[]; pool public.advent_days[]; ok boolean; tries int := 0;
begin
  if p_club is null or exists (select 1 from public.advent_club_days where club = p_club) then return; end if;
  perform pg_advisory_xact_lock(hashtext('advent_deal:' || p_club));
  if exists (select 1 from public.advent_club_days where club = p_club) then return; end if;
  select array_agg(d.day order by d.day) into days from public.advent_days d where not d.day = any (fixed);
  loop
    tries := tries + 1;
    select array_agg(d order by random()) into pool from public.advent_days d where not d.day = any (fixed);
    create temp table if not exists _deal (day int primary key, item text, amount int) on commit drop;
    truncate _deal;
    insert into _deal select d.day, d.item, d.amount from public.advent_days d where d.day = any (fixed);
    insert into _deal select days[i], (pool[i]).item, (pool[i]).amount from generate_subscripts(days, 1) i;
    select bool_and(a.item <> b.item) into ok from _deal a join _deal b on b.day = a.day + 1;
    exit when ok or tries >= 500;
  end loop;
  insert into public.advent_club_days (club, day, item, amount) select p_club, day, item, amount from _deal on conflict do nothing;
end $$;
revoke all on function public.advent_deal(text) from public, anon, authenticated;

select public.advent_deal(c.code) from public.clubs c;

create or replace function public.advent_state() returns table (day int, today int, opened_at timestamptz, item text, amount int)
language sql stable security definer set search_path = public as $$
  select d.day, public.advent_today(), o.opened_at,
         case when o.day is not null or public.is_office() then coalesce(cd.item, d.item) end,
         case when o.day is not null or public.is_office() then coalesce(cd.amount, d.amount) end
  from public.advent_days d
  left join public.advent_club_days cd on cd.day = d.day and cd.club = public.my_club()
  left join public.advent_opens o on o.day = d.day and o.club = public.my_club()
  order by d.day
$$;
revoke all on function public.advent_state() from public, anon;
grant execute on function public.advent_state() to authenticated;

create or replace function public.advent_open(p_day int) returns table (day int, item text, amount int)
language plpgsql security definer set search_path = public as $$
declare me text := public.my_club(); who uuid := auth.uid(); t int := public.advent_today(); d public.advent_club_days; c public.stakes_settings;
begin
  if me is null then raise exception 'Your account isn''t linked to a club.'; end if;
  if t < 1 then raise exception 'The calendar opens on 1 December.'; end if;
  if not exists (select 1 from public.advent_days a where a.day = p_day) then raise exception 'There is no door %.', p_day; end if;
  if p_day > t then raise exception 'Door % opens on % December.', p_day, p_day; end if;
  if p_day < t then raise exception 'Door % could only be opened on % December.', p_day, p_day; end if;
  perform public.advent_deal(me);
  select * into d from public.advent_club_days a where a.club = me and a.day = p_day;
  insert into public.advent_opens (club, day, opened_by) values (me, p_day, who) on conflict do nothing;
  if not found then raise exception 'Your club has already opened door %.', p_day; end if;
  if d.item = 'coins' then
    c := public.stakes_cfg();
    insert into public.stakes_wallets (user_id, coins, claimed_on) values (who, c.start_coins, (now() at time zone 'Australia/Melbourne')::date)
    on conflict (user_id) do nothing;
    if found then insert into public.stakes_ledger (user_id, delta, reason, balance_after) values (who, c.start_coins, 'welcome', c.start_coins); end if;
    perform public.stakes_move(who, d.amount, 'advent');
  else
    insert into public.club_items (club, item, source) values (me, d.item, 'advent:' || p_day) on conflict (club, source) do nothing;
  end if;
  return query select d.day, d.item, d.amount;
end $$;
revoke all on function public.advent_open(int) from public, anon;
grant execute on function public.advent_open(int) to authenticated;
