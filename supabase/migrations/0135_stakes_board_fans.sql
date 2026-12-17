-- Fans on the Stakes leaderboard (user, 17 Dec 2026: "should it just be their name and initial" - yes). The board (0072) ranked the active
-- clubs only; fan accounts (0132) could play but never showed. Now a fan who has made at least one pick is ranked with the clubs, by coins,
-- under their first name and the initial of their last ("Luke G."; one word stays as it is). A new column, fan, marks their rows.
-- The return type changes, so the function is dropped and made again (same grants). Needs 0061, 0063, 0072, 0132.

-- "Luke Grogan" -> "Luke G.", "Luke" -> "Luke", nothing -> "Fan"
create or replace function public.short_name(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when coalesce(btrim(p), '') = '' then 'Fan'
    when array_length(regexp_split_to_array(btrim(p), '\s+'), 1) = 1 then left(btrim(p), 20)
    else left((regexp_split_to_array(btrim(p), '\s+'))[1], 20) || ' ' ||
         upper(left((regexp_split_to_array(btrim(p), '\s+'))[array_length(regexp_split_to_array(btrim(p), '\s+'), 1)], 1)) || '.'
  end
$$;

drop function if exists public.stakes_board();
create function public.stakes_board() returns table (rank bigint, club text, name text, coins int, won int, settled int, mine boolean, fan boolean)
language sql stable security definer set search_path = public as $$
  with cfg as (select start_coins from public.stakes_settings where id = 1),
  per as (
    select c.code, c.name,
           coalesce((select max(w.coins) from public.stakes_wallets w join public.profiles pr on pr.id = w.user_id where pr.club = c.code), (select start_coins from cfg)) as coins,
           (select count(*)::int from public.stakes_picks k join public.profiles pr on pr.id = k.user_id where pr.club = c.code and k.status = 'won') as won,
           (select count(*)::int from public.stakes_picks k join public.profiles pr on pr.id = k.user_id where pr.club = c.code and k.status in ('won', 'lost')) as settled,
           exists (select 1 from public.profiles me where me.id = auth.uid() and me.club = c.code) as mine,
           false as fan
    from public.clubs c where c.status = 'active'
    union all
    select null, public.short_name(pr.display_name), w.coins,
           (select count(*)::int from public.stakes_picks k where k.user_id = pr.id and k.status = 'won'),
           (select count(*)::int from public.stakes_picks k where k.user_id = pr.id and k.status in ('won', 'lost')),
           pr.id = auth.uid(),
           true
    from public.profiles pr join public.stakes_wallets w on w.user_id = pr.id
    where pr.role = 'fan' and pr.club is null and exists (select 1 from public.stakes_picks k where k.user_id = pr.id)
  )
  select rank() over (order by p.coins desc), p.code, p.name, p.coins, p.won, p.settled, p.mine, p.fan
  from per p
  where auth.uid() is not null and (select show_board from public.stakes_settings where id = 1)
  order by 1, 3
$$;
revoke all on function public.stakes_board() from public, anon;
grant execute on function public.stakes_board() to authenticated;
