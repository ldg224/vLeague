-- Live match trial (21 Dec 2026, the user): how each trial match went, and what the managers thought of it (live.html, js/live-record.js).
-- Nothing here touches the league: no fixture, result, table, stat or squad reads from these tables.
--
--   live_trials     one row per match, written by the account whose browser plays it: kind ('bot' = v Claude FC, 'room' = a private room,
--                   'office' = opened by the office), the clubs, the length, the score, and `summary` (stats, every change a manager made, who
--                   joined or dropped out, how well the browser kept up). `away` is not a club for Claude FC, so there is no foreign key.
--   live_feedback   one answer per manager per match: rating 1 to 5, whether league matches should be played live, a comment.
--
-- A manager reads only what they wrote; the league office reads it all. Safe to re-run.

create table if not exists public.live_trials (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  club        text references public.clubs (code) on update cascade on delete set null,
  kind        text not null check (kind in ('bot', 'room', 'office')),
  home        text not null check (char_length(home) <= 12),
  away        text not null check (char_length(away) <= 12),
  minutes     smallint not null check (minutes between 1 and 90),
  status      text not null default 'playing' check (status in ('playing', 'full_time', 'failed')),
  home_score  smallint not null default 0 check (home_score between 0 and 99),
  away_score  smallint not null default 0 check (away_score between 0 and 99),
  summary     jsonb not null default '{}' check (octet_length(summary::text) <= 100000),
  started_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists live_trials_started on public.live_trials (started_at desc);

create table if not exists public.live_feedback (
  trial       uuid not null references public.live_trials (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  club        text not null references public.clubs (code) on update cascade on delete cascade,
  rating      smallint not null check (rating between 1 and 5),
  league      text not null check (league in ('yes', 'no', 'unsure')),
  comment     text check (char_length(comment) <= 1000),
  created_at  timestamptz not null default now(),
  primary key (trial, user_id)
);

-- The account, the club and the times always come from the server, whatever the page sends.
create or replace function public.live_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.club := (select club from public.profiles where id = auth.uid());
  if tg_table_name = 'live_trials' then
    new.updated_at := now();
    if tg_op = 'UPDATE' then new.started_at := old.started_at; new.id := old.id; else new.started_at := now(); end if;
  else
    new.comment := nullif(btrim(new.comment), '');
    if tg_op = 'UPDATE' then new.created_at := old.created_at; new.trial := old.trial; else new.created_at := now(); end if;
  end if;
  return new;
end $$;
revoke all on function public.live_stamp() from public, anon, authenticated;

drop trigger if exists live_trials_stamp on public.live_trials;
create trigger live_trials_stamp before insert or update on public.live_trials for each row when (auth.uid() is not null) execute function public.live_stamp();
drop trigger if exists live_feedback_stamp on public.live_feedback;
create trigger live_feedback_stamp before insert or update on public.live_feedback for each row when (auth.uid() is not null) execute function public.live_stamp();

alter table public.live_trials enable row level security;
alter table public.live_feedback enable row level security;
revoke all on public.live_trials, public.live_feedback from anon, authenticated;
grant select, insert, update on public.live_trials, public.live_feedback to authenticated;

drop policy if exists live_trials_read on public.live_trials;
create policy live_trials_read on public.live_trials for select to authenticated using (user_id = auth.uid() or public.is_office());
drop policy if exists live_trials_insert on public.live_trials;
create policy live_trials_insert on public.live_trials for insert to authenticated with check (user_id = auth.uid() and (club is not null or public.is_office()));
drop policy if exists live_trials_update on public.live_trials;
create policy live_trials_update on public.live_trials for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists live_feedback_read on public.live_feedback;
create policy live_feedback_read on public.live_feedback for select to authenticated using (user_id = auth.uid() or public.is_office());
drop policy if exists live_feedback_insert on public.live_feedback;
create policy live_feedback_insert on public.live_feedback for insert to authenticated with check (user_id = auth.uid());
drop policy if exists live_feedback_update on public.live_feedback;
create policy live_feedback_update on public.live_feedback for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
