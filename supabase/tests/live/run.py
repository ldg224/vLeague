"""Checks who can write and read live trial matches and feedback (migration 0136). Everything runs in one transaction that is rolled back, so it is
safe on the live project.      python supabase/tests/live/run.py            the tables as they are
                               python supabase/tests/live/run.py --with     with the migration file run first (before it is applied)
"""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

REF = 'ywkhjpfzqtfssbxbvnbl'
TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
ROOT = Path(__file__).resolve().parents[2]


def sql(query):
    req = urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/database/query', data=json.dumps({'query': query}).encode(), method='POST',
                                 headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-tests'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        sys.exit(f'SQL failed: {e.read().decode()[:600]}')


TEST = r"""
create temp table res (n serial, name text, ok boolean) on commit drop;
grant all on res to authenticated, anon; grant usage on sequence res_n_seq to authenticated, anon;
create function pg_temp.act(u uuid) returns void language plpgsql as $f$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); end $f$;
create function pg_temp.fails(q text) returns boolean language plpgsql as $f$ begin execute q; return false; exception when others then return true; end $f$;
do $t$
declare a uuid; b uuid; f uuid; o uuid; ca text; t uuid := gen_random_uuid(); n int;
begin
  select id, club into a, ca from profiles where role <> 'office' and club is not null order by id limit 1;
  select id into b from profiles where role <> 'office' and club is not null and club <> ca order by id limit 1;
  select id into f from profiles where role <> 'office' and club is null limit 1;
  select id into o from profiles where role = 'office' limit 1;
  set local role authenticated;
  perform pg_temp.act(a);
  insert into live_trials (id, kind, home, away, minutes, status, home_score, away_score, summary, user_id, club) values (t, 'bot', ca, 'CLD', 20, 'playing', 0, 0, '{"changes":[]}', b, null);
  insert into res (name, ok) select 'a match is stamped with the account and club that play it', user_id = a and club = ca from live_trials where id = t;
  update live_trials set status = 'full_time', home_score = 2 where id = t; get diagnostics n = row_count;
  insert into res (name, ok) values ('its host can update it', n = 1);
  insert into live_feedback (trial, rating, league, comment, club) values (t, 4, 'yes', '  good  ', '-');
  insert into res (name, ok) select 'feedback is stamped and trimmed', user_id = a and club = ca and comment = 'good' from live_feedback where trial = t;
  insert into res (name, ok) values ('one answer per match', pg_temp.fails(format('insert into live_feedback (trial, rating, league, club) values (%L, 1, ''no'', ''-'')', t)));
  insert into res (name, ok) values ('a rating of 6 is refused', pg_temp.fails(format('update live_feedback set rating = 6 where trial = %L', t)));
  insert into res (name, ok) values ('nobody can delete', pg_temp.fails('delete from live_trials'));
  perform pg_temp.act(b);
  insert into res (name, ok) select 'another manager can''t read it', count(*) = 0 from live_trials where id = t;
  update live_trials set home_score = 9 where id = t; get diagnostics n = row_count;
  insert into res (name, ok) values ('or change it', n = 0);
  insert into live_feedback (trial, rating, league, club) values (t, 2, 'no', '-');
  insert into res (name, ok) select 'the other side can answer too, and sees only its own answer', count(*) = 1 from live_feedback where trial = t;
  if f is not null then
    perform pg_temp.act(f);
    insert into res (name, ok) values ('a fan can''t record a match', pg_temp.fails('insert into live_trials (id, kind, home, away, minutes) values (gen_random_uuid(), ''bot'', ''A'', ''B'', 20)'));
    insert into res (name, ok) values ('or answer', pg_temp.fails(format('insert into live_feedback (trial, rating, league, club) values (%L, 1, ''no'', ''-'')', t)));
  end if;
  perform pg_temp.act(o);
  insert into res (name, ok) select 'the office reads both answers', count(*) = 2 from live_feedback where trial = t;
  reset role; set local role anon;
  insert into res (name, ok) values ('signed out: nothing', pg_temp.fails('select 1 from live_trials'));
  reset role;
end $t$;
"""

if __name__ == '__main__':
    first = (ROOT / 'migrations' / '0136_live_trials.sql').read_text(encoding='utf-8') if '--with' in sys.argv else ''
    # The results leave the transaction as an error message, which also rolls everything back.
    out = first + TEST + "do $r$ begin raise exception 'RESULTS %', (select json_agg(json_build_array(name, ok) order by n) from res); end $r$;"
    req = urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/database/query', data=json.dumps({'query': 'begin;' + out}).encode(), method='POST',
                                 headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-tests'})
    try:
        urllib.request.urlopen(req, timeout=60)
        sys.exit('No results came back.')
    except urllib.error.HTTPError as e:
        msg = json.loads(e.read().decode()).get('message', '')
    if 'RESULTS ' not in msg:
        sys.exit(f'FAILED: {msg[:800]}')
    rows, _ = json.JSONDecoder().raw_decode(msg.split('RESULTS ', 1)[1])
    for name, ok in rows:
        print('ok  ' if ok else 'FAIL', name)
    sys.exit(0 if all(ok for _, ok in rows) else 1)
