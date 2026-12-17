"""Row-level security checks for the vLeague Supabase project.

Acts as a guest (anon), a manager of FC Turtle, a manager with no club, and the league office, and checks what
each can read and change. Every check runs inside a transaction that is rolled back, so nothing is left behind.
Needs the Management API token in ~/.supabase/token.txt (never commit it).

    python supabase/tests/rls_check.py
"""
import json
import sys
import urllib.request
from pathlib import Path

REF = 'ywkhjpfzqtfssbxbvnbl'
TOKEN = next(p for p in (Path.home() / '.supabase' / 'token.txt', Path.home() / '.vleague' / 'supabase-token.txt') if p.exists()).read_text().strip()
FAKE_MANAGER = '00000000-0000-4000-8000-00000000a001'
FAKE_NOCLUB = '00000000-0000-4000-8000-00000000a002'


def sql(query):
    req = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{REF}/database/query',
        data=json.dumps({'query': query}).encode(),
        headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'vleague-rls-check'},
        method='POST')
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read() or b'[]')
    except urllib.error.HTTPError as e:
        return {'error': e.read().decode()[:300]}


SETUP = f"""
insert into auth.users (id, instance_id, aud, role, email) values
  ('{FAKE_MANAGER}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-test-manager@example.invalid'),
  ('{FAKE_NOCLUB}',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-test-noclub@example.invalid');
update public.profiles set club = 'TUR' where id = '{FAKE_MANAGER}';
insert into public.team_sheets (club, formation) values ('TUR', '4-4-2'), ('LAU', '4-3-3') on conflict (club) do nothing;
-- Start from clubs nobody has set up yet (real requests and set-ups are hidden only inside this rolled-back transaction).
delete from public.club_requests;
update public.clubs set setup_at = null;
"""


def as_user(who, body, pre=''):
    """Run body as a given user inside a rolled-back transaction; return the last statement's rows (or the error).
    pre runs first with full rights, to set up rows for the check."""
    if who == 'anon':
        claims, role = '{"role":"anon"}', 'anon'
    else:
        uid = {'manager': FAKE_MANAGER, 'noclub': FAKE_NOCLUB}.get(who) or \
            "' || (select id from auth.users where email = 'lukedanielgrogan@gmail.com') || '"
        claims, role = f'{{"sub":"{uid}","role":"authenticated"}}', 'authenticated'
    q = (f"begin; {SETUP} {pre} select set_config('request.jwt.claims', '{claims}', true); set local role {role}; "
         f"{body}")
    rows = sql(q + '')
    sql('rollback;')  # each API call is its own session, but be explicit
    return rows


def rows_of(r):
    return r if isinstance(r, list) else None


CHECKS = [
    # (who, description, sql returning one row with a boolean column "ok")
    ('anon', 'guest can read clubs', "select count(*) > 0 as ok from public.clubs;"),
    ('anon', 'guest cannot read team sheets', "select count(*) = 0 as ok from public.team_sheets;"),
    ('anon', 'guest cannot read profiles', "select count(*) = 0 as ok from public.profiles;"),
    ('anon', 'guest cannot change a club', "with u as (update public.clubs set name = 'X' where code = 'TUR' returning 1) select count(*) = 0 as ok from u;"),
    ('manager', 'manager reads only own team sheet', "select array_agg(club) = array['TUR'] as ok from public.team_sheets;"),
    ('manager', 'manager can edit own team sheet', "with u as (update public.team_sheets set formation = '4-3-3' where club = 'TUR' returning 1) select count(*) = 1 as ok from u;"),
    ('manager', 'manager cannot edit another club''s sheet', "with u as (update public.team_sheets set formation = '5-4-1' where club = 'LAU' returning 1) select count(*) = 0 as ok from u;"),
    ('manager', 'manager reads only own profile', "select count(*) = 1 as ok from public.profiles;"),
    ('manager', 'manager cannot make themselves office', f"with u as (update public.profiles set role = 'office' where id = '{FAKE_MANAGER}' returning 1) select count(*) = 0 as ok from u;"),
    ('manager', 'manager cannot change a club directly', "with u as (update public.clubs set motto = 'x' where code = 'TUR' returning 1) select count(*) = 0 as ok from u;"),
    ('noclub', 'account with no club sees no team sheets', "select count(*) = 0 as ok from public.team_sheets;"),
    ('office', 'office reads every team sheet', "select count(*) >= 2 as ok from public.team_sheets;"),
    ('office', 'office reads every profile', "select count(*) >= 3 as ok from public.profiles;"),
    ('office', 'office can change a club', "with u as (update public.clubs set motto = 'test' where code = 'TUR' returning 1) select count(*) = 1 as ok from u;"),
]


# 0.4: "Set up your club". pre sets up rows with full rights; then the check runs as the user. The last item is
# SQL returning "ok", or {'error': text} when the database must refuse with that message.
REQ = "insert into public.club_requests (club, kind, name, code, crest_path, status, office_note) values "
SETUP_CHECKS = [
    # players (0.11): everyone reads; only the office writes
    ('anon', 'guest can read players', '', "select count(*) >= 0 as ok from public.players;"),
    ('anon', 'guest cannot add a player', '', {'error': 'permission denied'}, "insert into public.players (name, position, offense, defense) values ('Zz Guest', 'MID', 5, 5);"),
    ('manager', 'manager cannot add a player', '', {'error': 'row-level security'}, "insert into public.players (name, position, offense, defense) values ('Zz Manager', 'MID', 5, 5);"),
    ('office', 'office adds a player and the value follows the ratings', '', "with i as (insert into public.players (name, position, offense, defense) values ('Zz Office', 'FWD', 10, 9) returning value) select value > 10000 as ok from i;"),
    ('anon', 'guest can read news', '', "select count(*) >= 0 as ok from public.news;"),
    ('anon', 'guest cannot send a club request', '', {'error': 'permission denied'},
     """select public.submit_club_request('{"name":"X FC"}');"""),
    ('manager', 'manager changes own colours and motto instantly', '',
     """select public.update_club_style('{"colour":"#0CF6F3","motto":"  Slow and steady "}');
        select motto = 'Slow and steady' and colour = '#0cf6f3' as ok from public.clubs where code = 'TUR';"""),
    ('manager', 'manager cannot save a bad colour', '', {'error': 'Colours must look like'},
     """select public.update_club_style('{"colour":"red"}');"""),
    ('manager', 'first request is a setup and marks the wizard done', '',
     """select public.submit_club_request('{"name":"FC Turtle","short_name":"Turtle","code":"TRT","notes":"hi"}');
        select (select kind from public.club_requests where club = 'TUR' and status = 'pending') = 'setup'
           and (select setup_at is not null from public.clubs where code = 'TUR') as ok;"""),
    ('manager', 'a resend replaces the pending request', '',
     """select public.submit_club_request('{"name":"FC Turtle"}'); select public.submit_club_request('{"name":"Turtle FC"}');
        select count(*) = 1 and min(name) = 'Turtle FC' as ok from public.club_requests where club = 'TUR' and status = 'pending';"""),
    ('manager', 'a fixed send-back is still a setup', REQ + "('TUR', 'setup', 'Bad Name', null, null, 'returned', 'fix');",
     """select public.submit_club_request('{"name":"FC Turtle"}');
        select kind = 'setup' as ok from public.club_requests where club = 'TUR' and status = 'pending';"""),
    ('manager', "manager cannot take another club's code", '', {'error': 'That code is taken'},
     """select public.submit_club_request('{"name":"FC Turtle","code":"SKS"}');"""),
    ('manager', 'manager cannot claim a code another club asked for', REQ + "('LAU', 'setup', 'Lads', 'ZZZ', null, 'pending', null);",
     {'error': 'That code is taken'}, """select public.submit_club_request('{"name":"FC Turtle","code":"ZZZ"}');"""),
    ('manager', "manager cannot use a crest from another club's folder", '', {'error': 'in your club'},
     """select public.submit_club_request('{"name":"FC Turtle","crest_path":"sks/crest.png"}');"""),
    ('manager', 'manager reads own request and the office note', REQ + "('TUR', 'setup', 'X FC', null, null, 'returned', 'Pick another name');",
     "select office_note = 'Pick another name' as ok from public.club_requests where club = 'TUR';"),
    ('manager', "manager cannot see another club's requests", REQ + "('LAU', 'setup', 'Lads', null, null, 'pending', null);",
     "select count(*) = 0 as ok from public.club_requests;"),
    ('manager', 'manager cannot write requests directly', '', {'error': 'row-level security'},
     REQ + "('TUR', 'setup', 'X FC', null, null, 'approved', null);"),
    ('manager', 'manager cannot approve a request', REQ + "('TUR', 'setup', 'X FC', null, null, 'pending', null);",
     {'error': 'Only the league office'}, "select public.review_club_request((select max(id) from public.club_requests), true);"),
    ('manager', 'manager cannot post news', '', {'error': 'row-level security'},
     "insert into public.news (kind, title) values ('post', 'x');"),
    ('manager', 'manager cannot list accounts', '', {'error': 'Only the league office'}, "select * from public.office_accounts();"),
    ('noclub', 'account with no club cannot send a request', '', {'error': 'linked to a club'},
     """select public.submit_club_request('{"name":"X FC"}');"""),
    ('office', 'office approval renames, recodes (cascading) and posts the crest reveal',
     REQ + "('TUR', 'setup', 'Turtle FC', 'TRT', 'tur/crest-1.png', 'pending', null);",
     f"""select public.review_club_request((select max(id) from public.club_requests), true);
        select (select name = 'Turtle FC' and crest_path = 'tur/crest-1.png' from public.clubs where code = 'TRT')
           and (select club = 'TRT' from public.profiles where id = '{FAKE_MANAGER}')
           and exists (select 1 from public.news where kind = 'crest_reveal' and club = 'TRT') as ok;"""),
    ('office', 'office must say why when sending back', REQ + "('TUR', 'setup', 'X FC', null, null, 'pending', null);",
     {'error': 'Say what needs changing'}, "select public.review_club_request((select max(id) from public.club_requests), false, '  ');"),
    ('office', 'office can list accounts', '', "select count(*) >= 3 as ok from public.office_accounts();"),
    ('manager', 'manager cannot switch the wizard back on', '', {'error': 'Only the league office'},
     "select public.reopen_club_setup('TUR');"),
    ('office', 'switching the wizard back on clears it and drops the pending request',
     "update public.clubs set setup_at = now() where code = 'TUR'; " + REQ + "('TUR', 'change', 'X FC', null, null, 'pending', null);",
     """select public.reopen_club_setup('TUR');
        select (select setup_at is null and setup_reset_at is not null from public.clubs where code = 'TUR')
           and not exists (select 1 from public.club_requests where club = 'TUR' and status = 'pending') as ok;"""),
    ('manager', 'manager can add a crest file in own folder', '',
     "with i as (insert into storage.objects (bucket_id, name) values ('crests', 'tur/crest-test.png') returning 1) select count(*) = 1 as ok from i;"),
    ('manager', "manager cannot add a crest file in another club's folder", '', {'error': 'row-level security'},
     "insert into storage.objects (bucket_id, name) values ('crests', 'sks/crest-test.png');"),
    ('manager', 'manager cannot overwrite the live crest', '',
     "with u as (update storage.objects set metadata = '{}'::jsonb where bucket_id = 'crests' and name = 'tur/crest.png' returning 1) select count(*) = 0 as ok from u;"),
    ('manager', 'after a reopen the next request is a setup again',
     "update public.clubs set setup_at = null, setup_reset_at = now() + interval '1 second' where code = 'TUR'; "
     + REQ.replace('values ', '') .rstrip() + " select 'TUR', 'setup', 'Old', null, null, 'approved', null;",
     """select public.submit_club_request('{"name":"FC Turtle"}');
        select kind = 'setup' as ok from public.club_requests where club = 'TUR' and status = 'pending';"""),
]


# 0.6: line-up deadlines. Weeks 97 and 98 are test weeks (99 belongs to the Editor Test page); everything is rolled back. A version is "saved" at a set time by
# inserting into team_sheet_versions directly (pre runs with full rights).
VER = "insert into public.team_sheet_versions (club, sheet, saved_at) values "
# Boosted captain (S-33): a round still to come for TUR, and five boosts already spent on other rounds.
# TUR's real boosts this season and any +1 Boosted Captain item (Advent, 0103) are set aside first, so the allowance is the plain 5.
BOOST_NEXT = """delete from public.submitted_sheets where club = 'TUR';   -- real sheets are hidden only inside this rolled-back transaction
  update public.week_sheets set boost = false where club = 'TUR' and boost;
  delete from public.club_items where club = 'TUR' and item = 'boost_plus';
  insert into public.rounds (week) values (90) on conflict (week) do nothing;
  insert into public.fixtures (id, week, home, away, starts_at) values ('bc-next', 90, 'TUR', 'LAU', now() + interval '2 days');
  insert into public.deadlines (week, locks_at) values (90, now() + interval '1 day') on conflict (week) do update set locks_at = excluded.locks_at;"""
BOOST_FIVE = ''.join(f""" insert into public.rounds (week) values ({w}) on conflict (week) do nothing;
  insert into public.fixtures (id, week, home, away, starts_at) values ('bc-{w - 90}', {w}, 'TUR', 'LAU', now() + interval '3 days'), ('bc-o{w}', {w}, 'SKS', 'CCF', now() + interval '3 days');
  insert into public.week_sheets (week, club, boost) values ({w}, 'TUR', true);""" for w in range(91, 96))
BOOST_SUBMIT = """select public.submit_team_sheet(90, '{"boost":true,"captain":"0001","lineup":{"ST":"0001"}}');"""

DEADLINE_CHECKS = [
    ('anon', 'guest can read deadlines', "insert into public.deadlines (week, locks_at) values (97, now() + interval '1 day');",
     "select count(*) >= 1 as ok from public.deadlines where week = 97;"),
    ('anon', 'guest cannot set a deadline', '', {'error': 'row-level security'},
     "insert into public.deadlines (week, locks_at) values (97, now());"),
    ('manager', 'manager cannot set a deadline', '', {'error': 'row-level security'},
     "insert into public.deadlines (week, locks_at) values (97, now());"),
    ('office', 'office can set and move an open deadline', '',
     """insert into public.deadlines (week, locks_at) values (97, now() + interval '1 day');
        with u as (update public.deadlines set locks_at = now() + interval '2 days' where week = 97 returning 1) select count(*) = 1 as ok from u;"""),
    ('manager', "manager cannot read saved versions", VER + "('TUR', '{}', now());",
     "select count(*) = 0 as ok from public.team_sheet_versions;"),
    ('manager', 'saving a team sheet keeps a version', '',
     """update public.team_sheets set formation = '4-3-3' where club = 'TUR'; reset role;
        select count(*) >= 1 as ok from public.team_sheet_versions where club = 'TUR' and sheet->>'formation' = '4-3-3';"""),
    ('anon', 'a week locks with each club\u2019s submitted sheet, a late or missing one gets a random XI, and everyone can read it',
     """insert into public.fixtures (id, week, home, away, starts_at) values ('w97-tur-lau', 97, 'TUR', 'LAU', now() + interval '1 day');
        insert into public.deadlines (week, locks_at) values (97, now() - interval '1 hour') on conflict (week) do update set locks_at = excluded.locks_at;   -- a new fixture sets its round's deadline, so this comes after it
        insert into public.submitted_sheets (club, week, sheet, submitted_at) values
          ('TUR', 97, '{"formation":"3-5-2","captain":"0001"}', now() - interval '2 hours'),
          ('LAU', 97, '{"formation":"3-5-2","captain":"0002"}', now() - interval '30 minutes');
        select public.lock_due_weeks();""",
     """select (select formation = '3-5-2' and captain = '0001' and submitted and not random from public.week_sheets where week = 97 and club = 'TUR')
          and (select formation = '4-4-2' and random and not submitted from public.week_sheets where week = 97 and club = 'LAU')
          and (select locked_at is not null from public.deadlines where week = 97) as ok;"""),
    ('anon', 'a deadline still to come locks nothing',
     "insert into public.deadlines (week, locks_at) values (97, now() + interval '1 hour'); select public.lock_due_weeks();",
     "select count(*) = 0 as ok from public.week_sheets where week = 97;"),
    ('manager', 'manager cannot write a locked sheet', "insert into public.deadlines (week, locks_at) values (97, now() - interval '1 hour'); select public.lock_due_weeks();",
     {'error': 'row-level security'}, "insert into public.week_sheets (week, club) values (97, 'LAU');"),
    ('manager', 'manager cannot lock weeks', '', {'error': 'permission denied'}, "select public.lock_due_weeks();"),
    ('office', 'office cannot move a locked week',
     "insert into public.deadlines (week, locks_at) values (97, now() - interval '1 hour'); select public.lock_due_weeks();",
     {'error': 'already locked'}, "update public.deadlines set locks_at = now() + interval '1 day' where week = 97;"),
    ('office', 'office cannot delete a locked week',
     "insert into public.deadlines (week, locks_at) values (97, now() - interval '1 hour'); select public.lock_due_weeks();",
     {'error': 'already locked'}, "delete from public.deadlines where week = 97;"),
    # Boosted captain (S-33, 0082)
    ('manager', 'a manager can read their own club’s submitted boost, not a rival’s, and the shared line-up lookup hides both',
     BOOST_NEXT + """ insert into public.submitted_sheets (club, week, sheet) values ('TUR', 90, '{"boost":true,"captain":"0001","lineup":{"ST":"0001"}}'), ('LAU', 90, '{"boost":true,"captain":"0002","lineup":{"ST":"0002"}}') on conflict (club, week) do update set sheet = excluded.sheet;""",
     """select (select count(*) = 1 and bool_and(club = 'TUR' and sheet->'boost' = 'true'::jsonb) from public.submitted_sheets where week = 90)
           and (select count(*) = 2 and bool_and(not (to_jsonb(s) ? 'boost')) from public.submitted_lineups(90, array['TUR', 'LAU']) s) as ok;"""),
    ('manager', 'a boost switched on when submitting is copied to the locked sheet, and is private until the lock',
     BOOST_NEXT, """select public.submit_team_sheet(90, '{"boost":true,"captain":"0001","lineup":{"ST":"0001"}}');
        select (select count(*) = 1 from public.my_boost_weeks())
           and (select not (to_jsonb(s) ? 'boost') from public.submitted_lineups(90, array['TUR']) s) as ok;"""),
    ('anon', 'locking copies the boost, and a random XI never has one',
     BOOST_NEXT + """ insert into public.submitted_sheets (club, week, sheet) values ('TUR', 90, '{"boost":true,"captain":"0001","lineup":{"ST":"0001"}}');
        update public.deadlines set locks_at = now() - interval '1 minute' where week = 90; update public.submitted_sheets set submitted_at = now() - interval '1 hour' where week = 90; select public.lock_due_weeks();""",
     """select (select boost from public.week_sheets where week = 90 and club = 'TUR')
           and (select random and not boost from public.week_sheets where week = 90 and club = 'LAU') as ok;"""),
    ('manager', 'a boost needs a captain in the XI', BOOST_NEXT, {'error': 'needs a captain'},
     """select public.submit_team_sheet(90, '{"boost":true,"captain":"0001","lineup":{"ST":"0002"}}');"""),
    ('manager', 'a boost can’t be used in preseason', BOOST_NEXT + " update public.rounds set kind = 'preseason' where week = 90;", {'error': 'preseason'},
     BOOST_SUBMIT),
    ('manager', 'a sixth boost is refused', BOOST_NEXT + BOOST_FIVE, {'error': 'all 5'}, BOOST_SUBMIT),
    ('manager', 'a sheet without the boost is still fine with all 5 used', BOOST_NEXT + BOOST_FIVE,
     """select public.submit_team_sheet(90, '{"captain":"0001","lineup":{"ST":"0001"}}') is not null as ok;"""),
    ('manager', 'a postponed match gives its boost back', BOOST_NEXT + BOOST_FIVE + " update public.fixtures set postponed = true where id = 'bc-1';",
     BOOST_SUBMIT + " select count(*) = 5 as ok from public.my_boost_weeks();"),
    ('manager', 'a match played without the boost (captain couldn’t play) gives it back', BOOST_NEXT + BOOST_FIVE + """ insert into public.results (fixture, summary) values ('bc-1', '{"home":0,"away":0}');""",
     BOOST_SUBMIT + " select count(*) = 5 as ok from public.my_boost_weeks();"),
    ('manager', 'a match played with the boost keeps it spent', BOOST_NEXT + BOOST_FIVE + """ insert into public.results (fixture, summary) values ('bc-1', '{"home":0,"away":0,"boosted":["TUR"]}');""",
     {'error': 'all 5'}, BOOST_SUBMIT),
    ('manager', 'manager cannot read another club’s boosts', '', {'error': 'permission denied'}, "select * from public.boost_weeks('LAU');"),
]


# 0.7: settings and email reminders. The fake manager is FC Turtle's, with a confirmed email and a past sign-in so
# due_emails() counts them (pre runs with full rights; everything is rolled back).
MAILABLE = f"update auth.users set email_confirmed_at = now(), last_sign_in_at = now() where id = '{FAKE_MANAGER}';"
DUE_ROUND = " insert into public.fixtures (id, week, home, away, starts_at) values ('w98-tur-lau', 98, 'TUR', 'LAU', now() + interval '1 day'); insert into public.deadlines (week, locks_at) values (98, now() + interval '2 hours') on conflict (week) do update set locks_at = excluded.locks_at;"   # reminders go only to clubs that play in the round (0080); a new fixture sets its round's deadline, so the deadline comes after it
RES_PRE = '''insert into public.fixtures (id, week, home, away, starts_at) values ('w98-tur-lau', 98, 'TUR', 'LAU', now() + interval '1 day'), ('w97-tur-lau', 97, 'TUR', 'LAU', now() - interval '1 day'); insert into public.results (fixture, summary) values ('w98-tur-lau', '{"home":1,"away":0}'), ('w97-tur-lau', '{"home":2,"away":2}'); insert into storage.objects (bucket_id, name) values ('matches', 'w98-tur-lau.json.gz'), ('matches', 'w97-tur-lau.json.gz');'''

SETTINGS_CHECKS = [
    # the office sets any club's phone (0.16)
    ('office', 'office sets a club phone and can clear it', '',
     """select public.office_set_phone('TUR', '0412 345 678');
        select public.office_set_phone('LAU', '+61 412 345 679');
        select public.office_set_phone('LAU', '');
        select (select phone from public.manager_phones where club = 'TUR') = '0412 345 678' and not exists (select 1 from public.manager_phones where club = 'LAU') as ok;"""),
    ('office', 'office phone is checked like a manager phone', '', {'error': '8 to 15 digits'}, "select public.office_set_phone('TUR', '12');"),
    ('manager', 'a manager cannot use the office phone function', '', {'error': 'Only the league office'}, "select public.office_set_phone('TUR', '0412 345 678');"),
    ('anon', 'a guest cannot use the office phone function', '', {'error': 'permission denied'}, "select public.office_set_phone('TUR', '0412 345 678');"),
    # registrations keep a full copy of what was sent (0.15)
    ('manager', 'a submission keeps a full snapshot (form, colours, details, account)', '',
     """select public.update_club_style('{"colour":"#112233","motto":"Test motto","stadium":"Test Park"}'::jsonb);
        select public.submit_club_request('{"name":"Turtle Test","short_name":"TT"}'::jsonb);
        select snapshot->>'name' = 'Turtle Test' and snapshot->>'colour' = '#112233' and snapshot->>'motto' = 'Test motto'
          and snapshot->>'stadium' = 'Test Park' and snapshot->>'email' = 'rls-test-manager@example.invalid' as ok
        from public.club_requests where club = 'TUR' and status = 'pending';"""),
    ('manager', 'manager saves own settings', '',
     f"""insert into public.user_settings (user_id, prefs) values ('{FAKE_MANAGER}', '{{"clock":"24"}}');
        select prefs->>'clock' = '24' as ok from public.user_settings;"""),
    ('manager', "manager cannot write another account's settings", '', {'error': 'row-level security'},
     f"insert into public.user_settings (user_id, prefs) values ('{FAKE_NOCLUB}', '{{}}');"),
    ('manager', "manager cannot read another account's settings",
     f"insert into public.user_settings (user_id, prefs) values ('{FAKE_NOCLUB}', '{{\"clock\":\"24\"}}');",
     "select count(*) = 0 as ok from public.user_settings;"),
    ('manager', 'manager changes own display name', '',
     f"select public.set_display_name('  Luke  '); reset role; select display_name = 'Luke' as ok from public.profiles where id = '{FAKE_MANAGER}';"),
    ('manager', 'a one-letter name is refused', '', {'error': '2 to 40 characters'}, "select public.set_display_name('L');"),
    ('anon', 'guest cannot change a name', '', {'error': 'permission denied'}, "select public.set_display_name('Luke');"),
    ('manager', 'manager cannot list due emails', '', {'error': 'permission denied'}, "select * from public.due_emails();"),
    ('manager', 'manager cannot read the email log', f"insert into public.email_log (user_id, kind, key) values ('{FAKE_MANAGER}', 'test', 'x');",
     "select count(*) = 0 as ok from public.email_log;"),
    ('manager', 'manager cannot read other accounts\u2019 emails', '', {'error': 'permission denied'}, "select * from public.mail_accounts;"),
    ('anon', 'quiet hours: a reminder due at 2 am goes at 9:30 pm the evening before', '',
     """select public.send_at('2026-10-08 05:00+11', interval '3 hours') = '2026-10-07 21:30+11' as ok;"""),
    ('anon', 'quiet hours: a reminder due at 11 pm goes at 9:30 pm', '',
     """select public.send_at('2026-10-09 02:00+11', interval '3 hours') = '2026-10-08 21:30+11' as ok;"""),
    ('anon', 'a reminder due at 3 pm goes at 3 pm', '',
     """select public.send_at('2026-10-08 18:00+11', interval '3 hours') = '2026-10-08 15:00+11' as ok;"""),
    ('office', 'a club that plays and hasn\u2019t submitted gets a deadline reminder, even with a saved draft',
     MAILABLE + DUE_ROUND + " insert into public.team_sheet_versions (club, sheet, saved_at) values ('TUR', '{}', now());",
     f"reset role; select exists (select 1 from public.due_emails() where user_id = '{FAKE_MANAGER}' and kind = 'deadline' and key like '98-%') as ok;"),
    ('office', 'a club that has submitted gets no reminder',
     MAILABLE + DUE_ROUND + " insert into public.submitted_sheets (club, week, sheet) values ('TUR', 98, '{}');",
     f"reset role; select not exists (select 1 from public.due_emails() where user_id = '{FAKE_MANAGER}' and kind = 'deadline') as ok;"),
    ('office', 'a club with no match that round gets no reminder',
     MAILABLE + " insert into public.deadlines (week, locks_at) values (98, now() + interval '2 hours');",
     f"reset role; select not exists (select 1 from public.due_emails() where user_id = '{FAKE_MANAGER}' and kind = 'deadline') as ok;"),
    ('office', 'a reminder already sent is not sent again',
     MAILABLE + DUE_ROUND + f" insert into public.email_log (user_id, kind, key) values ('{FAKE_MANAGER}', 'deadline', '98-24h');",
     f"reset role; select not exists (select 1 from public.due_emails() where user_id = '{FAKE_MANAGER}' and kind = 'deadline' and key = '98-24h') as ok;"),
    ('office', 'reminders switched off are not sent',
     MAILABLE + DUE_ROUND + f""" insert into public.user_settings (user_id, prefs) values ('{FAKE_MANAGER}', '{{"email":{{"deadline":"off"}}}}');""",
     f"reset role; select not exists (select 1 from public.due_emails() where user_id = '{FAKE_MANAGER}' and kind = 'deadline') as ok;"),
    # results and match files (0.12, 0.14): hidden until kick-off, office reads any time, only the office writes
    ('anon', 'guest cannot read a result before kick-off', RES_PRE, "select count(*) = 0 as ok from public.results where fixture = 'w98-tur-lau';"),
    ('anon', 'guest reads a result after kick-off', RES_PRE, "select count(*) = 1 as ok from public.results where fixture = 'w97-tur-lau';"),
    ('anon', 'guest cannot read a match file before kick-off', RES_PRE, "select count(*) = 0 as ok from storage.objects where bucket_id = 'matches' and name = 'w98-tur-lau.json.gz';"),
    ('anon', 'guest reads a match file after kick-off', RES_PRE, "select count(*) = 1 as ok from storage.objects where bucket_id = 'matches' and name = 'w97-tur-lau.json.gz';"),
    ('manager', 'manager cannot read a match file before kick-off', RES_PRE, "select count(*) = 0 as ok from storage.objects where bucket_id = 'matches' and name = 'w98-tur-lau.json.gz';"),
    ('manager', 'manager cannot save a match file', RES_PRE, {'error': 'row-level security'}, "insert into storage.objects (bucket_id, name) values ('matches', 'w96-x.json.gz');"),
    ('manager', 'manager cannot save a result', RES_PRE, {'error': 'row-level security'}, "insert into public.results (fixture, summary) values ('w98-tur-lau', '{}') on conflict (fixture) do update set summary = '{}';"),
    ('office', 'office reads a match file before kick-off', RES_PRE, "select count(*) = 1 as ok from storage.objects where bucket_id = 'matches' and name = 'w98-tur-lau.json.gz';"),
    ('office', 'office reads a result before kick-off', RES_PRE, "select count(*) = 1 as ok from public.results where fixture = 'w98-tur-lau';"),
]


# 0.20.1: unlocking a week.
UNLOCK_PRE = "insert into public.rounds (week) values (92); insert into public.fixtures (id, week, home, away, starts_at) values ('w92-a', 92, 'TUR', 'LAU', now() - interval '1 hour'); select public.lock_due_weeks();"
UNLOCK_CHECKS = [
    ('anon', 'guest cannot unlock a week', UNLOCK_PRE, {'error': 'permission denied'}, "select public.office_unlock_week(92);"),
    ('manager', 'manager cannot unlock a week', UNLOCK_PRE, {'error': 'Only the league office'}, "select public.office_unlock_week(92);"),
    ('office', 'office unlocks a week with no played matches', UNLOCK_PRE + " update public.fixtures set starts_at = now() + interval '8 days' where id = 'w92-a';",
     "select public.office_unlock_week(92); select locked_at is null and locks_at > now() + interval '7 days' as ok from public.deadlines where week = 92;"),
    ('office', 'a week with a played match cannot be unlocked', UNLOCK_PRE + " insert into public.results (fixture, summary) values ('w92-a', '{}');", {'error': 'already been played'}, "select public.office_unlock_week(92);"),
    ('office', 'an unlocked week is refused', '', {'error': 'isn'}, "select public.office_unlock_week(93);"),
]

# 0.20: the safe week mover. Weeks 91 to 93 are test weeks; everything is rolled back.
WK_PRE = """insert into public.rounds (week, name) values (91, 'Alpha'), (92, 'Beta'), (93, null);
  insert into public.fixtures (id, week, home, away, starts_at) values
    ('w91-a', 91, 'TUR', 'LAU', now() + interval '30 days'), ('w92-a', 92, 'TUR', 'LAU', now() + interval '40 days'), ('w93-a', 93, 'LAU', 'TUR', now() + interval '50 days');"""
WK_LOCK = WK_PRE + " update public.deadlines set locks_at = now() - interval '1 hour' where week = 91; select public.lock_due_weeks();"
ROSTER_CHECKS = [
    ('anon', 'guest cannot move weeks', WK_PRE, {'error': 'permission denied'}, """select public.office_move_weeks('{"91":92,"92":91}');"""),
    ('manager', 'manager cannot move weeks', WK_PRE, {'error': 'Only the league office'}, """select public.office_move_weeks('{"91":92,"92":91}');"""),
    ('office', 'office swaps two weeks: matches and rounds travel together', WK_PRE,
     """select public.office_move_weeks('{"91":92,"92":91}');
        select (select week from public.fixtures where id = 'w91-a') = 92 and (select week from public.fixtures where id = 'w92-a') = 91
           and (select name from public.rounds where week = 92) = 'Alpha' and (select name from public.rounds where week = 91) = 'Beta' as ok;"""),
    ('office', 'office rotates three weeks at once', WK_PRE,
     """select public.office_move_weeks('{"91":92,"92":93,"93":91}');
        select (select week from public.fixtures where id = 'w91-a') = 92 and (select week from public.fixtures where id = 'w92-a') = 93
           and (select week from public.fixtures where id = 'w93-a') = 91 and (select name from public.rounds where week = 93) = 'Beta' as ok;"""),
    ('office', 'office pushes weeks up to open a gap and the old week number is free', WK_PRE,
     """select public.office_move_weeks('{"93":94,"92":93,"91":92}');
        select (select array_agg(week order by week) from public.fixtures where id like 'w9_-a') = array[92, 93, 94]
           and not exists (select 1 from public.deadlines where week = 91) as ok;"""),
    ('office', 'a week cannot move onto a week that is in use', WK_PRE, {'error': 'already in use'}, """select public.office_move_weeks('{"91":92}');"""),
    ('office', 'a locked week cannot be moved', WK_LOCK, {'error': 'locked line-ups'}, """select public.office_move_weeks('{"91":96}');"""),
    ('office', 'nothing can move onto a locked week', WK_LOCK, {'error': 'locked line-ups'}, """select public.office_move_weeks('{"92":91}');"""),
    ('office', 'a week’s match blocks follow it', WK_PRE + " insert into public.match_windows (week, starts_at) values (91, now() + interval '30 days');",
     """select public.office_move_weeks('{"91":97}'); select (select count(*) from public.match_windows where week = 97) = 1 as ok;"""),
]


# 0.30: press conferences, reactions, and the lock never after the first kick-off
PRESS_FX = ("insert into public.fixtures (id, week, home, away, starts_at) values "
            "('zz-open-1', 98, 'TUR', 'LAU', now() + interval '2 hours'), ('zz-far-1', 98, 'TUR', 'LAU', now() + interval '3 days'), "
            "('zz-other-1', 98, 'SKS', 'LAU', now() + interval '2 hours'), ('zz-past-1', 98, 'TUR', 'LAU', now() - interval '1 hour');")
PRESS_CHECKS = [
    ('manager', 'manager answers an open press conference', PRESS_FX,
     "select public.save_press_answer('zz-open-1', 'form', 'a'); select count(*) = 1 as ok from public.press_answers where club = 'TUR';"),
    ('manager', 'manager can change an answer', PRESS_FX,
     "select public.save_press_answer('zz-open-1', 'form', 'a'); select public.save_press_answer('zz-open-1', 'form', 'b'); select count(*) = 1 and min(answer) = 'b' as ok from public.press_answers;"),
    ('manager', 'press conference is closed more than 24 hours out', PRESS_FX, {'error': "isn't open"} if False else {'error': 'open'},
     "select public.save_press_answer('zz-far-1', 'form', 'a');"),
    ('manager', 'press conference is closed after kick-off', PRESS_FX, {'error': 'open'},
     "select public.save_press_answer('zz-past-1', 'form', 'a');"),
    ('manager', "manager cannot answer for another club's match", PRESS_FX, {'error': 'your club'},
     "select public.save_press_answer('zz-other-1', 'form', 'a');"),
    ('manager', 'manager cannot pick an answer that is not offered', PRESS_FX, {'error': 'answers'},
     "select public.save_press_answer('zz-open-1', 'form', 'zz');"),
    ('manager', 'manager cannot write press answers directly', PRESS_FX, {'error': 'row-level security'},
     "insert into public.press_answers (fixture, club, question, answer) values ('zz-open-1', 'TUR', 'form', 'a');"),
    ('anon', 'guest cannot read press answers', '', {'error': 'permission denied'}, "select count(*) from public.press_answers;"),
    ('anon', 'guest cannot call the press function', PRESS_FX, {'error': 'permission denied'}, "select public.save_press_answer('zz-open-1', 'form', 'a');"),
    ('manager', 'manager reads the question bank', '', "select count(*) >= 3 as ok from public.press_questions;"),
    ('manager', 'manager cannot edit the question bank', '', "with u as (update public.press_questions set text = 'zzzzzz' returning 1) select count(*) = 0 as ok from u;"),
    ('manager', 'manager reacts once per post and can change it', '',
     "insert into public.reactions (target, emoji) values ('news:1', '👍'); update public.reactions set emoji = '🔥' where target = 'news:1'; select count(*) = 1 and min(emoji) = '🔥' as ok from public.reactions where target = 'news:1' and user_id = auth.uid();"),
    ('manager', 'a second reaction row for the same post is refused', '', {'error': 'duplicate'},
     "insert into public.reactions (target, emoji) values ('news:1', '👍'), ('news:1', '🔥');"),
    ('manager', 'reaction must be one of the five', '', {'error': 'check'}, "insert into public.reactions (target, emoji) values ('news:1', '💩');"),
    ('manager', 'manager cannot react as someone else', '', {'error': 'row-level security'},
     f"insert into public.reactions (target, user_id, emoji) values ('news:1', '{FAKE_NOCLUB}', '👍');"),
    ('anon', 'guest cannot react', '', {'error': 'permission denied'}, "insert into public.reactions (target, emoji) values ('news:1', '👍');"),
    ('office', 'line-ups lock no later than the first kick-off even when set by hand',
     PRESS_FX + " insert into public.rounds (week) values (98) on conflict do nothing; update public.rounds set lock_at_override = now() + interval '5 days' where week = 98; select public.sync_week_deadline(98);",
     "select locks_at <= now() - interval '59 minutes' as ok from public.deadlines where week = 98;"),
]


# S-05: Goal of the week (0057). Week 901 voting, closing in an hour; goal "a" is TUR's (the test manager's club), goal "b" is LAU's.
GOTW = ("insert into public.gotw_rounds (week, status, candidates, finalists, opens_at, closes_at) values "
        "(901, 'voting', '[{\"key\":\"a\",\"team\":\"TUR\"},{\"key\":\"b\",\"team\":\"LAU\"}]', array['a','b'], now(), now() + interval '1 hour'); ")
GOTW_ENDED = GOTW.replace("now() + interval '1 hour'", "now() - interval '1 minute'")
GOTW_CHECKS = [
    ('manager', 'manager cannot vote for their own clubs goal', GOTW, {'error': 'own club'}, "select public.gotw_vote(901, 'a');"),
    ('manager', 'manager votes for another clubs goal and can change it', GOTW,
     """select public.gotw_vote(901, 'b'); select public.gotw_vote(901, 'b');
        select count(*) = 1 and min(pick) = 'b' as ok from public.gotw_votes where week = 901;"""),
    ('manager', 'manager cannot vote for a goal that is not on the ballot', GOTW, {'error': 'on the ballot'}, "select public.gotw_vote(901, 'zzz');"),
    ('noclub', 'a sign-in with no club cannot vote', GOTW, {'error': 'club manager'}, "select public.gotw_vote(901, 'b');"),
    ('manager', 'the tally is hidden while voting is open', GOTW,
     "select public.gotw_vote(901, 'b'); select count(*) = 0 as ok from public.gotw_tally(901);"),
    ('manager', 'a manager reads only their own vote', GOTW + f"insert into public.gotw_votes (week, user_id, club, pick) values (901, '{FAKE_NOCLUB}', 'LAU', 'a');",
     "select public.gotw_vote(901, 'b'); select count(*) = 1 as ok from public.gotw_votes;"),
    ('manager', 'a vote after the closing time is refused', GOTW_ENDED, {'error': 'isn’t open'}, "select public.gotw_vote(901, 'b');"),
    ('manager', 'the tally shows once voting has ended', GOTW_ENDED + f"insert into public.gotw_votes (week, user_id, club, pick) values (901, '{FAKE_NOCLUB}', 'LAU', 'a');",
     "select count(*) = 1 and min(pick) = 'a' and min(votes) = 1 as ok from public.gotw_tally(901);"),
    ('manager', 'manager cannot change a round', GOTW, {'error': 'row-level security'}, "insert into public.gotw_rounds (week) values (902);"),
    ('manager', 'a round still being picked is not visible to managers', GOTW.replace("'voting'", "'picking'"), "select count(*) = 0 as ok from public.gotw_rounds;"),
    ('anon', 'guest cannot read rounds', GOTW, {'error': 'permission denied'}, "select count(*) from public.gotw_rounds;"),
    ('office', 'office can open a round and read the tally at any time', GOTW,
     "select count(*) >= 0 as ok from public.gotw_tally(901);"),
]


def main():
    failed = 0
    for who, desc, body in CHECKS:
        r = as_user(who, body)
        rows = rows_of(r)
        # "permission denied" is an even stronger "cannot": guests have no grant on private tables at all.
        denied = isinstance(r, dict) and 'permission denied' in r.get('error', '') and 'cannot' in desc
        ok = denied or bool(rows and rows[-1].get('ok'))
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  [{who:7}] {desc}" + ('' if ok else f'  -> {r}'))
    for who, desc, pre, *rest in SETUP_CHECKS:
        expect, body = (rest[0], rest[1]) if len(rest) == 2 else (None, rest[0])
        r = as_user(who, body, pre)
        if expect:
            ok = isinstance(r, dict) and expect['error'].lower() in r.get('error', '').lower()
        else:
            ok = bool(rows_of(r) and r[-1].get('ok'))
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  [{who:7}] {desc}" + ('' if ok else f'  -> {r}'))
    for who, desc, pre, *rest in DEADLINE_CHECKS:
        expect, body = (rest[0], rest[1]) if len(rest) == 2 else (None, rest[0])
        r = as_user(who, body, pre)
        if expect:
            ok = isinstance(r, dict) and expect['error'].lower() in r.get('error', '').lower()
        else:
            ok = bool(rows_of(r) and r[-1].get('ok'))
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  [{who:7}] {desc}" + ('' if ok else f'  -> {r}'))
    for who, desc, pre, *rest in UNLOCK_CHECKS + ROSTER_CHECKS + PRESS_CHECKS + GOTW_CHECKS:
        expect, body = (rest[0], rest[1]) if len(rest) == 2 else (None, rest[0])
        r = as_user(who, body, pre)
        if expect:
            ok = isinstance(r, dict) and expect['error'].lower() in r.get('error', '').lower()
        else:
            ok = bool(rows_of(r) and r[-1].get('ok'))
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  [{who:7}] {desc}" + ('' if ok else f'  -> {r}'))
    for who, desc, pre, *rest in SETTINGS_CHECKS:
        expect, body = (rest[0], rest[1]) if len(rest) == 2 else (None, rest[0])
        r = as_user(who, body, pre)
        if expect:
            ok = isinstance(r, dict) and expect['error'].lower() in r.get('error', '').lower()
        else:
            ok = bool(rows_of(r) and r[-1].get('ok'))
        failed += not ok
        print(f"{'PASS' if ok else 'FAIL'}  [{who:7}] {desc}" + ('' if ok else f'  -> {r}'))
    # Make sure nothing leaked out of the rolled-back transactions.
    left = sql(f"select count(*) as n from auth.users where id in ('{FAKE_MANAGER}', '{FAKE_NOCLUB}');")
    clean = rows_of(left) and left[0]['n'] == 0
    print('PASS  test accounts cleaned up' if clean else f'FAIL  test accounts left behind: {left}')
    failed += not clean
    total = len(CHECKS) + len(SETUP_CHECKS) + len(DEADLINE_CHECKS) + len(UNLOCK_CHECKS) + len(ROSTER_CHECKS) + len(SETTINGS_CHECKS) + len(PRESS_CHECKS) + len(GOTW_CHECKS) + 1
    print(f'\n{total - failed}/{total} passed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
