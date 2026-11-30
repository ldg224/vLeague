-- Santa hats (S-53, Advent door 4): a club that opened door 4 has a santa_hats item (club_items, 0103), and its players wear Santa hats in
-- the match video until Boxing Day. club_items is private to its own club, so the match page asks this instead: the clubs wearing hats
-- right now (any match watched, either side, for anyone signed in). Empty before 4 December and from Boxing Day (Melbourne time).
-- Additive and safe to re-run. Needs 0103.

create or replace function public.santa_hat_clubs() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct i.club order by i.club), '{}')
  from public.club_items i
  where i.item = 'santa_hats'
    and (now() at time zone 'Australia/Melbourne')::date between date '2026-12-01' and date '2026-12-25'
$$;
revoke all on function public.santa_hat_clubs() from public, anon;
grant execute on function public.santa_hat_clubs() to authenticated;
