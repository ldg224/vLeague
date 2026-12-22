"""Match item checks (S-53, migration 0104), as a fake manager of FC Turtle, against the live database's own rules, on the next four rounds
that haven't locked. Every run is rolled back. Needs the Management API token in ~/.supabase/token.txt (never commit it).

    python supabase/tests/items/run.py [migration.sql ...]   (extra files are applied first, inside the rolled-back run)
"""
import json
import sys
import urllib.request
from pathlib import Path

TOKEN = (Path.home() / '.supabase' / 'token.txt').read_text().strip()
HERE = Path(__file__).parent
PRE = chr(10).join(Path(f).read_text(encoding='utf-8') for f in sys.argv[1:])


def query(q):
    req = urllib.request.Request('https://api.supabase.com/v1/projects/ywkhjpfzqtfssbxbvnbl/database/query', data=json.dumps({'query': q}).encode(),
                                 headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-items-check'}, method='POST')
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read())


WEEKS = [r['week'] for r in query("""select d.week from public.deadlines d where d.locked_at is null and d.locks_at > now() + interval '5 minutes'
  and exists (select 1 from public.fixtures f where f.week = d.week and 'TUR' in (f.home, f.away) and not coalesce(f.postponed, false))
  order by d.week limit 4""")]
if len(WEEKS) < 4:
    sys.exit(f'needs four upcoming rounds with a deadline, found {WEEKS}')
W1, W2, W3, W4 = WEEKS
SQL = (HERE / 'check.sql').read_text(encoding='utf-8').replace('{PRE}', PRE)
for n, w in enumerate(WEEKS, 1):
    SQL = SQL.replace('{W%d}' % n, str(w))
got = {row['k']: row['v'] for row in query(SQL)}

EXPECT = {
    'two': 'Only one item can be used in a match.',
    'not_in_xi': 'Pick a player in your XI for that item.',
    'boots_def': 'Golden boots are for a forward or midfielder.',
    'gc_boost': 'The Golden Captain replaces the Boosted Captain: use one or the other.',
    'none_owned': 'Your club has none of that item left.',
    'not_match': "That item can't be used in a match.",
    'bad_shape': "That item pick isn't right.",
    'drink11': 'ok',
    'drink12': 'Your club has none of that item left.',
    'drink11again': 'ok',
    'gc12': 'ok',
    'gloves_pre': "Items can't be used in preseason (only the Golden Captain can).",
    'gc_pre': 'ok',
    'gc14': 'Your club has none of that item left.',
    'no_items': 'ok',
    'uses': f'{W1}:sports_drink,{W2}:golden_captain,{W3}:golden_captain',
    'locked_gc': '{"golden_captain": true}',
    'random_items': 'none',
    'uses_after_lock': f'{W1}:sports_drink,{W2}:golden_captain,{W3}:golden_captain',
}
bad = 0
for k, v in EXPECT.items():
    ok = got.get(k) == v
    bad += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {k}: {got.get(k)!r}" + ('' if ok else f' (wanted {v!r})'))
print(f"     locked_items: {got.get('locked_items')!r}")
print('all passed' if not bad else f'{bad} failed')
sys.exit(1 if bad else 0)
