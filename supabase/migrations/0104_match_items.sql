-- Match items on the team sheet (S-53, the user, 29 Nov 2026): a club spends one of its Advent items (club_items, 0103) on a round's
-- team sheet. The user's rules: ONE item per match per club; every item is allowed in finals (and Summer Cup knockouts); the Golden Captain
-- can be used in any round, preseason included; the other items not in preseason (as the Boosted Captain). The Golden Captain replaces
-- the Boosted Captain, so a sheet can't have both.
-- The sheet carries `items`: {item: target}, a player id in the XI for the Sports drink and Golden boots (a forward or midfielder), true for
-- the rest (the engine, js/sim/hcl_sim/items.py). Private in submitted_sheets until the lock, then copied into week_sheets.items (public,
-- so the match page can mark it). Uses are counted like the Boosted Captain's (0082): a use counts while its round is coming up or its
-- match was played with the item (the result's summary.items lists it); a postponed match, or an item that couldn't play, gives it back.
-- club_items.used_week stays unused: uses are worked out, never written. Additive and safe to re-run. Needs 0097, 0103.

alter table public.week_sheets add column if not exists items jsonb check (items is null or jsonb_typeof(items) = 'object');

create or replace function public.match_item_codes() returns text[]
language sql immutable as $$
  select array['sports_drink', 'keeper_gloves', 'golden_boots', 'golden_captain', 'oranges', 'team_talk', 'deadball_socks']
$$;

-- A sheet's items, or null when it has none (missing, JSON null, empty, or not an object).
create or replace function public.sheet_items(p_sheet jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p_sheet->'items') = 'object' and p_sheet->'items' <> '{}'::jsonb then p_sheet->'items' end
$$;

-- The items a club has spent (or is holding for a round that hasn't locked): one row per round and item.
create or replace function public.item_uses(p_club text) returns table (week int, item text)
language sql stable security definer set search_path = public as $$
  select w.week, k.item from public.week_sheets w cross join lateral jsonb_object_keys(w.items) k(item)
  where w.club = p_club and w.items is not null and exists (
    select 1 from public.fixtures f left join public.results r on r.fixture = f.id
    where f.week = w.week and p_club in (f.home, f.away) and not coalesce(f.postponed, false)
      and (r.fixture is null or coalesce(r.summary->'items'->p_club, '[]') ? k.item))
  union
  select s.week, k.item from public.submitted_sheets s join public.deadlines d on d.week = s.week
  cross join lateral jsonb_object_keys(public.sheet_items(s.sheet)) k(item)
  where s.club = p_club and d.locked_at is null and public.sheet_items(s.sheet) is not null and exists (
    select 1 from public.fixtures f where f.week = s.week and p_club in (f.home, f.away) and not coalesce(f.postponed, false))
$$;
revoke all on function public.item_uses(text) from public, anon, authenticated;

create or replace function public.my_item_uses() returns table (week int, item text)
language sql stable security definer set search_path = public as $$
  select u.week, u.item from public.item_uses(public.my_club()) u
$$;
revoke all on function public.my_item_uses() from public, anon;
grant execute on function public.my_item_uses() to authenticated;

-- As 0103, and the sheet's item must be one the club has left, allowed in that round, on a player who can take it.
create or replace function public.submit_team_sheet(p_week int, p_sheet jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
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
end $$;
revoke all on function public.submit_team_sheet(int, jsonb) from public, anon;
grant execute on function public.submit_team_sheet(int, jsonb) to authenticated;

-- As 0097, and the items are copied across from the submitted sheet. A random XI never has any.
create or replace function public.lock_due_weeks() returns integer
language plpgsql security definer set search_path = public as $$
declare d record; n int := 0;
begin
  for d in select * from public.deadlines where locked_at is null and locks_at <= now() order by week for update loop
    insert into public.week_sheets (week, club, formation, tactics, lineup, bench, captain, penalties, freekicks, corners, kit, saved_at, submitted, random, boost, shape, items)
    select d.week, v.club, v.sheet->>'formation', coalesce(v.sheet->'tactics', '{}'), coalesce(v.sheet->'lineup', '{}'),
           coalesce(v.sheet->'bench', '[]'), v.sheet->>'captain', v.sheet->>'penalties', v.sheet->>'freekicks',
           v.sheet->>'corners', nullif(v.sheet->>'kit', ''), v.saved_at, v.submitted, not v.submitted, v.submitted and public.sheet_boosted(v.sheet),
           case when v.submitted then public.sheet_shape(v.sheet) end,
           case when v.submitted then public.sheet_items(v.sheet) end
    from (
      select s.club, s.sheet, s.submitted_at as saved_at, true as submitted
      from public.submitted_sheets s where s.week = d.week and s.submitted_at <= d.locks_at
      union all
      select c.code, public.random_week_sheet(c.code), d.locks_at, false
      from public.clubs c
      where exists (select 1 from public.fixtures f where f.week = d.week and c.code in (f.home, f.away) and not coalesce(f.postponed, false))
        and not exists (select 1 from public.submitted_sheets s where s.week = d.week and s.club = c.code and s.submitted_at <= d.locks_at)
        and exists (select 1 from public.players p where p.club = c.code)
    ) v
    on conflict (week, club) do nothing;
    update public.deadlines set locked_at = now() where week = d.week;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.lock_due_weeks() from public, anon, authenticated;
