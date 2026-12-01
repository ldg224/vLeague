-- +1 kit unlock (S-53, Advent door 18, opens 18 Dec 2026): a club that opened door 18 holds a kit_slot item (club_items, 0103) and can make,
-- save and wear a fourth special kit, slot special4, for good. Every other club keeps the three special kits of 0062.
--   The slot checks on club_kits, team_sheets, week_sheets and fixtures are widened to take special4 (as 0062: every existing row stays valid).
--   club_has_kit_slot(club)  whether a club holds the +1 kit unlock.
--   club_kits_unlock         a special4 kit can only be saved for a club holding it (the office too: the slot belongs to the club). club_kits is written
--                            straight to the table under RLS (js/kits.js), so a trigger is the write path.
--   sheet_kit_unlock         a team sheet that wears special4 needs it as well: the saved sheet (team_sheets, written straight to the table) and the
--                            submitted one (submitted_sheets, written by submit_team_sheet, 0104, which stays as it is). The locked copy in week_sheets
--                            comes from submitted_sheets, so it needs no check of its own. The Editor's own kit choice (fixtures) lists only kits a club has made.
-- Additive and safe to re-run. Needs 0062, 0103, 0104.

alter table public.club_kits drop constraint if exists club_kits_slot_check;
alter table public.club_kits add constraint club_kits_slot_check check (slot in ('home', 'away', 'gk', 'special', 'special2', 'special3', 'special4'));

alter table public.team_sheets drop constraint if exists team_sheets_kit_check;
alter table public.team_sheets add constraint team_sheets_kit_check check (kit is null or kit in ('home', 'away', 'special', 'special2', 'special3', 'special4'));
alter table public.week_sheets drop constraint if exists week_sheets_kit_check;
alter table public.week_sheets add constraint week_sheets_kit_check check (kit is null or kit in ('home', 'away', 'special', 'special2', 'special3', 'special4'));

alter table public.fixtures drop constraint if exists fixtures_home_kit_check;
alter table public.fixtures add constraint fixtures_home_kit_check check (home_kit is null or home_kit in ('home', 'away', 'special', 'special2', 'special3', 'special4'));
alter table public.fixtures drop constraint if exists fixtures_away_kit_check;
alter table public.fixtures add constraint fixtures_away_kit_check check (away_kit is null or away_kit in ('home', 'away', 'special', 'special2', 'special3', 'special4'));

-- club_items is private to its own club and the office, so the triggers ask through this (security definer). Not callable by anyone directly.
create or replace function public.club_has_kit_slot(p_club text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.club_items i where i.club = p_club and i.item = 'kit_slot')
$$;
revoke all on function public.club_has_kit_slot(text) from public, anon, authenticated;

create or replace function public.club_kits_unlock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.slot = 'special4' and not public.club_has_kit_slot(new.club) then
    raise exception 'A fourth special kit needs the +1 kit unlock from the Advent calendar.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists club_kits_unlock on public.club_kits;
create trigger club_kits_unlock before insert or update on public.club_kits for each row execute function public.club_kits_unlock();

-- One function for both sheet tables: team_sheets keeps the kit in its own column, submitted_sheets inside the sheet.
create or replace function public.sheet_kit_unlock() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := case when tg_table_name = 'submitted_sheets' then to_jsonb(new)->'sheet'->>'kit' else to_jsonb(new)->>'kit' end;   -- through jsonb, as each table has only one of the two
begin
  if k = 'special4' and not public.club_has_kit_slot(new.club) then
    raise exception 'Your fourth special kit needs the +1 kit unlock from the Advent calendar.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists team_sheets_kit_unlock on public.team_sheets;
create trigger team_sheets_kit_unlock before insert or update on public.team_sheets for each row execute function public.sheet_kit_unlock();
drop trigger if exists submitted_sheets_kit_unlock on public.submitted_sheets;
create trigger submitted_sheets_kit_unlock before insert or update on public.submitted_sheets for each row execute function public.sheet_kit_unlock();
