-- Match engine survey (9 Dec 2026, the user): a link-only page (survey.html) where each manager answers a few quick questions about
-- the match engine and votes on which way to take it. One answer per account; a manager can come back and change it.
-- The club is filled in from the account (never sent by the page), so nobody can answer for another club.
-- Managers read only their own answer; the league office reads them all (the page shows the office a summary).
--
--   engine_survey   user_id (pk), club, happy 1-5, fair, goals, tactics, issues (up to 3), fixture + minute + example (optional),
--                   direction A/B/C, other, created_at, updated_at

create table if not exists public.engine_survey (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  club       text references public.clubs (code) on update cascade on delete set null,
  happy      smallint not null check (happy between 1 and 5),
  fair       text not null check (fair in ('random', 'right', 'predictable')),
  goals      text not null check (goals in ('few', 'right', 'many')),
  tactics    text not null check (tactics in ('no', 'bit', 'lot')),
  issues     text[] not null default '{}' check (cardinality(issues) <= 3 and issues <@ array[
               'crosses', 'offside', 'keepers', 'shots', 'passing', 'shape', 'dead', 'runaway', 'strong', 'broadcast']::text[]),
  fixture    text references public.fixtures (id) on update cascade on delete set null,
  minute     smallint check (minute between 1 and 130),
  example    text check (char_length(example) <= 1000),
  direction  text not null check (direction in ('A', 'B', 'C')),
  other      text check (char_length(other) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The account and club always come from the session, whatever the page sends.
create or replace function public.engine_survey_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.club := (select club from public.profiles where id = auth.uid());
  new.example := nullif(btrim(new.example), '');
  new.other := nullif(btrim(new.other), '');
  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.engine_survey_stamp() from public, anon, authenticated;

drop trigger if exists engine_survey_stamp on public.engine_survey;
create trigger engine_survey_stamp before insert or update on public.engine_survey for each row execute function public.engine_survey_stamp();

alter table public.engine_survey enable row level security;
drop policy if exists engine_survey_read on public.engine_survey;
create policy engine_survey_read on public.engine_survey for select to authenticated using (user_id = auth.uid() or public.is_office());
drop policy if exists engine_survey_insert on public.engine_survey;
create policy engine_survey_insert on public.engine_survey for insert to authenticated with check (auth.uid() is not null);
drop policy if exists engine_survey_update on public.engine_survey;
create policy engine_survey_update on public.engine_survey for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.engine_survey from anon, authenticated;
grant select, insert, update on public.engine_survey to authenticated;
