-- Stakes: an open pick that gets deleted always gives its Coins back (1 Dec 2026).
-- Picks hang off their line (on delete cascade), and lines hang off their fixture. So when a game's lines are rebuilt, or the
-- fixture is deleted and made again (as happened to TUR v NGY in Round 6), every open pick on it vanished with its stake.
-- A row trigger on stakes_picks now refunds any open pick as it is deleted, whatever deletes it, and writes a 'void' ledger
-- row against the pick. Settled picks (won/lost/void) are history and refund nothing.
-- stakes_cancel already refunds the pick itself (reason 'cancel'), so it switches the trigger off around its own delete.
-- stakes_reset is left alone: the refund lands first, then the reset sets every wallet to the target, so the end balance is the same.
-- When a whole user is deleted (auth.users cascade) nothing is refunded: there is no one left to pay.
-- Safe to re-run. Needs 0074 (stakes_cancel, stakes_round_lock).

create or replace function public.stakes_refund_deleted_pick() returns trigger
language plpgsql security definer set search_path = public as $$
declare bal int;
begin
  if old.status = 'open'
     and coalesce(current_setting('stakes.no_refund', true), '') <> 'on'
     and exists (select 1 from auth.users u where u.id = old.user_id) then
    update public.stakes_wallets set coins = coins + old.stake where user_id = old.user_id returning coins into bal;
    if bal is not null then
      insert into public.stakes_ledger (user_id, delta, reason, pick_id, balance_after)
      values (old.user_id, old.stake, 'void', old.id, bal);
    end if;
  end if;
  return old;
end $$;
revoke all on function public.stakes_refund_deleted_pick() from public, anon, authenticated;

drop trigger if exists stakes_picks_refund on public.stakes_picks;
create trigger stakes_picks_refund before delete on public.stakes_picks
  for each row execute function public.stakes_refund_deleted_pick();

-- Same as 0074, with the trigger switched off around its own delete so the Coins come back once.
create or replace function public.stakes_cancel(p_line bigint) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); k public.stakes_picks; f public.fixtures; lk timestamptz;
begin
  if me is null then raise exception 'sign in first'; end if;
  select * into k from public.stakes_picks where user_id = me and line_id = p_line and status = 'open' for update;
  if not found then raise exception 'no open pick on this line'; end if;
  select fx.* into f from public.stakes_lines l join public.fixtures fx on fx.id = l.fixture where l.id = p_line;
  lk := public.stakes_round_lock(f.week);
  if lk is null or lk <= now() then raise exception 'picks for this round have closed'; end if;
  perform set_config('stakes.no_refund', 'on', true);
  delete from public.stakes_picks where id = k.id;
  perform set_config('stakes.no_refund', '', true);
  return public.stakes_move(me, k.stake, 'cancel', k.id);
end $$;
