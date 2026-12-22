begin;
{PRE}
create temp table out (k text, v text) on commit drop;
create temp table ids (k text, v text) on commit drop;
insert into ids select 'gk', (select id from public.players where club = 'TUR' and position = 'GK' order by id limit 1);
insert into ids select 'fwd', (select id from public.players where club = 'TUR' and position = 'FWD' order by id limit 1);
insert into ids select 'def', (select id from public.players where club = 'TUR' and position = 'DEF' order by id limit 1);
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-4000-8000-00000000a002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'items-test@example.invalid');
update public.profiles set club = 'TUR' where id = '00000000-0000-4000-8000-00000000a002';
delete from public.submitted_sheets where club = 'TUR';   -- a clean slate, so real items and sheets don't count (rolled back)
delete from public.club_items where club = 'TUR';
insert into public.club_items (club, item, source) select 'TUR', u.item, 'spent' || row_number() over () from public.item_uses('TUR') u;   -- one for each item already used in a played round
insert into public.club_items (club, item, source) values ('TUR', 'sports_drink', 't1'), ('TUR', 'golden_boots', 't2'), ('TUR', 'golden_captain', 't3'),
  ('TUR', 'golden_captain', 't4'), ('TUR', 'keeper_gloves', 't5');
update public.rounds set kind = 'preseason' where week = {W3};
create or replace function pg_temp.sh(p_items jsonb, p_boost boolean default false) returns jsonb language sql as $$
  select jsonb_build_object('formation', '4-4-2', 'lineup', jsonb_build_object('GK', (select v from ids where k = 'gk'), 'ST', (select v from ids where k = 'fwd'), 'CB', (select v from ids where k = 'def')),
    'captain', (select v from ids where k = 'fwd'), 'items', p_items) || case when p_boost then '{"boost": true}'::jsonb else '{}'::jsonb end
$$;
grant select, insert on out, ids to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000a002","role":"authenticated"}', true);
create or replace function pg_temp.try(name text, wk int, s jsonb) returns void language plpgsql as $$
begin perform public.submit_team_sheet(wk, s); insert into out values (name, 'ok'); exception when others then insert into out values (name, sqlerrm); end $$;
select pg_temp.try('two', {W1}, pg_temp.sh('{"oranges": true, "keeper_gloves": true}'));
select pg_temp.try('not_in_xi', {W1}, pg_temp.sh('{"sports_drink": "nobody"}'));
select pg_temp.try('boots_def', {W1}, pg_temp.sh(jsonb_build_object('golden_boots', (select v from ids where k = 'def'))));
select pg_temp.try('gc_boost', {W1}, pg_temp.sh('{"golden_captain": true}', true));
select pg_temp.try('none_owned', {W1}, pg_temp.sh('{"oranges": true}'));
select pg_temp.try('not_match', {W1}, pg_temp.sh('{"santa_hats": true}'));
select pg_temp.try('bad_shape', {W1}, pg_temp.sh('[1]'));
select pg_temp.try('drink11', {W1}, pg_temp.sh(jsonb_build_object('sports_drink', (select v from ids where k = 'fwd'))));
select pg_temp.try('drink12', {W2}, pg_temp.sh(jsonb_build_object('sports_drink', (select v from ids where k = 'fwd'))));
select pg_temp.try('drink11again', {W1}, pg_temp.sh(jsonb_build_object('sports_drink', (select v from ids where k = 'fwd'))));
select pg_temp.try('gc12', {W2}, pg_temp.sh('{"golden_captain": true}'));
select pg_temp.try('gloves_pre', {W3}, pg_temp.sh('{"keeper_gloves": true}'));
select pg_temp.try('gc_pre', {W3}, pg_temp.sh('{"golden_captain": true}'));
select pg_temp.try('gc14', {W4}, pg_temp.sh('{"golden_captain": true}'));
select pg_temp.try('no_items', {W4}, pg_temp.sh(null));
insert into out select 'uses', string_agg(week || ':' || item, ',' order by week) from public.my_item_uses() where week >= {W1};
reset role;
update public.deadlines set locks_at = now() where week in ({W1}, {W2});
select public.lock_due_weeks();
insert into out select 'locked_items', items::text from public.week_sheets where week = {W1} and club = 'TUR';
insert into out select 'locked_gc', items::text from public.week_sheets where week = {W2} and club = 'TUR';
insert into out select 'random_items', coalesce(max(items::text), 'none') from public.week_sheets where week = {W1} and random;
insert into out select 'uses_after_lock', string_agg(week || ':' || item, ',' order by week) from public.item_uses('TUR') where week >= {W1};
select k, v from out;
rollback;
