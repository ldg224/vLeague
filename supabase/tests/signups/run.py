"""Checks for open sign-ups and season registrations (migrations 0132 and 0133). Everything runs in one transaction that is rolled back: safe on the live project.

    python supabase/tests/signups/run.py            # against what is live
    python supabase/tests/signups/run.py --apply    # runs the migration first, inside the same rolled-back transaction

Two made-up accounts sign up (fan1, fan2). Reads are checked as the signed-in role, so row-level security applies.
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
F1, F2 = '00000000-0000-4000-8000-00000000f001', '00000000-0000-4000-8000-00000000f002'

TEST = r"""
create temp table t_out (n serial, name text, ok boolean, got text) on commit drop;
grant insert, select on t_out to authenticated, anon; grant usage on sequence t_out_n_seq to authenticated, anon;
create function pg_temp.chk(p_name text, p_ok boolean, p_got text default null) returns void language sql as $$ insert into t_out (name, ok, got) values (p_name, coalesce(p_ok, false), p_got) $$;
create function pg_temp.fails(p_sql text) returns text language plpgsql as $$ begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
create function pg_temp.as_user(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('F1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fan1@signup-test.invalid', '{"name": "Fan One"}', now(), now()),
       ('F2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fan2@signup-test.invalid', '{"name": "   A very long name that goes on and on and on past forty   "}', now(), now());
select pg_temp.chk('a long name is cut to 40 and trimmed', (select display_name from public.profiles where id = 'F2') = 'A very long name that goes on and on and');
select pg_temp.chk('a new account is a fan', (select role from public.profiles where id = 'F1') = 'fan');
select pg_temp.chk('its name comes from the sign-up form', (select display_name from public.profiles where id = 'F1') = 'Fan One');
update auth.users set email_confirmed_at = now(), last_sign_in_at = now() where id = 'F1';
select pg_temp.chk('a fan gets no emails (0133)', not exists (select 1 from public.mail_accounts where user_id = 'F1'));
select pg_temp.chk('managers still get emails', exists (select 1 from public.mail_accounts where role = 'manager'));
update public.registration_settings set open = false where id = 1;
insert into public.news (kind, title, body, public, audience) select 'post', 'Managers only test', 'x', false, null where exists (select 1 from information_schema.columns where table_name = 'news' and column_name = 'audience');

select pg_temp.as_user('F1');
set local role authenticated;
select pg_temp.chk('a fan can play Stakes (wallet)', pg_temp.fails($q$select * from public.stakes_wallet()$q$) is null);
select pg_temp.chk('a fan sees the Stakes slate', pg_temp.fails($q$select * from public.stakes_slate()$q$) is null);
select pg_temp.chk('a fan sees the clubs', (select count(*) from public.clubs) > 0);
select pg_temp.chk('a fan sees the players', (select count(*) from public.players) > 0);
select pg_temp.chk('a fan sees only their own profile', (select count(*) from public.profiles) = 1);
select pg_temp.chk('a fan sees no team sheets', (select count(*) from public.team_sheets) = 0);
select pg_temp.chk('a fan sees no phone numbers', (select count(*) from public.manager_phones) = 0);
select pg_temp.chk('a fan sees no news meant for managers', (select count(*) from public.news where not public) = 0);
select pg_temp.chk('a fan sees no club requests', (select count(*) from public.club_requests) = 0);
select pg_temp.fails($q$update public.profiles set role = 'manager', club = 'TUR' where id = auth.uid()$q$);
select pg_temp.chk('a fan can''t make themselves a manager or take a club', (select role = 'fan' and club is null from public.profiles));
select pg_temp.fails($q$update public.players set name = 'x'$q$);
select pg_temp.chk('a fan can''t change players', (select count(*) from public.players where name = 'x') = 0);
select pg_temp.chk('no registering while closed', pg_temp.fails($q$select public.submit_registration('{"manager_name":"Fan One","club_name":"Fan FC"}')$q$) like '%closed%');
select pg_temp.fails($q$update public.registration_settings set open = true$q$);
select pg_temp.chk('a fan can''t open registrations', not (select open from public.registration_settings));
select pg_temp.chk('a fan can''t answer registrations', pg_temp.fails($q$select public.office_decide_registration(1, 'accepted')$q$) like '%office%');
select pg_temp.chk('a fan can''t list fans', pg_temp.fails($q$select * from public.office_fans()$q$) like '%office%');
reset role;

update public.registration_settings set open = true, season = 'Season 2' where id = 1;
select pg_temp.as_user('F1');
set local role authenticated;
select pg_temp.chk('anyone signed in can read the switch', (select open from public.registration_settings));
select pg_temp.chk('a name is needed', pg_temp.fails($q$select public.submit_registration('{"manager_name":"","club_name":"Fan FC"}')$q$) like '%name%');
select pg_temp.chk('a bad colour is refused', pg_temp.fails($q$select public.submit_registration('{"manager_name":"Fan One","club_name":"Fan FC","colour":"red"}')$q$) is not null);
select pg_temp.chk('a fan registers', pg_temp.fails($q$select public.submit_registration('{"manager_name":"Fan One","club_name":"Fan FC","colour":"#c62828","about":"Played Season 1 as a sub"}')$q$) is null);
select pg_temp.chk('sending again works', pg_temp.fails($q$select public.submit_registration('{"manager_name":"Fan One","club_name":"Fan United"}')$q$) is null);
select pg_temp.chk('and changes it, not a second one', (select count(*) from public.registrations) = 1 and (select club_name from public.registrations) = 'Fan United');
select pg_temp.fails($q$update public.registrations set status = 'accepted'$q$);
select pg_temp.chk('a fan can''t edit the row directly', (select status from public.registrations) = 'pending');
reset role;
select pg_temp.as_user('F2');
set local role authenticated;
select pg_temp.chk('another fan can''t see it', (select count(*) from public.registrations) = 0);
select pg_temp.chk('another fan registers too', pg_temp.fails($q$select public.submit_registration('{"manager_name":"Fan Two","club_name":"Second FC"}')$q$) is null);
select pg_temp.chk('and withdraws', pg_temp.fails('select public.withdraw_registration()') is null);
select pg_temp.chk('withdrawn', (select status from public.registrations) = 'withdrawn');
reset role;
set local role anon;
select pg_temp.chk('signed out: the switch is readable', (select count(*) from public.registration_settings) = 1);
select pg_temp.chk('signed out: no registrations', pg_temp.fails('select count(*) from public.registrations') is not null);
reset role;

select pg_temp.as_user((select id from public.profiles where role = 'office' limit 1));
select pg_temp.chk('the office lists fans', (select count(*) from public.office_fans() where email like '%@signup-test.invalid') = 2);
select pg_temp.chk('the office accepts with a note', pg_temp.fails(format($q$select public.office_decide_registration(%s, 'accepted', 'Welcome aboard')$q$,
  (select id from public.registrations where user_id = 'F1'))) is null);
select pg_temp.chk('accepted', (select status from public.registrations where user_id = 'F1') = 'accepted');
select pg_temp.as_user('F1');
select pg_temp.chk('the fan can''t change it after', pg_temp.fails($q$select public.submit_registration('{"manager_name":"Fan One","club_name":"Other"}')$q$) like '%accepted%');

update public.profiles set club = 'TUR' where id = 'F2';
select pg_temp.chk('a fan linked to a club becomes a manager', (select role from public.profiles where id = 'F2') = 'manager');
select pg_temp.chk('the office stays the office', (select count(*) from public.profiles where role = 'office') >= 1);
""".replace("'F1'", f"'{F1}'").replace("'F2'", f"'{F2}'")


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
    first = ''.join((ROOT / 'migrations' / f).read_text(encoding='utf-8') + '\n' for f in ('0132_open_signups.sql', '0133_fan_emails.sql')) if '--apply' in sys.argv else ''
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
    left = sql("select count(*)::int n from auth.users where email like '%@signup-test.invalid'")[0]['n']
    print(f"{sum(r['ok'] for r in rows)} of {len(rows)} passed; rows left behind: {left}")
    sys.exit(any(not r['ok'] for r in rows) or left > 0)
