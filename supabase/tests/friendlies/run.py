"""Checks for friendlies (migration 0129). Everything runs in one transaction that is rolled back: safe on the live project.

    python supabase/tests/friendlies/run.py            # against what is live
    python supabase/tests/friendlies/run.py --apply    # runs the migration first, inside the same rolled-back transaction

Needs the Management API token in ~/.supabase/token.txt (never commit it).
"""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

REF = 'ywkhjpfzqtfssbxbvnbl'
TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
ROOT = Path(__file__).resolve().parents[2]

# Two made-up friendlies: week 90 (PRF v SSF) has locked and kicks off in 30 minutes; week 91 (TUR v SKS) is three days away.
TEST = """
create temp table t_out (n serial, name text, ok boolean, got text) on commit drop;
create function pg_temp.chk(p_name text, p_ok boolean, p_got text default null) returns void language sql as $$ insert into t_out (name, ok, got) values (p_name, coalesce(p_ok, false), p_got) $$;
create function pg_temp.fails(p_sql text) returns text language plpgsql as $$ begin execute p_sql; return null; exception when others then return sqlerrm; end $$;

update public.fixtures set postponed = true where week in (select week from public.deadlines where coalesce(locked_at, locks_at) <= now()) and starts_at > now() - interval '3 hours';
delete from public.fixtures f using public.rounds r where r.week = f.week and r.kind = 'friendly';
update public.office_settings set window_open = true, opens_at = now() - interval '1 day', closes_at = now() + interval '9 days', window_started_at = now() - interval '1 day';
insert into public.rounds (week, name, kind, look, lock_minutes_before, numbered, counts_for_ladder)
  values (90, 'Friendly', 'friendly', 'classic', 60, false, false), (91, 'Friendly', 'friendly', 'classic', 60, false, false);
insert into public.fixtures (id, week, home, away, starts_at) values ('w90-prf-ssf', 90, 'PRF', 'SSF', now() + interval '30 minutes'), ('w91-tur-sks', 91, 'TUR', 'SKS', now() + interval '3 days');

select pg_temp.chk('line-ups lock an hour before that match', (select locks_at from public.deadlines where week = 91) = (select starts_at - interval '1 hour' from public.fixtures where id = 'w91-tur-sks'));
select public.lock_due_weeks();
select pg_temp.chk('a locked friendly has sheets for its two clubs only', (select array_agg(club order by club) from public.week_sheets where week = 90) = array['PRF', 'SSF'], (select string_agg(club, ',') from public.week_sheets where week = 90));
select pg_temp.chk('the league window stays open', public.office_window_status() = 'open', public.office_window_status());
select pg_temp.chk('no league round is live', public.office_round_live() is null, public.office_round_live()::text);
select pg_temp.chk('a playing club waits: ' || k, public.office_move_status(k, 'PRF', null) = 'round' and public.office_move_status(k, 'SSF', null) = 'round') from unnest(array['release', 'sign', 'trade']) k;
select pg_temp.chk('every other club can move: ' || k, not exists (select 1 from public.clubs c where c.code not in ('PRF', 'SSF') and public.office_move_status(k, c.code, null) <> 'open')) from unnest(array['release', 'sign', 'trade']) k;
select pg_temp.chk('a trade with a playing club waits', public.office_move_status('trade', 'TUR', 'PRF') = 'round');
select pg_temp.chk('a trade between two free clubs goes through', public.office_move_status('trade', 'TUR', 'SKS') = 'open');

select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where club = 'PRF' limit 1), 'role', 'authenticated')::text, true);
select pg_temp.chk('the Office tells a playing club its friendly is on', (s #>> '{window,status}') = 'round' and (s #>> '{window,friendly}') = 'true' and (s #>> '{moves,release}') = 'round', (s -> 'window')::text) from (select public.office_state() s) x;
select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where club = 'SKS' limit 1), 'role', 'authenticated')::text, true);
select pg_temp.chk('the Office is open for a club not playing', (s #>> '{window,status}') = 'open' and (s #>> '{window,friendly}') = 'false', (s -> 'window')::text) from (select public.office_state() s) x;

create temp table t_sheet on commit drop as select public.random_week_sheet('SKS') s;
select pg_temp.chk('a plain team sheet can go in, and be changed', pg_temp.fails(format('select public.submit_team_sheet(91, %L)', (select s from t_sheet))) is null and pg_temp.fails(format('select public.submit_team_sheet(91, %L)', (select s from t_sheet))) is null);
select pg_temp.chk('no Boosted Captain', e like '%friendly%', e) from (select pg_temp.fails(format('select public.submit_team_sheet(91, %L)', (select s || '{"boost": true}' from t_sheet))) e) x;
select pg_temp.chk('no items', e like '%friendly%', e) from (select pg_temp.fails(format('select public.submit_team_sheet(91, %L)', (select s || '{"items": {"golden_captain": true}}' from t_sheet))) e) x;
select pg_temp.chk('a locked friendly takes no more sheets', e like '%locked%', e) from (select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where club = 'PRF' limit 1), 'role', 'authenticated')::text, true), pg_temp.fails(format('select public.submit_team_sheet(90, %L)', (select s from t_sheet))) e) x;

select pg_temp.chk('no Stakes lines', public.stakes_make_week(91) = 0 and not exists (select 1 from public.stakes_lines l join public.fixtures f on f.id = l.fixture where f.week in (90, 91)));
select pg_temp.chk('friendlies never lock squads for the finals', not public.office_finals_locked());
select pg_temp.chk('the last league round still would', (select max(f.week) from public.fixtures f left join public.rounds r on r.week = f.week where f.stage is null and f.cup is null and f.week <> 99 and coalesce(r.kind, '') not in ('preseason', 'friendly')) < 40);
select pg_temp.chk('line-ups-out emails go to the two clubs only', not exists (select 1 from public.due_emails() e where e.kind = 'lineups_out' and e.key = '90' and e.data ->> 'club' not in ('PRF', 'SSF')));

-- played: over, with a result in, and the two clubs are free again
update public.fixtures set starts_at = now() - interval '3 hours' where id = 'w90-prf-ssf';
select pg_temp.chk('still held while the result is missing', public.office_move_status('sign', 'PRF', null) = 'round');
insert into public.results (fixture, summary) values ('w90-prf-ssf', '{"home": 9, "away": 0}');
select pg_temp.chk('free once it is over', public.office_move_status('sign', 'PRF', null) = 'open' and public.office_move_status('trade', 'TUR', 'SSF') = 'open');
select pg_temp.chk('its score is not used for odds', not exists (select 1 from public.stakes_chance_past('w91-tur-sks') p where p.hg = 9));
"""


def sql(query):
    req = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{REF}/database/query', data=json.dumps({'query': query}).encode(), method='POST',
        headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-tests'})
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read() or b'[]')
    except urllib.error.HTTPError as e:
        sys.exit(f'Failed: {e.read().decode()[:900]}')


if __name__ == '__main__':
    first = (ROOT / 'migrations' / '0129_friendlies.sql').read_text(encoding='utf-8') if '--apply' in sys.argv else ''
    # The results leave through an exception, which also rolls everything back.
    end = "do $$ declare r text; begin select json_agg(json_build_object('name', name, 'ok', ok, 'got', got) order by n)::text into r from t_out; raise exception 'RESULTS%', r; end $$;"
    req = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{REF}/database/query', data=json.dumps({'query': f'begin; {first} {TEST} {end}'}).encode(), method='POST',
        headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-tests'})
    try:
        urllib.request.urlopen(req)
        sys.exit('It should have ended with the results.')
    except urllib.error.HTTPError as e:
        msg = json.loads(e.read().decode()).get('message', '')
    if 'RESULTS' not in msg:
        sys.exit(f'Failed before the results: {msg[:900]}')
    rows, _ = json.JSONDecoder().raw_decode(msg[msg.index('RESULTS') + 7:])
    for r in rows:
        print('ok  ' if r['ok'] else 'FAIL', r['name'], '' if r['ok'] else r['got'])
    left = sql("select count(*)::int n from public.fixtures where week in (90, 91)")[0]['n']
    print(f"{sum(r['ok'] for r in rows)} of {len(rows)} passed; rows left behind: {left}")
    sys.exit(any(not r['ok'] for r in rows) or left > 0)
