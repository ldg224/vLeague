"""Run one Stakes test against the live project inside a rolled-back transaction, after any migrations given with --pre.

    python supabase/tests/stakes/run_one.py supabase/tests/stakes/07_refund_on_delete.sql --pre supabase/migrations/0110_stakes_refund_on_delete.sql

Unlike run.py it does not re-run the older stakes migrations, so it tests the functions as they are live.
"""
import json, sys, urllib.request, urllib.error
from pathlib import Path
T = next(p for p in (Path.home() / '.supabase' / 'token.txt', Path.home() / '.vleague' / 'supabase-token.txt') if p.exists()).read_text().strip()
args = sys.argv[1:]
pre = [args[i + 1] for i, a in enumerate(args) if a == '--pre']
test = next(a for i, a in enumerate(args) if a != '--pre' and (i == 0 or args[i - 1] != '--pre'))
sql = 'begin;\n' + ''.join(Path(p).read_text(encoding='utf-8') + '\n' for p in pre) + Path(test).read_text(encoding='utf-8') + '\nrollback;'
r = urllib.request.Request('https://api.supabase.com/v1/projects/ywkhjpfzqtfssbxbvnbl/database/query', data=json.dumps({'query': sql}).encode(),
                           headers={'Authorization': 'Bearer ' + T, 'Content-Type': 'application/json', 'User-Agent': 'vl/1'})
try:
    rows = json.load(urllib.request.urlopen(r, timeout=150))
except urllib.error.HTTPError as e:
    print(e.read().decode()); sys.exit(1)
bad = 0
for row in rows:
    bad += not row['ok']
    print(('ok  ' if row['ok'] else 'FAIL'), row['name'], '-', row['detail'])
print(f'{len(rows) - bad}/{len(rows)} passed'); sys.exit(1 if bad else 0)
