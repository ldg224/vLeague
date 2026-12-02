-- Stakes: a round's winnings can be multiplied (the office, 2 Dec 2026: "double the stakes payout for this round only", Round 10,
-- after the office's own mix-up with that round's matches).
-- stakes_round_boost holds a payout factor per round (fixtures.week). stakes_settle pays a winning pick floor(stake x odds x factor):
-- result, score (exact and right result) and player picks alike. A voided pick still just gets its stake back. Rounds without a row
-- pay as before. Picks keep their odds as placed, so the slip shows the usual return; the extra lands when the match is settled.
-- Additive: one new table, and stakes_settle as it is live (0081 and after) with the factor added. Safe to re-run.

create table if not exists public.stakes_round_boost (
  week int primary key,
  factor numeric not null default 1 check (factor > 0 and factor <= 10),
  note text,
  created_at timestamptz not null default now()
);
alter table public.stakes_round_boost enable row level security;
drop policy if exists stakes_round_boost_read on public.stakes_round_boost;
create policy stakes_round_boost_read on public.stakes_round_boost for select to authenticated using (true);
revoke insert, update, delete on public.stakes_round_boost from anon, authenticated;

insert into public.stakes_round_boost (week, factor, note)
values (10, 2, 'Round 10: double payout (the office, 2 Dec 2026)')
on conflict (week) do update set factor = excluded.factor, note = excluded.note;

create or replace function public.stakes_settle(p_fixture text)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare res jsonb; sm jsonb; k record; won boolean; n int := 0; pay int; v_actual numeric; ah int; aa int; exact boolean; right_result boolean;
        boost numeric;
begin
  if not exists (select 1 from public.fixtures f where f.id = p_fixture and public.stakes_match_over(f.starts_at, f.postponed)) then return 0; end if;
  select summary into sm from public.results where fixture = p_fixture;
  if sm is null then return 0; end if;
  select coalesce(b.factor, 1) into boost from public.fixtures f left join public.stakes_round_boost b on b.week = f.week where f.id = p_fixture;
  boost := coalesce(boost, 1);
  res := sm -> 'players'; ah := (sm ->> 'home')::int; aa := (sm ->> 'away')::int;
  for k in
    select pk.id, pk.user_id, pk.side, pk.result, pk.stake, pk.mult, pk.mult2, pk.pred_home, pk.pred_away, l.kind, l.player_id, l.stat, l.line
    from public.stakes_picks pk join public.stakes_lines l on l.id = pk.line_id
    where l.fixture = p_fixture and pk.status = 'open' for update of pk
  loop
    if k.kind = 'result' then
      if ah is null or aa is null then
        update public.stakes_picks set status = 'void', payout = k.stake, settled_at = now() where id = k.id;
        perform public.stakes_move(k.user_id, k.stake, 'void', k.id);
      else
        won := k.result = case when ah > aa then 'home' when ah < aa then 'away' else 'draw' end;
        pay := case when won then floor(k.stake * k.mult * boost)::int else 0 end;
        update public.stakes_picks set status = case when won then 'won' else 'lost' end, act_home = ah, act_away = aa, payout = pay, settled_at = now() where id = k.id;
        if won then perform public.stakes_move(k.user_id, pay, 'win', k.id); end if;
      end if;
    elsif k.kind = 'score' then
      if ah is null or aa is null then
        update public.stakes_picks set status = 'void', payout = k.stake, settled_at = now() where id = k.id;
        perform public.stakes_move(k.user_id, k.stake, 'void', k.id);
      else
        exact := k.pred_home = ah and k.pred_away = aa;
        right_result := sign(k.pred_home - k.pred_away) = sign(ah - aa);
        pay := case when exact then floor(k.stake * k.mult * boost)::int when right_result then floor(k.stake * k.mult2 * boost)::int else 0 end;
        update public.stakes_picks set status = case when pay > 0 then 'won' else 'lost' end, act_home = ah, act_away = aa, payout = pay, settled_at = now() where id = k.id;
        if pay > 0 then perform public.stakes_move(k.user_id, pay, 'win', k.id); end if;
      end if;
    else
      v_actual := case when res is not null and coalesce((res -> k.player_id ->> 'min')::numeric, 0) > 0 then coalesce((res -> k.player_id ->> k.stat)::numeric, 0) end;   -- a stat the summary lacks counts as 0 for a player who played
      if v_actual is null then
        update public.stakes_picks set status = 'void', payout = k.stake, settled_at = now() where id = k.id;
        perform public.stakes_move(k.user_id, k.stake, 'void', k.id);
      else
        won := (k.side = 'over' and v_actual > k.line) or (k.side = 'under' and v_actual < k.line);
        pay := case when won then floor(k.stake * k.mult * boost)::int else 0 end;
        update public.stakes_picks set status = case when won then 'won' else 'lost' end, actual = v_actual, payout = pay, settled_at = now() where id = k.id;
        if won then perform public.stakes_move(k.user_id, pay, 'win', k.id); end if;
      end if;
    end if;
    n := n + 1;
  end loop;
  return n;
end $function$;
