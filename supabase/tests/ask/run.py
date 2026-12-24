"""Checks the league bot's database side (migrations 0144 to 0150). The migration runs inside the test and everything is rolled back.
Needs the Management API token in ~/.supabase/token.txt (never commit it).

    python supabase/tests/ask/run.py [--facts file.json]     --facts also saves ask_facts() for supabase/tests/ask/function.mjs
"""
import json, sys, urllib.request
from pathlib import Path
TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
MIG = '\n'.join((Path(__file__).parents[2] / 'migrations' / f).read_text(encoding='utf-8') for f in ('0144_ask_bot.sql', '0145_ask_transfers.sql', '0146_ask_log.sql', '0147_ask_more.sql', '0148_ask_goals.sql', '0149_ask_anything.sql', '0150_ask_extra.sql'))
A, B, FAN, OFF = (f'00000000-0000-4000-8000-00000000b00{i}' for i in (1, 2, 3, 4))
who = lambda u: f"""select set_config('request.jwt.claims', '{{"sub":"{u}","role":"authenticated"}}', true);"""
SQL = f"""begin;
{MIG}
{MIG}
create temp table out (k text, v jsonb) on commit drop;
grant select, insert on out to authenticated;
insert into auth.users (id, instance_id, aud, role, email) select x::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x || '@example.invalid' from unnest(array['{A}', '{B}', '{FAN}', '{OFF}']) x;
update public.profiles set role = 'manager', club = (select club from public.team_sheets where lineup <> '{{}}' order by club limit 1) where id = '{A}';
update public.profiles set role = 'manager', club = (select club from public.team_sheets where lineup <> '{{}}' order by club desc limit 1) where id = '{B}';
insert into out select 'sheet_a', to_jsonb(s.lineup) from public.team_sheets s join public.profiles p on p.club = s.club where p.id = '{A}';
insert into out select 'fan_role', to_jsonb(role) from public.profiles where id = '{FAN}';
insert into out values ('facts', public.ask_facts());
insert into public.ask_log (user_id, question, answer) values ('{A}', 'q', 'a');
update public.profiles set role = 'office', club = null where id = '{OFF}';
set local role authenticated;
{who(OFF)}
insert into out select 'log_office', to_jsonb(count(*)) from public.ask_log where user_id = '{A}';
{who(A)}
insert into out select 'log_manager', to_jsonb(count(*)) from public.ask_log;
do $$ begin insert into public.ask_log (user_id, question) values ('{A}', 'fake'); insert into out values ('log_write', 'true'); exception when insufficient_privilege then insert into out values ('log_write', 'false'); end $$;
insert into out values ('first', public.ask_start());
insert into out select 'spend', to_jsonb(count(public.ask_start())) from generate_series(1, 29);
insert into out values ('over', public.ask_start());
do $$ begin perform public.ask_facts(); insert into out values ('facts_blocked', 'false'); exception when insufficient_privilege then insert into out values ('facts_blocked', 'true'); end $$;
do $$ begin perform 1 from public.ask_uses; insert into out values ('uses_blocked', 'false'); exception when insufficient_privilege then insert into out values ('uses_blocked', 'true'); end $$;
{who(B)}
insert into out values ('other', public.ask_start());
{who(FAN)}
insert into out values ('fan', public.ask_start());
reset role;
insert into public.ask_log (user_id, question, blocked) select '{B}', 'bad', true from generate_series(1, 3);
set local role authenticated;
{who(B)}
insert into out values ('paused', public.ask_start());
reset role;
delete from public.ask_log where user_id = '{B}';
insert into public.ask_uses (user_id) select '{FAN}' from generate_series(1, 450);
set local role authenticated;
{who(B)}
insert into out values ('total', public.ask_start());
reset role;
create temp table keep as select * from out;
select jsonb_object_agg(k, v) as r from keep;
rollback;"""
req = urllib.request.Request('https://api.supabase.com/v1/projects/ywkhjpfzqtfssbxbvnbl/database/query', data=json.dumps({'query': SQL}).encode(),
                             headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'User-Agent': 'vleague-tests'})
try:
    r = json.loads(urllib.request.urlopen(req, timeout=60).read())[0]['r']
except urllib.error.HTTPError as e:
    sys.exit(e.read().decode()[:800])
facts = r['facts']
checks = {
    'first question allowed, 29 left': r['first'].get('left') == 29,
    'gets their own saved sheet': r['first']['sheet']['lineup'] == r['sheet_a'],
    'another club gets another club’s sheet': r['other']['club'] != r['first']['club'],
    '31st question refused': 'error' in r['over'] and r['over']['left'] == 0,
    'one person’s limit leaves others alone': r['other'].get('left') == 29,
    'a new account without a club refused': 'error' in r['fan'],
    'league-wide limit holds': 'error' in r['total'],
    'managers can’t read ask_facts': r['facts_blocked'] is True or r['facts_blocked'] == 'true',
    'managers can’t read ask_uses': r['uses_blocked'] is True or r['uses_blocked'] == 'true',
    'office reads the log': r['log_office'] == 1,
    'managers can’t read the log, even their own': r['log_manager'] == 0,
    'managers can’t write to the log': r['log_write'] is False,
    'three blocked questions pause that person': 'paused' in r['paused'].get('error', ''),
    'the log knows who asked': r['first']['user'] == A,
    'gets their own past line-ups, items and boosts': len(r['first']['log']) > 5 and isinstance(r['first']['items'], dict) and r['first']['boosts'] >= 0,
    'a refused account gets none of it': 'items' not in r['fan'],
    'match stats, moves and locks': any((f['result'] or {}).get('stats') for f in facts['fixtures']) and len(facts['moves']) > 10 and any(x['locks'] for x in facts['rounds']),
    'goals, cup groups, honours, free releases': any((f['result'] or {}).get('goals') for f in facts['fixtures']) and len(facts['cup_groups']) == 11 and len(facts['honours']) > 0 and r['first']['releases'] >= 0,
    'own offers only': all(r['first']['club'] in (o['from'], o['to']) for o in r['first']['own']['offers'] or []) and 'own' not in r['fan'],
    'nothing private in the shared facts': not any(k in json.dumps([facts['lineups'], facts['submitted']]) for k in ('tactics', 'boost', 'items')) and 'offers' not in facts and 'SKS Tactics' not in json.dumps(facts),
    'line-ups, news and caps': len(facts['lineups']) >= 22 and len(facts['news']) > 2 and len(facts['caps']) == 11,
    'facts complete': len(facts['clubs']) == 11 and len(facts['players']) > 200 and sum(bool(f['result']) for f in facts['fixtures']) > 60 and facts['office']['cap'] > 0,
}
for k, ok in checks.items(): print('ok  ' if ok else 'FAIL', k)
print('fan role:', r['fan_role'], '| facts size:', len(json.dumps(facts)))
if '--facts' in sys.argv: Path(sys.argv[sys.argv.index('--facts') + 1]).write_text(json.dumps({'facts': facts, 'start': r['first']}), encoding='utf-8')
sys.exit(not all(checks.values()))
