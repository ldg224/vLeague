-- The league office submits a team sheet for a club whose manager is away and has asked for a stand-in.
-- The same checks as submit_team_sheet (0104), plus: office only, and every player in the XI must be at that club. submitted_by records the
-- office account, so a stand-in's sheet can be told from the manager's own. submit_team_sheet itself is unchanged: a rule changed there
-- must be changed here too. Additive and safe to re-run. Needs 0104.

CREATE OR REPLACE FUNCTION public.office_submit_team_sheet(p_club text, p_week integer, p_sheet jsonb)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me text := p_club; d public.deadlines; at timestamptz := now(); lim int; its jsonb; k text; v jsonb; pre boolean;
begin
  if not public.is_office() then raise exception 'Only the league office can do that.'; end if;
  if not exists (select 1 from public.clubs where code = me) then raise exception 'There is no club with that code.'; end if;
  if exists (select 1 from jsonb_each_text(case when jsonb_typeof(p_sheet->'lineup') = 'object' then p_sheet->'lineup' else '{}' end) x
             where not exists (select 1 from public.players p where p.id::text = x.value and p.club = me)) then
    raise exception 'That line-up has a player who isn''t at the club.';
  end if;
  if p_sheet is null or jsonb_typeof(p_sheet) <> 'object' or jsonb_typeof(coalesce(p_sheet->'lineup', '{}')) <> 'object' then
    raise exception 'That team sheet isn''t complete.';
  end if;
  select * into d from public.deadlines where week = p_week;
  if d.week is null then raise exception 'That round has no deadline yet, so it can''t take a team sheet.'; end if;
  if d.locked_at is not null or d.locks_at <= now() then raise exception 'That round has locked: its team sheets can''t change.'; end if;
  if not exists (select 1 from public.fixtures where week = p_week and me in (home, away) and not coalesce(postponed, false)) then
    raise exception 'Your club doesn''t play in that round.';
  end if;
  pre := exists (select 1 from public.rounds r where r.week = p_week and r.kind = 'preseason');
  if p_sheet->'boost' = 'true'::jsonb then
    if not public.sheet_boosted(p_sheet) then raise exception 'Boosted Captain needs a captain in your XI.'; end if;
    if pre then raise exception 'Boosted Captain can''t be used in preseason.'; end if;
    lim := public.boost_allowance(me);
    if (select count(*) from public.boost_weeks(me) b where b.week <> p_week) >= lim then
      raise exception 'You''ve used all % Boosted Captain uses this season.', lim;
    end if;
  end if;
  if p_sheet ? 'items' and jsonb_typeof(p_sheet->'items') not in ('object', 'null') then raise exception 'That item pick isn''t right.'; end if;
  its := public.sheet_items(p_sheet);
  if its is not null then
    if (select count(*) from jsonb_object_keys(its)) > 1 then raise exception 'Only one item can be used in a match.'; end if;
    select e.key, e.value into k, v from jsonb_each(its) e;
    if not (k = any (public.match_item_codes())) then raise exception 'That item can''t be used in a match.'; end if;
    if pre and k <> 'golden_captain' then raise exception 'Items can''t be used in preseason (only the Golden Captain can).'; end if;
    if k = 'golden_captain' and p_sheet->'boost' = 'true'::jsonb then
      raise exception 'The Golden Captain replaces the Boosted Captain: use one or the other.';
    end if;
    if k = 'golden_captain' and not exists (select 1 from jsonb_each_text(coalesce(p_sheet->'lineup', '{}')) x where x.value = p_sheet->>'captain') then
      raise exception 'The Golden Captain needs a captain in your XI.';
    end if;
    if k in ('sports_drink', 'golden_boots') then
      if jsonb_typeof(v) not in ('string', 'number') or not exists (select 1 from jsonb_each_text(coalesce(p_sheet->'lineup', '{}')) x where x.value = v #>> '{}') then
        raise exception 'Pick a player in your XI for that item.';
      end if;
      if k = 'golden_boots' and not exists (select 1 from public.players p where p.id::text = v #>> '{}' and p.club = me and p.position in ('FWD', 'MID')) then
        raise exception 'Golden boots are for a forward or midfielder.';
      end if;
    elsif v <> 'true'::jsonb then
      raise exception 'That item pick isn''t right.';
    end if;
    if (select count(*) from public.club_items i where i.club = me and i.item = k)
       <= (select count(*) from public.item_uses(me) u where u.item = k and u.week <> p_week) then
      raise exception 'Your club has none of that item left.';
    end if;
  end if;
  insert into public.submitted_sheets (club, week, sheet, submitted_at, submitted_by) values (me, p_week, p_sheet, at, auth.uid())
  on conflict (club, week) do update set sheet = excluded.sheet, submitted_at = excluded.submitted_at, submitted_by = excluded.submitted_by;
  return at;
end $function$;
revoke all on function public.office_submit_team_sheet(text, int, jsonb) from public, anon;
grant execute on function public.office_submit_team_sheet(text, int, jsonb) to authenticated;
