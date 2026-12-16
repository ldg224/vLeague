-- Match engine survey, more questions (9 Dec 2026, the user): what matters most in a match, how the manager follows matches, the pace,
-- and whether matches play smoothly on their device; plus "Something else" in what bothers you, with its own words.
-- Additive: the new columns allow null so answers sent before this keep working (the page asks every new question).

alter table public.engine_survey
  add column if not exists priority    text check (priority in ('real', 'exciting', 'fair')),
  add column if not exists follow      text check (follow in ('live', 'later', 'result')),
  add column if not exists pace        text check (pace in ('slow', 'right', 'frantic')),
  add column if not exists device      text check (device in ('smooth', 'stutter', 'struggle')),
  add column if not exists issue_other text check (char_length(issue_other) <= 300);

alter table public.engine_survey drop constraint if exists engine_survey_issues_check;
alter table public.engine_survey add constraint engine_survey_issues_check check (cardinality(issues) <= 3 and issues <@ array[
  'crosses', 'offside', 'keepers', 'shots', 'passing', 'shape', 'dead', 'runaway', 'strong', 'broadcast', 'other']::text[]);

create or replace function public.engine_survey_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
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
