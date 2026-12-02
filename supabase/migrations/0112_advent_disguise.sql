-- Advent: a door can be shown as something other than what's inside (the user, 2 Dec 2026). The club still gets the real prize (club_items or
-- Coins, exactly as 0109); only what the calendar shows is changed. What a disguised door shows lives in advent_disguises, which nobody can read
-- directly. advent_state and advent_open send item 'dud' with the shown name and text instead of the real item, so the page never has it.
-- The office sees the real items. Additive; advent_state and advent_open gain two columns (shown_name, shown_does), so they are dropped and remade.

create table if not exists public.advent_disguises (
  club text not null references public.clubs (code) on delete cascade,
  day  int  not null references public.advent_days (day),
  name text not null,
  does text not null default '',
  primary key (club, day)
);
alter table public.advent_disguises enable row level security;
revoke all on public.advent_disguises from anon, authenticated;

drop function if exists public.advent_state();
create function public.advent_state() returns table (day int, today int, opened_at timestamptz, item text, amount int, shown_name text, shown_does text)
language sql stable security definer set search_path = public as $$
  select d.day, public.advent_today(), o.opened_at,
         case when o.day is null and not public.is_office() then null when g.day is not null and not public.is_office() then 'dud' else coalesce(cd.item, d.item) end,
         case when o.day is null and not public.is_office() then null when g.day is not null and not public.is_office() then null else coalesce(cd.amount, d.amount) end,
         case when o.day is not null and not public.is_office() then g.name end,
         case when o.day is not null and not public.is_office() then g.does end
  from public.advent_days d
  left join public.advent_club_days cd on cd.day = d.day and cd.club = public.my_club()
  left join public.advent_opens o on o.day = d.day and o.club = public.my_club()
  left join public.advent_disguises g on g.day = d.day and g.club = public.my_club()
  order by d.day
$$;
revoke all on function public.advent_state() from public, anon;
grant execute on function public.advent_state() to authenticated;

drop function if exists public.advent_open(int);
create function public.advent_open(p_day int) returns table (day int, item text, amount int, shown_name text, shown_does text)
language plpgsql security definer set search_path = public as $$
declare me text := public.my_club(); who uuid := auth.uid(); t int := public.advent_today(); d public.advent_club_days; c public.stakes_settings; g public.advent_disguises;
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
  select * into g from public.advent_disguises a where a.club = me and a.day = p_day;
  if g.day is not null and not public.is_office() then return query select d.day, 'dud'::text, null::int, g.name, g.does;
  else return query select d.day, d.item, d.amount, null::text, null::text; end if;
end $$;
revoke all on function public.advent_open(int) from public, anon;
grant execute on function public.advent_open(int) to authenticated;
