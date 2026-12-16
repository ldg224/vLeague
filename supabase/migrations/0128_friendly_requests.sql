-- Season break friendlies: a manager asks for a friendly on a day from 22 to 30 December 2026 (the banner on the league page's Overview, js/friendlies.js).
-- The `request-friendly` Edge Function checks and saves each request and makes a card on the league's Trello board. Nothing is scheduled by itself:
-- the league office decides. A person can read their own requests (and the office all of them); only the function (service role) writes. Safe to re-run.

create table if not exists public.friendly_requests (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  club        text not null references public.clubs (code) on update cascade,
  opponent    text references public.clubs (code) on update cascade,   -- null: happy to play anyone
  play_date   date not null,
  note        text check (char_length(note) <= 300),
  card_url    text,
  status      text not null default 'new' check (status in ('new', 'sent', 'failed')),
  created_at  timestamptz not null default now(),
  check (opponent is distinct from club),
  unique (club, play_date)
);
create index if not exists friendly_requests_user on public.friendly_requests (user_id, created_at desc);

alter table public.friendly_requests enable row level security;
revoke all on public.friendly_requests from anon, authenticated;
grant select on public.friendly_requests to authenticated;
drop policy if exists "read own friendly requests" on public.friendly_requests;
create policy "read own friendly requests" on public.friendly_requests for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'office'));
