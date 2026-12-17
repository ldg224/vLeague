-- A club's code can change again when it holds Advent items (found 17 Dec 2026 by rls_check: "office approval renames, recodes").
-- review_club_request recodes a club by updating clubs.code, and every table follows through "on update cascade". Three things stopped it:
--   1. The Advent tables (club_items, advent_opens and any other link onto clubs(code) made without "on update cascade") didn't follow,
--      so a club that had opened an Advent door couldn't be recoded at all. Every such link now follows.
--   2. club_kits_unlock and sheet_kit_unlock (0106) checked the +1 kit unlock on every update, so a club's own fourth special kit, moving to the
--      new code, was refused (its kit_slot item may not have moved yet). They now check only when the kit itself changes, as a recode never does.
-- Additive and safe to re-run. Needs 0103, 0106.

do $$
declare r record;
begin
  -- every foreign key onto clubs(code) that doesn't follow a recode is remade with "on update cascade", keeping its name and its "on delete" rule
  for r in select con.conname, con.conrelid::regclass as tbl, pg_get_constraintdef(con.oid) as def
           from pg_constraint con
           where con.contype = 'f' and con.confrelid = 'public.clubs'::regclass and con.confupdtype <> 'c' loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I %s', r.tbl, r.conname,
                   regexp_replace(regexp_replace(r.def, ' ON UPDATE (NO ACTION|RESTRICT|SET NULL|SET DEFAULT)', ''), '(REFERENCES [^)]+\))', '\1 ON UPDATE CASCADE'));
    raise notice 'recode now follows into %', r.tbl;
  end loop;
end $$;

create or replace function public.club_kits_unlock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.slot = 'special4' and (tg_op = 'INSERT' or old.slot is distinct from new.slot) and not public.club_has_kit_slot(new.club) then
    raise exception 'A fourth special kit needs the +1 kit unlock from the Advent calendar.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create or replace function public.sheet_kit_unlock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k  text := case when tg_table_name = 'submitted_sheets' then to_jsonb(new)->'sheet'->>'kit' else to_jsonb(new)->>'kit' end;   -- through jsonb, as each table has only one of the two
  k0 text := case when tg_op = 'INSERT' then null when tg_table_name = 'submitted_sheets' then to_jsonb(old)->'sheet'->>'kit' else to_jsonb(old)->>'kit' end;
begin
  if k = 'special4' and k0 is distinct from k and not public.club_has_kit_slot(new.club) then
    raise exception 'Your fourth special kit needs the +1 kit unlock from the Advent calendar.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- 3. The engine survey's stamp (0119) set the row's account and club from whoever is signed in on every update, so a recode (run by the office)
--    would have handed a manager's answers to the office account. A change that comes through a cascade (trigger depth above 1) now keeps
--    the row's own account and takes the new club code as it comes.
create or replace function public.engine_survey_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then return new; end if;   -- a recode cascading in: not the person answering
  new.user_id := auth.uid();
  new.club := (select club from public.profiles where id = auth.uid());
  new.example := nullif(btrim(new.example), '');
  new.other := nullif(btrim(new.other), '');
  new.issue_other := case when 'other' = any (new.issues) then nullif(btrim(new.issue_other), '') end;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.engine_survey_stamp() from public, anon, authenticated;
