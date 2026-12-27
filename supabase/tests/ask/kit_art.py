"""Checks the kit designer's limits and the club looks it reads (migrations 0152 and 0153). The migration runs inside the test and everything is rolled back.
Needs the Management API token in ~/.supabase/token.txt (never commit it).      python supabase/tests/ask/kit_art.py
"""
import json, sys, urllib.request
from pathlib import Path
TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
MIG = '\n'.join((Path(__file__).parents[2] / 'migrations' / f).read_text(encoding='utf-8') for f in ('0152_kit_art.sql', '0153_kit_looks.sql'))
A, B, FAN = (f'00000000-0000-4000-8000-00000000c15{i}' for i in (1, 2, 3))
who = lambda u: f"""set local role authenticated; select set_config('request.jwt.claims', '{{"sub":"{u}","role":"authenticated"}}', true);"""
SQL = f"""begin;
{MIG}
{MIG}
delete from public.kit_art_uses;
create temp table out (k text, v jsonb) on commit drop;
grant select, insert on out to authenticated;
insert into auth.users (id, instance_id, aud, role, email) select x::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x || '@example.invalid' from unnest(array['{A}', '{B}', '{FAN}']) x;
update public.profiles set role = 'manager', club = 'TUR' where id = '{A}';
update public.profiles set role = 'manager', club = 'SKS' where id = '{B}';
update public.profiles set club = null where id = '{FAN}';
{who(A)}
insert into out values ('first', public.kit_art_start());
insert into out select 'spend', to_jsonb(count(public.kit_art_start())) from generate_series(1, 14);
insert into out values ('over', public.kit_art_start());
do $$ begin perform 1 from public.kit_art_uses; insert into out values ('hidden', 'false'); exception when insufficient_privilege then insert into out values ('hidden', 'true'); end $$;
do $$ begin delete from public.kit_art_uses; insert into out values ('locked', 'false'); exception when insufficient_privilege then insert into out values ('locked', 'true'); end $$;
{who(B)}
insert into out values ('other', public.kit_art_start());
{who(FAN)}
insert into out values ('fan', public.kit_art_start());
reset role;
insert into out select 'rows', to_jsonb(count(*)) from public.kit_art_uses;
update public.kit_art_uses set made_at = now() - interval '25 hours' where user_id = '{A}';
{who(A)}
insert into out values ('next_day', public.kit_art_start());
reset role;
insert into public.kit_art_uses (user_id) select '{FAN}' from generate_series(1, 85);
{who(B)}
insert into out values ('total', public.kit_art_start());
reset role;
delete from public.kit_art_uses;
insert into public.ask_log (user_id, question, blocked) select '{B}', 'bad', true from generate_series(1, 3);
{who(B)}
insert into out values ('paused', public.kit_art_start());
reset role;
insert into out select 'anon', to_jsonb(has_function_privilege('anon', 'public.kit_art_start()', 'execute'));
insert into out select 'looks_private', to_jsonb(not has_table_privilege('authenticated', 'public.kit_looks', 'select') and not has_table_privilege('anon', 'public.kit_looks', 'select') and not has_function_privilege('authenticated', 'public.kit_facts()', 'execute') and not has_function_privilege('anon', 'public.kit_facts()', 'execute'));
insert into public.kit_looks (club, slot, art_path, look) select club, slot, art_path, 'Test look' from public.club_kits where club = 'TUR' and slot = 'home' on conflict (club, slot) do update set look = excluded.look, art_path = excluded.art_path;
insert into out values ('look', public.kit_facts());
update public.kit_looks set art_path = 'tur/old.jpg' where club = 'TUR' and slot = 'home';
insert into out values ('look_old', public.kit_facts());
create temp table keep as select * from out;
select jsonb_object_agg(k, v) as r from keep;
rollback;"""
req = urllib.request.Request('https://api.supabase.com/v1/projects/ywkhjpfzqtfssbxbvnbl/database/query', data=json.dumps({'query': SQL}).encode(),
                             headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'User-Agent': 'vleague-tests'})
try:
    r = json.loads(urllib.request.urlopen(req, timeout=60).read())[0]['r']
except urllib.error.HTTPError as e:
    sys.exit(e.read().decode()[:800])
f = r['first']
home = lambda clubs: next(k for c in clubs if c['code'] == 'TUR' for k in c['kits'] if k['slot'] == 'home')
checks = {
    'a manager gets their own club, its kits and 14 left': f['club'] == 'TUR' and f['left'] == 14 and f['team']['name'] and {k['slot'] for k in f['kits']} >= {'home', 'away'},
    '15 a day each, then stopped': r['spend'] == 14 and '15 kit designs' in r['over']['error'] and r['over']['left'] == 0,
    'a refused design is not counted': r['rows'] == 16,
    'another manager is not affected': r['other']['club'] == 'SKS' and r['other']['left'] == 14,
    'no club, no design': 'need a club' in r['fan']['error'],
    'allowed again after a day': r['next_day'].get('left') == 14,
    'the league stops at 85': 'league has used all' in r['total']['error'],
    'three blocked questions pause it': 'paused' in r['paused']['error'],
    'managers cannot read or clear the count': r['hidden'] is True and r['locked'] is True,
    'signed-out visitors cannot call it': r['anon'] is False,
    'only the function reads the club looks': r['looks_private'] is True,
    'every club, with its colours': len(r['look']) == 11 and all(c['colour'] for c in r['look']),
    'a look is used only for the picture it describes': home(r['look'])['look'] == 'Test look' and home(r['look_old'])['look'] is None,
    'a rejected picture is never used': all(k['art'] or k['pattern'] != 'custom' for c in r['look'] for k in c['kits']),
}
for k, ok in checks.items(): print('ok  ' if ok else 'FAIL', k)
sys.exit(0 if all(checks.values()) else 1)
