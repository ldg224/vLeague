-- Stakes self-lock (user, 5 Dec 2026): the office sees a round's results before kick-off (it simulates them), so an office member can lock
-- their own Stakes for that round. A row in stakes_self_locks stops that person placing or cancelling any pick on the round's matches
-- (over/under, result and score picks alike); everyone else bets as normal. Picks already made stay and settle as usual.
-- Checked by a trigger on stakes_picks, so every placing function is covered without rewriting it: an insert is refused, and so is a
-- delete made by stakes_cancel (it sets stakes.no_refund). Deletes from refunds, resets and removed matches still go through.
-- Rows are added with SQL by the office (Claude adds one whenever it shows the user a round's results). Additive and safe to re-run.
create table if not exists public.stakes_self_locks (
  user_id   uuid not null references auth.users(id) on delete cascade,
  week      int  not null,
  locked_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.stakes_self_locks enable row level security;
revoke all on public.stakes_self_locks from anon, authenticated;
grant select on public.stakes_self_locks to authenticated;
drop policy if exists stakes_self_locks_own on public.stakes_self_locks;
create policy stakes_self_locks_own on public.stakes_self_locks for select to authenticated using (user_id = auth.uid());

create or replace function public.stakes_self_lock_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare k public.stakes_picks := case when tg_op = 'DELETE' then old else new end; wk int;
begin
  if tg_op = 'DELETE' and coalesce(current_setting('stakes.no_refund', true), '') <> 'on' then return old; end if;
  select f.week into wk from public.stakes_lines l join public.fixtures f on f.id = l.fixture where l.id = k.line_id;
  if exists (select 1 from public.stakes_self_locks s where s.user_id = k.user_id and s.week = wk) then
    raise exception 'You''ve locked your Stakes for this round, so picks can''t be added or cancelled.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public.stakes_self_lock_check() from public, anon, authenticated;

drop trigger if exists stakes_self_lock on public.stakes_picks;
create trigger stakes_self_lock before insert or delete on public.stakes_picks for each row execute function public.stakes_self_lock_check();
