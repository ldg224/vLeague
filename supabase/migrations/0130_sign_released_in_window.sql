-- While the transfer window is open, another club can sign a released player straight away. Outside it (signings any time, 0125) he still waits until the
-- next round has been played. A club still can't sign back a player it released this season (office_sign_block). Replaces the function from 0129.
CREATE OR REPLACE FUNCTION public.office_registration_wait(p_player text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select signings_anytime and not (window_open and coalesce(opens_at, '-infinity') <= now() and coalesce(closes_at, 'infinity') > now())
                   from public.office_settings where id = 1), false) and exists (
    select 1
    from (select max(m.made_at) as at from public.office_moves m
          where m.kind = 'release' and m.undone_at is null and p_player = any (m.players_out) and m.made_at >= public.office_season_start()) r
    where r.at is not null and not exists (
      select 1 from public.deadlines d
      where d.week <> 99 and not exists (select 1 from public.rounds rf where rf.week = d.week and rf.kind = 'friendly') and coalesce(d.locked_at, d.locks_at) > r.at and coalesce(d.locked_at, d.locks_at) <= now()
        and exists (select 1 from public.fixtures f where f.week = d.week and f.starts_at is not null and not f.postponed)
        and not exists (select 1 from public.fixtures f where f.week = d.week and f.starts_at is not null and not f.postponed
                        and (not public.stakes_match_over(f.starts_at, f.postponed) or not exists (select 1 from public.results x where x.fixture = f.id)))))
$function$;
