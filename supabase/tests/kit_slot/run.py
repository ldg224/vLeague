"""+1 kit unlock checks (S-53, migration 0106), as a fake manager of FC Turtle, before and after the club holds a kit_slot item.
The migration is applied (twice, to check it is safe to re-run) inside the same transaction, and every run is rolled back, so it works
before and after 0106 is applied to the live project. Needs the Management API token in ~/.supabase/token.txt (never commit it).

    python supabase/tests/kit_slot/run.py
"""
import json
import sys
import urllib.request
from pathlib import Path

TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
HERE = Path(__file__).parent
MIGRATION = (HERE.parent.parent / 'migrations' / '0106_kit_slot.sql').read_text(encoding='utf-8')
SQL = (HERE / 'check.sql').read_text(encoding='utf-8').replace('{MIGRATION}', MIGRATION)


def run(q):
    req = urllib.request.Request('https://api.supabase.com/v1/projects/ywkhjpfzqtfssbxbvnbl/database/query', data=json.dumps({'query': q}).encode(),
                                 headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-kit-slot-check'}, method='POST')
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


NO = 'A fourth special kit needs the +1 kit unlock from the Advent calendar.'
NO_SHEET = 'Your fourth special kit needs the +1 kit unlock from the Advent calendar.'
EXPECT = {'kit4_without': NO, 'kit3_without': 'ok', 'kit5': 'blocked', 'sheet4_without': NO_SHEET, 'sheet3_without': 'ok', 'call_helper': 'blocked',
          'submit4_without': NO_SHEET, 'kit4_with': 'ok', 'sheet4_with': 'ok', 'submit4_with': 'ok', 'locked4': 'ok'}
got = {row['k']: row['v'] for row in run(SQL)}
bad = 0
for k, v in EXPECT.items():
    ok = got.get(k) == v
    bad += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {k}: {got.get(k)!r}" + ('' if ok else f' (wanted {v!r})'))
# Nothing kept: no special4 kit, no test item, no test user (and, until 0106 is applied for real, none of its objects).
left = run("select (select count(*) from public.club_kits where slot = 'special4') kits, (select count(*) from public.club_items where source = 'kit-slot-test') items, "
           "(select count(*) from auth.users where email = 'kit-slot-test@example.invalid') users, "
           "(select count(*) from pg_trigger where tgname = 'club_kits_unlock') + (select count(*) from pg_constraint where conname = 'club_kits_slot_check' and pg_get_constraintdef(oid) like '%special4%') migration_objects")[0]
clean = all(int(n) == 0 for k, n in left.items() if k != 'migration_objects')   # 0 until 0106 is applied for real, 2 after
bad += not clean
print(f"{'ok  ' if clean else 'FAIL'} nothing kept: {left}")
print('all passed' if not bad else f'{bad} failed')
sys.exit(1 if bad else 0)
