-- Open sign-ups (17 Dec 2026, the user: "anyone can sign up and make an account ... anyone can watch the games, but they need to be signed in").
-- 1. A third kind of account, 'fan': what anyone who signs up on the sign-in page gets. A fan reads the league like everyone signed in, and
--    has no club, so every club rule (my_club()) already refuses them. New accounts are fans by default.
-- 2. Linking an account to a club makes it a manager (the Editor's link and the invite-manager function only set the club), so invites keep
--    working unchanged. Clearing the club leaves the role as it is.
-- 3. Season registrations: a signed-in account asks to join the league with a club. The office accepts or declines in the Editor. Accepting
--    doesn't make a club yet: that happens when the new season is set up. Registrations open and close with one switch.
-- Additive and safe to re-run.

-- ---------------------------------------------------------------- 1, 2: fans
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('fan', 'manager', 'office'));
alter table public.profiles alter column role set default 'fan';

create or replace function public.profiles_club_makes_manager() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.role = 'fan' and new.club is not null then new.role := 'manager'; end if;
  return new;
end $$;
drop trigger if exists profiles_club_makes_manager on public.profiles;
create trigger profiles_club_makes_manager before insert or update of club, role on public.profiles
  for each row execute function public.profiles_club_makes_manager();

-- ---------------------------------------------------------------- 3: registrations
create table if not exists public.registration_settings (
  id      int primary key default 1 check (id = 1),
  open    boolean not null default false,
  season  text not null default 'Season 2' check (char_length(season) between 2 and 40),
  note    text check (note is null or char_length(note) <= 300),   -- shown above the form, e.g. when the season starts
  updated_at timestamptz not null default now()
);
insert into public.registration_settings (id) values (1) on conflict (id) do nothing;
alter table public.registration_settings enable row level security;
revoke all on public.registration_settings from anon, authenticated;
grant select on public.registration_settings to anon, authenticated;   -- the sign-in page says when registrations are open
grant update on public.registration_settings to authenticated;
drop policy if exists registration_settings_read on public.registration_settings;
create policy registration_settings_read on public.registration_settings for select to anon, authenticated using (true);
drop policy if exists registration_settings_office on public.registration_settings;
create policy registration_settings_office on public.registration_settings for update to authenticated
  using (public.is_office()) with check (public.is_office());

create table if not exists public.registrations (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  season        text not null,
  manager_name  text not null check (char_length(manager_name) between 2 and 40),
  club_name     text not null check (char_length(club_name) between 2 and 40),
  colour        text check (colour  is null or colour  ~* '^#[0-9a-f]{6}$'),
  colour2       text check (colour2 is null or colour2 ~* '^#[0-9a-f]{6}$'),
  about         text check (about is null or char_length(about) <= 500),
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  office_note   text check (office_note is null or char_length(office_note) <= 300),   -- shown to the person with the answer
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  decided_at    timestamptz,
  unique (user_id, season)
);
alter table public.registrations enable row level security;
revoke all on public.registrations from anon, authenticated;
grant select on public.registrations to authenticated;   -- writes only through the functions below
drop policy if exists registrations_read on public.registrations;
create policy registrations_read on public.registrations for select to authenticated
  using (user_id = auth.uid() or public.is_office());

-- Send or change your registration for the open season. A pending, declined or withdrawn one can be sent again; an accepted one is final.
create or replace function public.submit_registration(p jsonb) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare s public.registration_settings; r public.registrations;
  nm text := btrim(coalesce(p ->> 'manager_name', '')); cl text := btrim(coalesce(p ->> 'club_name', ''));
  c1 text := nullif(btrim(coalesce(p ->> 'colour', '')), ''); c2 text := nullif(btrim(coalesce(p ->> 'colour2', '')), '');
  ab text := nullif(btrim(coalesce(p ->> 'about', '')), '');
begin
  if auth.uid() is null then raise exception 'Sign in to register.'; end if;
  select * into s from public.registration_settings where id = 1;
  if not coalesce(s.open, false) then raise exception 'Registrations are closed.'; end if;
  if char_length(nm) < 2 then raise exception 'Enter your name.'; end if;
  if char_length(cl) < 2 then raise exception 'Enter a club name.'; end if;
  select * into r from public.registrations where user_id = auth.uid() and season = s.season;
  if r.status = 'accepted' then raise exception 'Your registration has already been accepted.'; end if;
  insert into public.registrations (user_id, season, manager_name, club_name, colour, colour2, about)
  values (auth.uid(), s.season, left(nm, 40), left(cl, 40), c1, c2, left(ab, 500))
  on conflict (user_id, season) do update set manager_name = excluded.manager_name, club_name = excluded.club_name,
    colour = excluded.colour, colour2 = excluded.colour2, about = excluded.about, status = 'pending', office_note = null,
    decided_at = null, updated_at = now()
  returning * into r;
  return r;
end $$;

create or replace function public.withdraw_registration() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.registrations set status = 'withdrawn', updated_at = now()
  where user_id = auth.uid() and status = 'pending'
    and season = (select season from public.registration_settings where id = 1);
end $$;

-- The office's answer: accepted or declined, with an optional note for the person.
create or replace function public.office_decide_registration(rid bigint, verdict text, note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_office() then raise exception 'Only the league office can do that.'; end if;
  if verdict not in ('accepted', 'declined', 'pending') then raise exception 'Unknown answer.'; end if;
  update public.registrations set status = verdict, office_note = left(nullif(btrim(note), ''), 300),
    decided_at = case when verdict = 'pending' then null else now() end, updated_at = now()
  where id = rid;
end $$;

-- The office's list of accounts that signed up themselves (fans): email and when they joined. Office only.
create or replace function public.office_fans() returns table (id uuid, email text, display_name text, created_at timestamptz, confirmed boolean, last_sign_in timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_office() then raise exception 'Only the league office can do that.'; end if;
  return query select p.id, u.email::text, p.display_name, u.created_at, u.email_confirmed_at is not null, u.last_sign_in_at
    from public.profiles p join auth.users u on u.id = p.id where p.role = 'fan' order by u.created_at desc;
end $$;

revoke all on function public.submit_registration(jsonb), public.withdraw_registration(),
  public.office_decide_registration(bigint, text, text), public.office_fans() from public, anon;
grant execute on function public.submit_registration(jsonb), public.withdraw_registration(),
  public.office_decide_registration(bigint, text, text), public.office_fans() to authenticated;

-- ---------------------------------------------------------------- what fans must not see or do (audit of every rule, 17 Dec 2026)
-- News for "every manager" (public = false, no audience) was open to any signed-in account: now only to accounts with a club, and the office.
drop policy if exists news_read on public.news;
create policy news_read on public.news for select to anon, authenticated using (
  public
  or public.is_office()
  or (public.my_club() is not null and (audience is null or public.my_club() = any (audience)))
);

-- A name typed on the sign-up form is cleaned and kept to 40 characters, as when it is changed in Settings.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(public.clean(coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name')), 40), ''))
  on conflict (id) do nothing;
  return new;
end $$;

-- The draft queue: an account without a club has no queue to save.
create or replace function public.save_draft_queue(p_draft bigint, p_club text, p_players text[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_office() and (public.my_club() is null or p_club is distinct from public.my_club()) then raise exception 'That isn''t your club.'; end if;
  if not exists (select 1 from public.drafts where id = p_draft) then raise exception 'That draft doesn''t exist.'; end if;
  delete from public.draft_queue where draft = p_draft and club = p_club;
  insert into public.draft_queue (draft, club, rank, player)
    select p_draft, p_club, (row_number() over (order by min(t.ord)))::int, t.player
    from unnest(coalesce(p_players, '{}')) with ordinality as t(player, ord)
    where exists (select 1 from public.players pl where pl.id = t.player)
    group by t.player;
  get diagnostics n = row_count;
  return n;
end $$;
