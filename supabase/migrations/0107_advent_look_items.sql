-- The Advent look items in the match video (S-53): Santa hats (door 4, 0105) and the festive goal graphic (door 13, a full-screen snowy GOAL
-- with the club's crest when it scores). club_items is private to its own club, so the match page asks this for every club wearing one,
-- in one call: rows of (item, clubs). Empty from Boxing Day (Melbourne time), as santa_hat_clubs. santa_hat_clubs stays for pages from
-- before this one. Additive and safe to re-run. Needs 0103.

create or replace function public.advent_look_clubs() returns table (item text, clubs text[])
language sql stable security definer set search_path = public as $$
  select i.item, array_agg(distinct i.club order by i.club)
  from public.club_items i
  where i.item in ('santa_hats', 'goal_graphic')
    and (now() at time zone 'Australia/Melbourne')::date between date '2026-12-01' and date '2026-12-25'
  group by i.item
$$;
revoke all on function public.advent_look_clubs() from public, anon;
grant execute on function public.advent_look_clubs() to authenticated;
