-- Advent calendar (S-53, the user, 29 Nov 2026): an Advent tab from 1 to 25 December 2026 (gone on Boxing Day) with 24 doors.
-- Door N can be opened only on N December, Melbourne time (midnight to midnight): a missed door is gone for good (the user, 29 Nov 2026). Every club gets the
-- same item on the same day. Coins go straight into the opener's Stakes wallet; everything else becomes one of the club's items (club_items),
-- used later on a team sheet or kept for good (the kit slot).
--   advent_days   the 24 doors and what is behind them. Nobody reads it directly: advent_state shows a door's item only once it is open.
--   advent_opens  which club opened which door, when and who.
--   club_items    a club's items (from the calendar, later maybe elsewhere): one row per item, used_week set once it is spent on a team sheet.
--   advent_today()   0 before 1 Dec 2026, 1..25 through December to Christmas Day, 26 from Boxing Day.
--   advent_state()   the 24 doors for the caller's club: { day, today, opened_at, item, amount } (item and amount only on opened doors; the office sees all).
--   advent_open(day) opens a door for the caller's club and hands over its item.
--   my_boost_allowance() the caller's Boosted Captain uses this season: 5 plus any +1 Boosted Captain items.
-- submit_team_sheet is as 0082 except that the boost limit is that allowance.

create table if not exists public.advent_days (
  day    int  primary key check (day between 1 and 24),
  item   text not null check (item in ('coins', 'sports_drink', 'keeper_gloves', 'santa_hats', 'oranges', 'golden_boots', 'deadball_socks',
                                       'team_talk', 'boost_plus', 'goal_graphic', 'kit_slot', 'golden_captain')),
  amount int  not null default 1 check (amount > 0)
);
insert into public.advent_days (day, item, amount) values
  (1, 'sports_drink', 1), (2, 'coins', 250), (3, 'keeper_gloves', 1), (4, 'santa_hats', 1), (5, 'oranges', 1), (6, 'coins', 250),
  (7, 'golden_boots', 1), (8, 'sports_drink', 1), (9, 'deadball_socks', 1), (10, 'coins', 500), (11, 'team_talk', 1), (12, 'boost_plus', 1),
  (13, 'goal_graphic', 1), (14, 'sports_drink', 1), (15, 'coins', 250), (16, 'keeper_gloves', 1), (17, 'oranges', 1), (18, 'kit_slot', 1),
  (19, 'golden_boots', 1), (20, 'coins', 500), (21, 'deadball_socks', 1), (22, 'team_talk', 1), (23, 'sports_drink', 1), (24, 'golden_captain', 1)
on conflict (day) do update set item = excluded.item, amount = excluded.amount;

create table if not exists public.advent_opens (
  club      text not null references public.clubs (code) on delete cascade,
  day       int  not null references public.advent_days (day),
  opened_at timestamptz not null default now(),
  opened_by uuid,
  primary key (club, day)
);

create table if not exists public.club_items (
  id        bigint generated always as identity primary key,
  club      text not null references public.clubs (code) on delete cascade,
  item      text not null,
  source    text not null,              -- where it came from, e.g. 'advent:7'
  got_at    timestamptz not null default now(),
  used_week int,                        -- the round it was spent in (team sheet items); null while unused
  used_at   timestamptz,
  unique (club, source)
);
create index if not exists club_items_club on public.club_items (club, item);

alter table public.advent_days enable row level security;
alter table public.advent_opens enable row level security;
alter table public.club_items enable row level security;
revoke all on public.advent_days, public.advent_opens, public.club_items from anon, authenticated;
drop policy if exists advent_opens_own on public.advent_opens;
create policy advent_opens_own on public.advent_opens for select to authenticated using (club = public.my_club() or public.is_office());
drop policy if exists club_items_own on public.club_items;
create policy club_items_own on public.club_items for select to authenticated using (club = public.my_club() or public.is_office());
grant select on public.advent_opens, public.club_items to authenticated;

create or replace function public.advent_today() returns int
language sql stable set search_path = public as $$
  select case
    when (now() at time zone 'Australia/Melbourne')::date < date '2026-12-01' then 0
    when (now() at time zone 'Australia/Melbourne')::date > date '2026-12-25' then 26
    else extract(day from (now() at time zone 'Australia/Melbourne'))::int end
$$;
grant execute on function public.advent_today() to authenticated;

create or replace function public.advent_state() returns table (day int, today int, opened_at timestamptz, item text, amount int)
language sql stable security definer set search_path = public as $$
  select d.day, public.advent_today(), o.opened_at,
         case when o.day is not null or public.is_office() then d.item end,
         case when o.day is not null or public.is_office() then d.amount end
  from public.advent_days d
  left join public.advent_opens o on o.day = d.day and o.club = public.my_club()
  order by d.day
$$;
revoke all on function public.advent_state() from public, anon;
grant execute on function public.advent_state() to authenticated;

create or replace function public.advent_open(p_day int) returns table (day int, item text, amount int)
language plpgsql security definer set search_path = public as $$
declare me text := public.my_club(); who uuid := auth.uid(); t int := public.advent_today(); d public.advent_days; c public.stakes_settings;
begin
  if me is null then raise exception 'Your account isn''t linked to a club.'; end if;
  if t < 1 then raise exception 'The calendar opens on 1 December.'; end if;
  select * into d from public.advent_days a where a.day = p_day;
  if d.day is null then raise exception 'There is no door %.', p_day; end if;
  if p_day > t then raise exception 'Door % opens on % December.', p_day, p_day; end if;
  if p_day < t then raise exception 'Door % could only be opened on % December.', p_day, p_day; end if;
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

create or replace function public.boost_allowance(p_club text) returns int
language sql stable security definer set search_path = public as $$
  select 5 + (select count(*)::int from public.club_items i where i.club = p_club and i.item = 'boost_plus')
$$;
revoke all on function public.boost_allowance(text) from public, anon, authenticated;

create or replace function public.my_boost_allowance() returns int
language sql stable security definer set search_path = public as $$ select public.boost_allowance(public.my_club()) $$;
revoke all on function public.my_boost_allowance() from public, anon;
grant execute on function public.my_boost_allowance() to authenticated;

-- As 0082, with the limit from boost_allowance.
create or replace function public.submit_team_sheet(p_week int, p_sheet jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare me text := public.my_club(); d public.deadlines; at timestamptz := now(); lim int;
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
  if p_sheet->'boost' = 'true'::jsonb then
    if not public.sheet_boosted(p_sheet) then raise exception 'Boosted Captain needs a captain in your XI.'; end if;
    if exists (select 1 from public.rounds r where r.week = p_week and r.kind = 'preseason') then
      raise exception 'Boosted Captain can''t be used in preseason.';
    end if;
    lim := public.boost_allowance(me);
    if (select count(*) from public.boost_weeks(me) b where b.week <> p_week) >= lim then
      raise exception 'You''ve used all % Boosted Captain uses this season.', lim;
    end if;
  end if;
  insert into public.submitted_sheets (club, week, sheet, submitted_at, submitted_by) values (me, p_week, p_sheet, at, auth.uid())
  on conflict (club, week) do update set sheet = excluded.sheet, submitted_at = excluded.submitted_at, submitted_by = excluded.submitted_by;
  return at;
end $$;
revoke all on function public.submit_team_sheet(int, jsonb) from public, anon;
grant execute on function public.submit_team_sheet(int, jsonb) to authenticated;
