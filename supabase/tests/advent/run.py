"""Advent calendar checks (S-53, migration 0103), as a fake manager of FC Turtle on a pretend day. Every run is rolled back.
Needs the Management API token in ~/.supabase/token.txt (never commit it).

    python supabase/tests/advent/run.py [migration.sql ...]   (extra files are applied first, inside the rolled-back run: to test a migration before it goes live)
"""
import json
import sys
import urllib.request
from pathlib import Path

TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
SQL = (Path(__file__).parent / 'check.sql').read_text(encoding='utf-8')
PRE = chr(10).join(Path(f).read_text(encoding='utf-8') for f in sys.argv[1:])


def run(day):
    q = SQL.replace('{PRE}', PRE).replace('{DAY}', str(day)).replace('{NEXT}', str(day + 1)).replace('{PREV}', str(day - 1))
    req = urllib.request.Request('https://api.supabase.com/v1/projects/ywkhjpfzqtfssbxbvnbl/database/query', data=json.dumps({'query': q}).encode(),
                                 headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-advent-check'}, method='POST')
    with urllib.request.urlopen(req, timeout=60) as r:
        return {row['k']: row['v'] for row in json.loads(r.read())}


EXPECT = {
    2: {'open1': 'Door 1 could only be opened on 1 December.', 'open3': 'Door 3 opens on 3 December.', 'open2': 'ok',
        'open2again': 'Your club has already opened door 2.', 'allowance': '5', 'direct_insert': 'blocked', 'read_days': 'blocked',
        'read_deal': 'blocked', 'call_deal': 'blocked', 'gave_deal': 'ok'},   # door 2 is the club's own since 0109: coins or an item
    24: {'open1': 'Door 23 could only be opened on 23 December.', 'open3': 'There is no door 25.', 'open2': 'ok',
         'open2again': 'Your club has already opened door 24.', 'gave_deal': 'ok', 'gave_item': 'golden_captain'},
    12: {'open2': 'ok', 'items': '1', 'allowance': '6', 'direct_insert': 'blocked', 'read_days': 'blocked', 'gave_deal': 'ok'},
}
bad = 0
for day, want in EXPECT.items():
    got = run(day)
    for k, v in want.items():
        ok = got.get(k) == v
        bad += not ok
        print(f"{'ok  ' if ok else 'FAIL'} day {day} {k}: {got.get(k)!r}" + ('' if ok else f' (wanted {v!r})'))
print('all passed' if not bad else f'{bad} failed')
sys.exit(1 if bad else 0)
