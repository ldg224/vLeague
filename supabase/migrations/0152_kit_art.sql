-- S-64 (27 Dec 2026): the league bot designs kits (js/ask-kit.js, supabase/functions/ask/kitart.ts). Cloudflare paints them on its free plan, which has a daily
-- allowance for the whole league that starts again at midnight UTC.
--   kit_art_uses     who had a design made and when, for the limits. A design that failed is taken off again by the function.
--   kit_art_start()  called as the signed-in manager: counts one design against both limits (15 each a day, the user's number; 85 in all, just under what is
--                    free) and returns their club, its colours and its kits. my_club decides whose kits they are, never the page.
-- Three blocked questions in a day pause this too, the same as the chat (0146). Additive. Safe to re-run.

create table if not exists public.kit_art_uses (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  made_at timestamptz not null default now()
);
create index if not exists kit_art_uses_time on public.kit_art_uses (made_at desc);
alter table public.kit_art_uses enable row level security;
revoke all on public.kit_art_uses from anon, authenticated;
grant select, delete on public.kit_art_uses to service_role;

create or replace function public.kit_art_start() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  per_person constant int := 15;  everyone constant int := 85;
  me public.profiles; mine int; total int; use bigint;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role not in ('manager', 'office') or me.club is null then return jsonb_build_object('error', 'You need a club to design a kit.'); end if;
  perform pg_advisory_xact_lock(hashtext('kit_art_start'));   -- one at a time, so two quick taps can't both take the last one
  delete from public.kit_art_uses where made_at < now() - interval '2 days';
  if (select count(*) from public.ask_log l where l.user_id = me.id and l.blocked and l.asked_at > now() - interval '1 day') >= 3 then
    return jsonb_build_object('error', 'The league bot is paused for you until tomorrow, after three blocked questions.', 'left', 0); end if;
  select count(*) into mine from public.kit_art_uses where user_id = me.id and made_at > now() - interval '1 day';
  if mine >= per_person then return jsonb_build_object('error', format('That is your %s kit designs for today. Make more tomorrow.', per_person), 'left', 0); end if;
  select count(*) into total from public.kit_art_uses where made_at >= date_trunc('day', now(), 'UTC');
  if total >= everyone then return jsonb_build_object('error', 'The league has used all of today''s kit designs. Make more tomorrow.', 'left', 0); end if;
  insert into public.kit_art_uses (user_id) values (me.id) returning id into use;
  return jsonb_build_object('user', me.id, 'club', me.club, 'use', use, 'left', per_person - mine - 1,
    'team', (select jsonb_build_object('name', c.name, 'colour', c.colour, 'colour2', c.colour2) from public.clubs c where c.code = me.club),
    'kits', (select jsonb_agg(jsonb_build_object('slot', k.slot, 'colours', k.design->'colours', 'pattern', k.design->>'pattern') order by k.slot) from public.club_kits k where k.club = me.club));
end $$;
revoke all on function public.kit_art_start() from public, anon;
grant execute on function public.kit_art_start() to authenticated;
