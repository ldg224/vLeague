-- S-60 (24 Dec 2026): the league bot (js/ask.js, supabase/functions/ask).
--   ask_uses     who asked and when, for the daily limits. Never what was asked: questions and answers are not kept in the database.
--   ask_start()  called as the signed-in manager: counts the question against both limits and returns their club, their own saved team sheet and
--                what they have left today. Only their own sheet: my_club() decides whose it is, never the page.
--   ask_facts()  every league fact the bot may use, in one read (one log line). For the function's service role only.
-- Additive. Safe to re-run.

create table if not exists public.ask_uses (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now()
);
create index if not exists ask_uses_time on public.ask_uses (asked_at desc);
alter table public.ask_uses enable row level security;
revoke all on public.ask_uses from anon, authenticated;

create or replace function public.ask_start() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  per_person constant int := 30;  everyone constant int := 450;
  me public.profiles; mine int; total int; sheet jsonb;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role not in ('manager', 'office') then return jsonb_build_object('error', 'Only managers can ask the league bot.'); end if;
  perform pg_advisory_xact_lock(hashtext('ask_start'));   -- one at a time, so two quick questions can't both take the last one
  delete from public.ask_uses where asked_at < now() - interval '2 days';
  select count(*) filter (where user_id = me.id), count(*) into mine, total from public.ask_uses where asked_at > now() - interval '1 day';
  if mine >= per_person then return jsonb_build_object('error', format('That’s your %s questions for today. Ask again tomorrow.', per_person), 'left', 0); end if;
  if total >= everyone then return jsonb_build_object('error', 'The league has used all of today’s questions. Ask again tomorrow.', 'left', 0); end if;
  insert into public.ask_uses (user_id) values (me.id);
  select jsonb_build_object('formation', s.formation, 'lineup', s.lineup, 'bench', s.bench, 'captain', s.captain, 'tactics', s.tactics)
    into sheet from public.team_sheets s where s.club = me.club;
  return jsonb_build_object('club', me.club, 'sheet', sheet, 'left', per_person - mine - 1);
end $$;
revoke all on function public.ask_start() from public, anon;
grant execute on function public.ask_start() to authenticated;

create or replace function public.ask_facts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clubs', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'short', short_name, 'manager', manager_name) order by code) from public.clubs where status = 'active'),
    'players', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'pos', position, 'off', offense, 'def', defense, 'value', value, 'club', club) order by id) from public.players),
    'rounds', (select jsonb_agg(jsonb_build_object('week', week, 'kind', kind, 'table', counts_for_ladder)) from public.rounds),
    'points', (select coalesce(jsonb_agg(jsonb_build_object('club', club, 'points', points, 'reason', reason)), '[]') from public.points_adjustments where undone_at is null),
    'fixtures', (select jsonb_agg(jsonb_build_object('id', f.id, 'week', f.week, 'home', f.home, 'away', f.away, 'at', f.starts_at, 'cup', f.cup, 'stage', f.stage,
        -- an hour after kick-off, so a match people are still watching is never given away
        'result', case when f.starts_at < now() - interval '1 hour' then (select jsonb_build_object('home', r.summary->'home', 'away', r.summary->'away', 'cards', r.summary->'cards', 'players',
            (select jsonb_object_agg(p.key, (select jsonb_object_agg(s.key, s.value) from jsonb_each(p.value) s where s.key in ('min', 'r', 'g', 'a', 'sh', 'xg', 'kp', 'tk', 'int', 'sv', 'yc', 'rc') and s.value <> '0'))
             from jsonb_each(r.summary->'players') p))
                                                                         from public.results r where r.fixture = f.id) end) order by f.starts_at)
      from public.fixtures f where f.week <> 99 and f.starts_at is not null and not coalesce(f.postponed, false)))
$$;
revoke all on function public.ask_facts() from public, anon, authenticated;
grant execute on function public.ask_facts() to service_role;
