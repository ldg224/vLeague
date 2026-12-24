-- S-60 (25 Dec 2026, the user): the office can give a club more league bot questions for a while (a day, say). One row per gift in ask_extra; only the service role reads or writes it.
-- ask_start() as 0149, with the caller's daily limit raised while a gift runs. Additive. Safe to re-run.

create table if not exists public.ask_extra (
  id bigint generated always as identity primary key,
  club text not null references public.clubs (code) on update cascade on delete cascade,
  per_person int not null check (per_person between 1 and 450),
  ends_at timestamptz not null,
  created_at timestamptz not null default now());
alter table public.ask_extra enable row level security;
revoke all on public.ask_extra from public, anon, authenticated;

create or replace function public.ask_start() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  per_person int := 30;  everyone constant int := 450;
  me public.profiles; mine int; total int; sheet jsonb; log jsonb; items jsonb; own jsonb; extra int; fresh timestamptz;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role not in ('manager', 'office') then return jsonb_build_object('error', 'Only managers can ask the league bot.'); end if;
  perform pg_advisory_xact_lock(hashtext('ask_start'));   -- one at a time, so two quick questions can't both take the last one
  delete from public.ask_uses where asked_at < now() - interval '2 days';
  -- An extra allowance the office gave this club (ask_extra): it replaces the 30 until it ends, and what was asked under it doesn't count afterwards.
  select max(x.per_person) filter (where x.ends_at > now()), max(x.ends_at) filter (where x.ends_at <= now()) into extra, fresh from public.ask_extra x where x.club = me.club;
  per_person := greatest(per_person, coalesce(extra, 0));
  select count(*) filter (where user_id = me.id and asked_at > coalesce(fresh, '-infinity')), count(*) into mine, total from public.ask_uses where asked_at > now() - interval '1 day';
  if (select count(*) from public.ask_log l where l.user_id = me.id and l.blocked and l.asked_at > now() - interval '1 day') >= 3 then
    return jsonb_build_object('error', 'The league bot is paused for you until tomorrow, after three blocked questions.', 'left', 0); end if;
  if mine >= per_person then return jsonb_build_object('error', format('That’s your %s questions for today. Ask again tomorrow.', per_person), 'left', 0); end if;
  if total >= everyone then return jsonb_build_object('error', 'The league has used all of today’s questions. Ask again tomorrow.', 'left', 0); end if;
  insert into public.ask_uses (user_id) values (me.id);
  select jsonb_build_object('formation', s.formation, 'lineup', s.lineup, 'bench', s.bench, 'captain', s.captain, 'tactics', s.tactics)
    into sheet from public.team_sheets s where s.club = me.club;
  if me.club is not null then
    select jsonb_agg(jsonb_build_object('week', w.week, 'formation', w.formation, 'tactics', w.tactics, 'random', w.random, 'boost', w.boost, 'items', w.items) order by w.week)
      into log from public.week_sheets w where w.club = me.club and w.locked_at is not null;
    -- what is left of each match item, by the same count as the team sheet's (item_uses, 0104)
    select jsonb_object_agg(i.item, greatest(0, i.n - (select count(*) from public.item_uses(me.club) u where u.item = i.item)))
      into items from (select item, count(*) as n from public.club_items where club = me.club and item = any (public.match_item_codes()) group by item) i;
  end if;
  -- The asker's own corner of the site, by the same rules as its pages (each table's read policy): their Stakes, offers, waiting moves and private posts (titles only).
  own := jsonb_build_object(
    'coins', (select w.coins from public.stakes_wallets w where w.user_id = me.id),
    'picks', (select jsonb_agg(jsonb_build_object('status', k.status, 'side', coalesce(k.result, k.side), 'stake', k.stake, 'payout', k.payout, 'player', l.player_id, 'stat', l.stat, 'line', l.line, 'home', f.home, 'away', f.away, 'at', f.starts_at) order by k.id desc)
      from (select * from public.stakes_picks where user_id = me.id order by id desc limit 12) k join public.stakes_lines l on l.id = k.line_id join public.fixtures f on f.id = l.fixture),
    'board', (select jsonb_agg(jsonb_build_object('rank', b.rank, 'name', b.name, 'coins', b.coins, 'won', b.won, 'settled', b.settled) order by b.rank) from public.stakes_board() b),
    'offers', (select jsonb_agg(jsonb_build_object('from', o.from_club, 'to', o.to_club, 'give', o.give, 'get', o.get, 'status', o.status, 'at', o.created_at) order by o.id desc)
      from (select * from public.office_offers where me.club in (from_club, to_club) order by id desc limit 10) o),
    'queue', (select jsonb_agg(jsonb_build_object('kind', q.kind, 'player', q.player, 'club', q.club, 'other', q.other_club)) from public.office_queue q where q.status = 'queued' and me.club in (q.club, q.other_club)),
    'posts', (select jsonb_agg(jsonb_build_object('at', n.created_at, 'title', n.title) order by n.id desc) from (select * from public.news where me.club = any (audience) order by id desc limit 5) n));
  return jsonb_build_object('own', own, 'user', me.id, 'club', me.club, 'sheet', sheet, 'left', per_person - mine - 1, 'log', log, 'items', coalesce(items, '{}'),
    'releases', case when me.club is not null then (select greatest(0, o.releases_per_window + public.office_release_extra(me.club) - (select count(*) from public.office_moves v
      where v.club = me.club and v.kind = 'release' and v.undone_at is null and v.made_at >= public.office_releases_start())) from public.office_settings o where o.id = 1) end,
    'boosts', case when me.club is not null then greatest(0, public.boost_allowance(me.club) - (select count(*) from public.boost_weeks(me.club))) end);
end $$;
revoke all on function public.ask_start() from public, anon;
grant execute on function public.ask_start() to authenticated;
