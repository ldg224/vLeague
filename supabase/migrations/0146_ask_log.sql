-- S-60 (24 Dec 2026, the user: "track what the questions and answers are somewhere"): every question to the league bot and its answer, for the office only
-- (Editor > League bot), so weak answers can be found and fixed. The chat tells managers the office can see it (js/ask.js).
--   ask_log      written by the ask function's service role; read by the office; nobody can change it from the website. Goes with the account if it is deleted.
--   ask_start()  as 0144, and also returns whose question it is, for the log. Three blocked questions in a day pause that person until the day has
--                passed (the user: "what if they send something stupid and it gets my account banned?").
-- Additive. Safe to re-run.

create table if not exists public.ask_log (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  club     text,          -- the asker's club then; null for the office
  question text not null,
  answer   text,          -- null when no answer came
  error    text,          -- why not
  model    text,
  blocked  boolean not null default false,   -- stopped by our own word check or by Google's safety filter
  ms       int,           -- how long the asker waited
  asked_at timestamptz not null default now()
);
create index if not exists ask_log_time on public.ask_log (asked_at desc);
alter table public.ask_log enable row level security;
revoke all on public.ask_log from anon, authenticated;
grant select on public.ask_log to authenticated;
grant select, insert on public.ask_log to service_role;
drop policy if exists "office reads the league bot log" on public.ask_log;
create policy "office reads the league bot log" on public.ask_log for select to authenticated using (public.is_office());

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
  if (select count(*) from public.ask_log l where l.user_id = me.id and l.blocked and l.asked_at > now() - interval '1 day') >= 3 then
    return jsonb_build_object('error', 'The league bot is paused for you until tomorrow, after three blocked questions.', 'left', 0); end if;
  if mine >= per_person then return jsonb_build_object('error', format('That’s your %s questions for today. Ask again tomorrow.', per_person), 'left', 0); end if;
  if total >= everyone then return jsonb_build_object('error', 'The league has used all of today’s questions. Ask again tomorrow.', 'left', 0); end if;
  insert into public.ask_uses (user_id) values (me.id);
  select jsonb_build_object('formation', s.formation, 'lineup', s.lineup, 'bench', s.bench, 'captain', s.captain, 'tactics', s.tactics)
    into sheet from public.team_sheets s where s.club = me.club;
  return jsonb_build_object('user', me.id, 'club', me.club, 'sheet', sheet, 'left', per_person - mine - 1);
end $$;
revoke all on function public.ask_start() from public, anon;
grant execute on function public.ask_start() to authenticated;
