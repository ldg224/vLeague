"""Checks office_submit_team_sheet (migration 0127). The migration runs inside the test and everything is rolled back.
Needs the Management API token in ~/.supabase/token.txt (never commit it).

    python supabase/tests/office_submit/run.py
"""
import json
import sys
import urllib.request
from pathlib import Path

TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
MIGRATION = (Path(__file__).parents[2] / 'migrations' / '0127_office_submit_sheet.sql').read_text(encoding='utf-8')
OFFICE, MANAGER = '00000000-0000-4000-8000-00000000a003', '00000000-0000-4000-8000-00000000a004'
SQL = f"""begin;
{MIGRATION}
create temp table out (k text, v text) on commit drop;
create temp table ctx on commit drop as
  select c.club, c.week, (select id::text from public.players where club = c.club and position = 'FWD' order by id limit 1) as mine,
    (select id::text from public.players where club is not null and club <> c.club order by id limit 1) as other,
    (select min(week) from public.deadlines where locked_at is not null) as locked
  from (select f.home as club, f.week from public.fixtures f join public.deadlines d on d.week = f.week join public.rounds r on r.week = f.week
        where d.locked_at is null and d.locks_at > now() and not coalesce(f.postponed, false) and r.kind <> 'preseason' and f.home in (select code from public.clubs) order by d.locks_at desc limit 1) c;
insert into auth.users (id, instance_id, aud, role, email) values
  ('{OFFICE}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'office-test@example.invalid'),
  ('{MANAGER}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'manager-test@example.invalid');
update public.profiles set role = 'office' where id = '{OFFICE}';
update public.profiles set club = (select club from ctx) where id = '{MANAGER}';
delete from public.club_items where club = (select club from ctx) and item = 'team_talk';
grant select, insert on out, ctx to authenticated;
create function pg_temp.try(name text, c text, wk int, s jsonb) returns void language plpgsql as $$
begin perform public.office_submit_team_sheet(c, wk, s); insert into out values (name, 'ok'); exception when others then insert into out values (name, sqlerrm); end $$;
create function pg_temp.sh(p text, extra jsonb default '{{}}') returns jsonb language sql as $$
  select jsonb_build_object('formation', '4-3-3', 'lineup', jsonb_build_object('ST', p), 'captain', p) || extra $$;
set local role authenticated;
select set_config('request.jwt.claims', '{{"sub":"{MANAGER}","role":"authenticated"}}', true);
select pg_temp.try('manager', club, week, pg_temp.sh(mine)) from ctx;
select set_config('request.jwt.claims', '{{"sub":"{OFFICE}","role":"authenticated"}}', true);
select pg_temp.try('no_club', 'ZZZ', week, pg_temp.sh(mine)) from ctx;
select pg_temp.try('other_player', club, week, pg_temp.sh(other)) from ctx;
select pg_temp.try('locked', club, locked, pg_temp.sh(mine)) from ctx;
select pg_temp.try('not_owned', club, week, pg_temp.sh(mine, '{{"items": {{"team_talk": true}}}}')) from ctx;
select pg_temp.try('good', club, week, pg_temp.sh(mine)) from ctx;
reset role;
insert into out select 'by', submitted_by::text from public.submitted_sheets s join ctx on s.club = ctx.club and s.week = ctx.week;
insert into out select 'anon', has_function_privilege('anon', 'public.office_submit_team_sheet(text,int,jsonb)', 'execute')::text;
select k, v from out;
rollback;"""
EXPECT = {
    'manager': 'Only the league office can do that.',
    'no_club': 'There is no club with that code.',
    'other_player': "That line-up has a player who isn't at the club.",
    'locked': "That round has locked: its team sheets can't change.",
    'not_owned': 'Your club has none of that item left.',
    'good': 'ok',
    'by': OFFICE,
    'anon': 'false',
}
req = urllib.request.Request('https://api.supabase.com/v1/projects/ywkhjpfzqtfssbxbvnbl/database/query', data=json.dumps({'query': SQL}).encode(),
                             headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-office-submit-check'}, method='POST')
try:
    with urllib.request.urlopen(req, timeout=90) as r:
        got = {row['k']: row['v'] for row in json.loads(r.read())}
except urllib.error.HTTPError as e:
    sys.exit(f'Query failed: {e.read().decode()[:800]}')
bad = 0
for k, v in EXPECT.items():
    ok = got.get(k) == v
    bad += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {k}: {got.get(k)!r}" + ('' if ok else f' (wanted {v!r})'))
print('all passed' if not bad else f'{bad} failed')
sys.exit(1 if bad else 0)
