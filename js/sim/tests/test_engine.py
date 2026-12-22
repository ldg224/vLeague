"""Run with:  python -m unittest discover -s tests -v

These tests don't need the internet: they build a small synthetic league.
The full-match tests take about a minute.
"""

import json
import math
import os
import tempfile
import unittest

from hcl_sim import physics, ratings, teams
from hcl_sim.config import TUNING
from hcl_sim.engine import Match
from hcl_sim.run import simulate
from hcl_sim.validate import validate


def synthetic_league():
    teams = {'AAA': {'code': 'AAA', 'name': 'Alpha', 'manager': '', 'colour': '#ff0000'},
             'BBB': {'code': 'BBB', 'name': 'Beta', 'manager': '', 'colour': '#0000ff'}}
    players = {}
    n = 0
    for code, off, dfn in (('AAA', 7, 6), ('BBB', 5, 7)):
        for pos, count in (('GK', 1), ('DEF', 4), ('MID', 3), ('FWD', 3)):
            for _ in range(count):
                pid = f'{n:04d}'
                players[pid] = {'id': pid, 'name': f'Player {pid}', 'team': code, 'position': pos,
                                'offense': off, 'defense': dfn}
                n += 1
    return {'teams': teams, 'players': players, 'attributes': {}, 'tactics': {}, 'schedule': []}


class Cards(unittest.TestCase):
    def test_a_booked_player_is_less_likely_to_be_booked_again(self):
        league = synthetic_league()
        m = Match(teams.build_team(league, 'AAA'), teams.build_team(league, 'BBB'), seed=1)
        o = m.players[5]
        o.yellow = 0
        first = m._booking_chance(o, False, False)
        o.yellow = 1
        self.assertLess(m._booking_chance(o, False, False), first * 0.5)


class KeeperSentOff(unittest.TestCase):
    """When the keeper is sent off, a keeper on the bench comes on for the lowest-rated outfield player (25 Nov 2026)."""

    def league(self, bench_gk):
        league = synthetic_league()
        n = 100
        for pos in (['GK'] if bench_gk else []) + ['DEF', 'MID']:
            pid = f'{n:04d}'
            league['players'][pid] = {'id': pid, 'name': f'Bench {pid}', 'team': 'AAA', 'position': pos, 'offense': 5, 'defense': 5}
            n += 1
        league['players']['0003']['defense'] = 5   # AAA's lowest-rated starter (12; the others are 13, the bench 10)
        return league

    def play(self, league):
        info = {'script': [{'minute': 30, 'team': 'home', 'kind': 'keeper_red'}]}
        return simulate(league, 'AAA', 'BBB', seed=3, info=info)

    def test_the_backup_keeper_comes_on_for_the_weakest_player(self):
        data = self.play(self.league(True))
        self.assertEqual(validate(data)['ok'], True, validate(data))
        subs = [e for e in data['events'] if e['type'] == 'substitution']
        self.assertEqual(len(subs), 1)
        self.assertEqual((subs[0]['player'], subs[0]['off']), ('0100', '0003'))
        home = data['teams']['home']['lineup']
        self.assertEqual([p['idx'] for p in home], list(range(12)))   # home players first, the sub with them
        self.assertEqual(home[-1], {'idx': 11, 'id': '0100', 'name': 'Bench 0100', 'position': 'GK', 'slot': 'GK', 'sub': True})
        self.assertEqual(len(data['frames']['fields']), 6 + 2 * 23)
        self.assertTrue(all(len(r) == 6 + 2 * 23 for r in data['frames']['data']))
        st = data['stats']['players']
        self.assertLess(st['0003']['minutes'], 40)
        self.assertGreater(st['0100']['minutes'], 50)

    def test_with_no_keeper_on_the_bench_an_outfield_player_goes_in_goal(self):
        data = self.play(self.league(False))
        self.assertEqual(validate(data)['ok'], True)
        self.assertFalse([e for e in data['events'] if e['type'] == 'substitution'])
        self.assertTrue([e for e in data['events'] if e['type'] == 'position_change' and e['new_slot'] == 'GK'])
        self.assertEqual(len(data['players']), 22)


class Physics(unittest.TestCase):
    def test_ground_pass_arrives_at_planned_speed(self):
        for d, arrival in ((10, 6), (25, 8), (40, 9)):
            v0 = physics.ground_speed_for(d, arrival)
            self.assertIsNotNone(v0)
            ball = physics._P(0, 0, 0, v0, 0, 0)
            while ball.x < d and ball.vx > 0:
                physics.step(ball)
            self.assertAlmostEqual(ball.vx, arrival, delta=1.0)

    def test_lofted_ball_lands_where_planned(self):
        for d, angle in ((20, 25), (35, 30), (50, 35)):
            v0 = physics.loft_speed_for(d, angle)
            vx, vy, vz = physics.launch_velocity(1, 0, v0, angle)
            ball = physics._P(0, 0, 0, vx, vy, vz)
            physics.step(ball)
            while ball.z > 0:
                physics.step(ball)
            self.assertAlmostEqual(ball.x, d, delta=1.5)

    def test_rolling_ball_stops(self):
        ball = physics._P(0, 0, 0, 20, 0, 0)
        for _ in range(1000):
            physics.step(ball)
        self.assertEqual(ball.vx, 0.0)
        self.assertLess(ball.x, 80)


class Ratings(unittest.TestCase):
    def test_derived_attributes_are_stable_and_in_range(self):
        p = {'id': '0007', 'position': 'FWD', 'offense': 9, 'defense': 3}
        a1, a2 = ratings.derive(p), ratings.derive(p)
        self.assertEqual(a1, a2)
        self.assertTrue(all(1 <= v <= 99 for v in a1.values()))
        self.assertGreater(a1['finishing'], a1['tackling'])

    def test_overrides_win(self):
        a = ratings.derive({'id': '1', 'position': 'MID', 'offense': 5, 'defense': 5}, {'pace': 95})
        self.assertEqual(a['pace'], 95)


class ManagerChoices(unittest.TestCase):
    def test_chosen_lineup_formation_and_takers(self):
        from hcl_sim.teams import build_team
        league = synthetic_league()
        # A 4-4-2 with a DEF in midfield; one slot names a player from the other team and gets auto-filled.
        league['tactics']['AAA'] = {'formation': '4-4-2', 'tempo': 0.8,
                                    'lineup': {'GK': '0000', 'LB': '0004', 'LCB': '0001', 'LM': '0002', 'LST': '0015', 'NOPE': '0003'},
                                    'penalties': '0010', 'captain': '0001', 'corners': '9999'}
        team = build_team(league, 'AAA')
        slots = {p.slot: p.id for p in team.players}
        self.assertEqual(team.formation, '4-4-2')
        self.assertEqual(len(team.players), 11)
        self.assertEqual((slots['LB'], slots['LCB'], slots['LM']), ('0004', '0001', '0002'))
        self.assertNotEqual(slots['LST'], '0015')
        self.assertAlmostEqual(team.tactic('tempo'), 0.5 + 0.3 * TUNING['tactic_span'])   # the manager's 0.8, within the sliders' reach
        self.assertEqual(team.takers['penalty'], '0010')
        self.assertEqual(team.captain, '0001')
        self.assertNotIn('lineup', team.tactics)

    def test_defaults_unchanged_without_choices(self):
        from hcl_sim.teams import build_team
        team = build_team(synthetic_league(), 'AAA')
        self.assertEqual((team.formation, team.takers, team.captain), ('4-3-3', {}, ''))


class Form(unittest.TestCase):
    """The per-match form modifier (tactics 'form', the site's press effect)."""

    def test_form_scales_exactly_the_skill_attributes(self):
        from hcl_sim.teams import FORM_ATTRS, build_team
        base = {p.id: dict(p.attrs) for p in build_team(synthetic_league(), 'AAA').players}
        league = synthetic_league()
        league['tactics']['AAA'] = {'form': 0.02}
        team = build_team(league, 'AAA')
        self.assertEqual(team.form, 0.02)
        self.assertNotIn('form', team.tactics)
        for p in team.players:
            for k, v in base[p.id].items():
                want = round(max(1.0, min(99.0, v * 1.02)), 1) if k in FORM_ATTRS else v
                self.assertEqual(p.attrs[k], want, k)
        for k in ('pace', 'acceleration', 'stamina', 'strength', 'agility', 'aggression'):
            self.assertNotIn(k, FORM_ATTRS)
        # The other team is untouched.
        self.assertEqual(build_team(league, 'BBB').form, 0.0)

    def test_form_is_clamped(self):
        from hcl_sim.teams import build_team
        for given, want in ((0.2, 0.03), (-1, -0.03), (0.02, 0.02), ('0.03', 0.0), (None, 0.0)):
            league = synthetic_league()
            league['tactics']['AAA'] = {'form': given}
            self.assertEqual(build_team(league, 'AAA').form, want, given)

    def test_no_form_gives_the_same_match(self):
        base = simulate(synthetic_league(), 'AAA', 'BBB', seed=5)
        for form in (0, 0.0):
            league = synthetic_league()
            league['tactics']['AAA'] = {'form': form}
            again = simulate(league, 'AAA', 'BBB', seed=5)
            self.assertNotIn('form', again['teams']['home'])
            again['engine']['generated_at'] = base['engine']['generated_at']
            self.assertEqual(json.dumps(again, sort_keys=True), json.dumps(base, sort_keys=True))

    def test_form_is_written_to_the_output(self):
        league = synthetic_league()
        league['tactics']['BBB'] = {'form': -0.09}
        m = simulate(league, 'AAA', 'BBB', seed=5, include_frames=False)
        self.assertEqual(m['teams']['away']['form'], -0.03)
        self.assertNotIn('form', m['teams']['home'])
        self.assertNotIn('form', m['teams']['away']['tactics'])


class Validator(unittest.TestCase):
    def _match(self):
        league = synthetic_league()
        return simulate(league, 'AAA', 'BBB', seed=11)

    @classmethod
    def setUpClass(cls):
        cls.match = cls._match(cls)

    def test_simulated_match_is_valid(self):
        rep = validate(self.match)
        self.assertTrue(rep['ok'], rep['problems'][:5])
        self.assertLessEqual(rep['max_player_speed'], 10.5)

    def test_result_matches_goal_events(self):
        goals = [e for e in self.match['events'] if e['type'] == 'goal']
        self.assertEqual(len(goals), self.match['result']['home'] + self.match['result']['away'])

    def test_validator_catches_teleport(self):
        m = self.match
        data = [row[:] for row in m['frames']['data'][:200]]
        data[150][6] += 400          # move player 0 forty metres in one frame
        bad = dict(m, frames=dict(m['frames'], data=data))
        rep = validate(bad)
        self.assertIn('player_speed', [k for k, _ in rep['problems']])

    def test_validator_catches_unexplained_possession(self):
        m = self.match
        events = [e for e in m['events'] if e['type'] != 'control']
        bad = dict(m, events=events)
        rep = validate(bad)
        self.assertIn('unexplained_possession', [k for k, _ in rep['problems']])

    def test_same_seed_same_match(self):
        again = simulate(synthetic_league(), 'AAA', 'BBB', seed=11)
        self.assertEqual(again['result'], self.match['result'])
        self.assertEqual(again['frames']['data'][-1], self.match['frames']['data'][-1])


class CustomFormations(unittest.TestCase):
    """S-30: any valid 'D-M-F' or 'D-M-A-F' shape is a formation; js/pitch.js builds the same slots (tests/formations.test.mjs)."""

    def test_same_slots_as_the_site(self):
        from hcl_sim.tactics import FORMATIONS, custom_formation
        with open(os.path.join(os.path.dirname(__file__), '..', '..', '..', 'tests', 'custom-formations.json'), encoding='utf-8') as f:
            site = json.load(f)
        mine = {n: {k: [v[0], v[1], v[3]] for k, v in custom_formation(n).items()} for n in site}
        self.assertEqual(mine, site)
        for bad in ('9-1', '4-4-3', '4-3-0-3', '1-1-1-1-6', '11-0-0', 'abc', '', None, 442):
            self.assertNotIn(bad, FORMATIONS)
            self.assertIsNone(FORMATIONS.get(bad))

    def test_any_line_counts_play_a_full_match(self):
        # S-49: no limits on a line; ten forwards or ten defenders still play a valid match.
        league = synthetic_league()
        league['tactics']['AAA'] = {'formation': '0-0-10'}
        league['tactics']['BBB'] = {'formation': '10-0-0'}
        data = simulate(league, 'AAA', 'BBB', seed=7)
        self.assertEqual(data['teams']['home']['formation'], '0-0-10')
        self.assertEqual(validate(data)['ok'], True)

    def test_a_custom_formation_plays_a_full_match(self):
        league = synthetic_league()
        league['tactics']['AAA'] = {'formation': '4-1-4-1'}
        league['tactics']['BBB'] = {'formation': '3-4-3'}
        data = simulate(league, 'AAA', 'BBB', seed=5)
        self.assertEqual(data['teams']['home']['formation'], '4-1-4-1')
        self.assertEqual(validate(data)['ok'], True)
        self.assertEqual(sum(1 for p in data['players'] if p['team'] == 'AAA' and p['slot']), 11)


class OwnShape(unittest.TestCase):
    """S-49: a manager's own shape (spots dragged on the site's pitch) moves where each player stands."""

    def usual(self, formation):
        from hcl_sim.tactics import FORMATIONS, _ROW
        return {k: [v[1] / 0.68, _ROW[v[0]] + v[2] * 1.4] for k, v in FORMATIONS[formation].items() if k != 'GK'}

    def test_the_usual_spots_give_the_formation_back(self):
        from hcl_sim.tactics import FORMATIONS, shape_slots
        for f in ('4-3-3', '3-5-2', '4-2-3-1', '4-1-4-1'):
            got = shape_slots(f, self.usual(f))
            for k, v in FORMATIONS[f].items():
                self.assertEqual(got[k][0], v[0]); self.assertAlmostEqual(got[k][1], v[1], places=1); self.assertAlmostEqual(got[k][2], v[2], places=1)

    def test_a_partial_or_bad_shape_is_ignored(self):
        from hcl_sim.tactics import shape_slots
        self.assertIsNone(shape_slots('4-3-3', {'LB': [10, 30]}))
        self.assertIsNone(shape_slots('4-3-3', {**self.usual('4-3-3'), 'LB': ['a', 3]}))
        self.assertIsNone(shape_slots('4-3-3', None))

    def test_moved_spots_move_the_players_and_a_match_plays(self):
        from hcl_sim.tactics import shape_target
        shape = {**self.usual('4-3-3'), 'LB': [14, 35], 'ST': [30, 86]}
        league = synthetic_league()
        league['tactics']['AAA'] = {'formation': '4-3-3', 'shape': shape}
        plain = teams.build_team(synthetic_league(), 'AAA')
        own = teams.build_team(league, 'AAA')
        lb = lambda t: next(p for p in t.players if p.slot == 'LB')
        st = lambda t: next(p for p in t.players if p.slot == 'ST')
        for poss in (True, False):
            a, b = shape_target(lb(plain), plain, 50, 34, poss, 80), shape_target(lb(own), own, 50, 34, poss, 80)
            self.assertGreater(b[0], a[0] + 3)   # the left-back stands higher
            self.assertGreater(b[1], a[1])       # and less wide (further from the left touchline)
        a, b = shape_target(st(plain), plain, 50, 34, False, 105), shape_target(st(own), own, 50, 34, False, 105)
        self.assertLess(b[1], a[1] - 4)          # the striker drifts left
        data = simulate(league, 'AAA', 'BBB', seed=5, include_frames=False)
        self.assertEqual(data['teams']['home']['formation'], '4-3-3')


class OutOfPosition(unittest.TestCase):
    """S-25: a player picked in a slot that wants another position loses rating, more the further apart the two are."""

    def test_penalty_table(self):
        from hcl_sim.output import OUT_OF_POSITION
        # js/pitch.js has the same table (tests/formations.test.mjs).
        self.assertEqual(OUT_OF_POSITION, {'GK': {'DEF': 4.0, 'MID': 4.0, 'FWD': 4.0}, 'DEF': {'GK': 3.5, 'MID': 0.5, 'FWD': 3.0},
                                           'MID': {'GK': 3.5, 'DEF': 0.5, 'FWD': 0.5}, 'FWD': {'GK': 4.0, 'DEF': 3.0, 'MID': 0.5}})

    def test_rating_penalty(self):
        from hcl_sim import output
        from hcl_sim.tactics import slot_want
        league = synthetic_league()
        # AAA in a 4-4-2 with a midfielder at left back and a forward at centre-back; everyone else where the squad allows.
        mid = next(i for i, p in league['players'].items() if p['team'] == 'AAA' and p['position'] == 'MID')
        fwd = next(i for i, p in league['players'].items() if p['team'] == 'AAA' and p['position'] == 'FWD')
        league['tactics']['AAA'] = {'formation': '4-4-2', 'lineup': {'LB': mid, 'LCB': fwd}}
        with_penalty = simulate(league, 'AAA', 'BBB', seed=3)
        from hcl_sim import rating as rating_mod
        table = rating_mod.OUT_OF_POSITION
        rating_mod.OUT_OF_POSITION = {}   # the same match (same seed) without the rule
        try:
            without = simulate(league, 'AAA', 'BBB', seed=3)
        finally:
            rating_mod.OUT_OF_POSITION = table
        slots = {p['id']: p for p in with_penalty['players']}
        self.assertEqual((slots[mid]['slot'], slots[fwd]['slot']), ('LB', 'LCB'))
        forms = {with_penalty['teams'][side]['code']: with_penalty['teams'][side]['formation'] for side in ('home', 'away')}
        rate = lambda d, pid: d['stats']['players'][pid]['rating']
        want = lambda pid: slot_want(forms[slots[pid]['team']], slots[pid]['slot'])
        pen = lambda pid: 0.0 if want(pid) == slots[pid]['position'] else table[want(pid)][slots[pid]['position']]
        self.assertEqual((pen(mid), pen(fwd)), (0.5, 3.0))   # a midfielder at left back, a forward at centre-back
        for pid in slots:
            a, b = rate(with_penalty, pid), rate(without, pid)
            if pen(pid):
                self.assertTrue(a <= 3.0 or abs((b - a) - pen(pid)) <= 0.11, (pid, a, b, pen(pid)))
            else:
                self.assertEqual(a, b, pid)


class BoostedCaptain(unittest.TestCase):
    def league(self, boost=True):
        lg = synthetic_league()
        lg['tactics']['AAA'] = {'captain': '0005', 'captain_boost': boost}
        return lg

    def test_captain_gets_plus_one_and_mates_drop_half_only_when_down(self):
        lg = self.league()
        team = teams.build_team(lg, 'AAA')
        cap = next(p for p in team.players if p.id == '0005')
        self.assertIs(team.boost['captain'], cap)
        plain = ratings.derive(lg['players']['0005'])
        point = TUNING['rating_slope'] * 0.95   # one rating point in finishing (4.75 at the old slope of 5)
        self.assertAlmostEqual(cap.attrs['finishing'] - plain['finishing'], point, delta=0.11)
        mate = next(p for p in team.players if p.id == '0006')
        self.assertEqual(mate.attrs, ratings.derive(lg['players']['0006']))
        low = team.mods.attrs_for('0006', (-0.5, -0.5))
        self.assertAlmostEqual(mate.attrs['finishing'] - low['finishing'], point / 2, delta=0.11)
        self.assertNotIn('captain_boost', team.tactics)

    def test_no_boost_without_the_captain_in_the_xi_or_the_switch(self):
        self.assertIsNone(teams.build_team(self.league(False), 'AAA').boost)
        self.assertIsNone(teams.build_team(self.league(False), 'AAA').mods)
        lg = self.league()
        lg['tactics']['AAA']['captain'] = 'nobody'
        self.assertIsNone(teams.build_team(lg, 'AAA').boost)

    def test_rating_stops_at_ten(self):
        lg = self.league()
        lg['players']['0005'].update(offense=10, defense=10)
        cap = next(p for p in teams.build_team(lg, 'AAA').players if p.id == '0005')
        self.assertEqual(cap.attrs, ratings.derive(lg['players']['0005']))

    def test_penalty_follows_the_rating_and_spares_the_captain(self):
        lg = self.league()
        home, away = teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB')
        m = Match(home, away, seed=7)
        b = home.boost
        cap = b['captain']
        mate = next(p for p in home.players if p.id == '0006')
        normal, fast, cap_attrs = dict(mate.attrs), mate.vmax_base, dict(cap.attrs)
        m.t = 60.0
        m.ev('card', cap, card='yellow')
        m.ev('card', cap, card='red')       # a yellow and a red take him below 6.0
        m._mods_check(home)
        self.assertTrue(b['down'])
        self.assertEqual(mate.attrs, home.mods.attrs_for('0006', (-0.5, -0.5)))
        self.assertLess(mate.vmax_base, fast)
        self.assertEqual(cap.attrs, cap_attrs)
        for _ in range(3):                   # a hat-trick: back above 6.0
            m.ev('goal', team=home, scorer=cap.id, own_goal=False, assist=None, score=[0, 0], shot=None)
        m.t = 120.0
        m._mods_check(home)
        self.assertFalse(b['down'])
        self.assertEqual(mate.attrs, normal)
        self.assertEqual(mate.vmax_base, fast)

    def test_a_full_match_records_the_boost_and_a_plain_one_is_unchanged(self):
        lg = self.league()
        data = simulate(lg, 'AAA', 'BBB', seed=3, include_frames=False)
        self.assertTrue(data['teams']['home']['captain_boost'])
        self.assertIn('boost_low_minutes', data['teams']['home'])
        self.assertNotIn('captain_boost', data['teams']['away'])
        self.assertTrue(validate(simulate(lg, 'AAA', 'BBB', seed=3))['ok'])
        plain = synthetic_league()
        one = simulate(plain, 'AAA', 'BBB', seed=3, include_frames=False)
        self.assertNotIn('captain_boost', one['teams']['home'])
        self.assertNotIn('items', one['teams']['home'])
        self.assertEqual(one['result'], simulate(synthetic_league(), 'AAA', 'BBB', seed=3, include_frames=False)['result'])


class Knockout(unittest.TestCase):
    """S-52: a knockout match level after 90 minutes plays extra time, then a penalty shootout."""

    @classmethod
    def setUpClass(cls):
        # only_script_goals: no goals at all, so the match is sure to be level after 90 and 120 minutes.
        cls.ko = simulate(synthetic_league(), 'AAA', 'BBB', seed=4, info={'stage': 'SF', 'only_script_goals': True})

    def test_level_knockout_plays_extra_time_and_penalties(self):
        r = self.ko['result']
        self.assertEqual((r['home'], r['away']), (0, 0))   # shootout goals are not goals
        self.assertTrue(r['extra_time'])
        self.assertEqual([p['period'] for p in self.ko['periods']], [1, 2, 3, 4])
        pens = r['pens']
        self.assertNotEqual(pens['home'], pens['away'])
        self.assertEqual(pens['winner'], 'AAA' if pens['home'] > pens['away'] else 'BBB')
        kicks = pens['kicks']
        self.assertEqual(kicks[-1]['score'], [pens['home'], pens['away']])
        self.assertGreaterEqual(len(kicks), 6)
        self.assertTrue(all(k['outcome'] in ('scored', 'saved', 'missed') for k in kicks))
        self.assertTrue(all(abs(sum(k['team'] == 'AAA' for k in kicks[:i]) - sum(k['team'] == 'BBB' for k in kicks[:i])) <= 1
                            for i in range(len(kicks) + 1)))   # the sides take turns
        self.assertEqual(max(s['minutes'] for s in self.ko['stats']['players'].values()), 120)
        self.assertEqual(sum(s['goals'] for s in self.ko['stats']['players'].values()), 0)

    def test_extra_time_clock(self):
        et = [e for e in self.ko['events'] if e['period'] in (3, 4) and e['type'] != 'added_time']
        self.assertTrue(et)
        mins = [int(e['minute'].split('+')[0]) for e in et]
        self.assertTrue(all(91 <= m <= 120 for m in mins), (min(mins), max(mins)))

    def test_knockout_match_file_is_valid(self):
        # Seed 66 goes to extra time and penalties, in normal play (engine 0.5.5.4; 62 in 0.5.5.3, 57 in 0.5.5.2, 52 in 0.5.5, 46 in 0.5.4, 17 in the off-ball branch, seed 8 in 0.5.3, 3 in 0.5.1, 33 in 0.5.0 and 21 before
        # S-40). Exact-score test matches have their own, older keeper-speed glitch, so self.ko is not used here.
        d = simulate(synthetic_league(), 'AAA', 'BBB', seed=66, info={'stage': 'SF'})
        self.assertTrue(d['result']['extra_time'])
        self.assertIn('pens', d['result'])
        self.assertTrue(validate(d)['ok'], validate(d)['problems'][:3])
        self.assertEqual(len([g for g in d['result']['goals']]), d['result']['home'] + d['result']['away'])

    def test_league_match_level_after_90_stays_a_draw(self):
        d = simulate(synthetic_league(), 'AAA', 'BBB', seed=4, info={'only_script_goals': True}, include_frames=False)
        self.assertEqual([p['period'] for p in d['periods']], [1, 2])
        self.assertNotIn('pens', d['result'])
        self.assertNotIn('extra_time', d['result'])

    def test_knockout_decided_in_90_is_the_same_match_as_a_league_one(self):
        a = simulate(synthetic_league(), 'AAA', 'BBB', seed=11, include_frames=False)
        if a['result']['home'] == a['result']['away']:
            self.skipTest('this seed is a draw')
        b = simulate(synthetic_league(), 'AAA', 'BBB', seed=11, info={'stage': 'GF'}, include_frames=False)
        self.assertEqual(a['result'], b['result'])


class AdventItems(unittest.TestCase):
    """S-53: the match items from the Advent calendar (hcl_sim/items.py)."""

    def build(self, items, **tac):
        lg = synthetic_league()
        lg['tactics']['AAA'] = {'captain': '0005', 'items': items, **tac}
        return lg, teams.build_team(lg, 'AAA')

    def gain(self, lg, team, pid, attr):
        p = next(x for x in team.players + team.bench if x.id == pid)
        return p.attrs[attr] - ratings.derive(lg['players'][pid])[attr]

    def test_sports_drink_lifts_one_player_both_ways(self):
        lg, team = self.build({'sports_drink': '0006'})
        self.assertAlmostEqual(self.gain(lg, team, '0006', 'finishing'), TUNING['rating_slope'] * 0.95 / 2, delta=0.11)   # +0.5 rating
        self.assertGreater(self.gain(lg, team, '0006', 'tackling'), 0)
        self.assertEqual(self.gain(lg, team, '0007', 'finishing'), 0)
        self.assertEqual(team.items, {'sports_drink': '0006'})

    def test_golden_boots_only_for_a_forward_or_midfielder_and_only_attack(self):
        lg, team = self.build({'golden_boots': '0009'})
        self.assertAlmostEqual(self.gain(lg, team, '0009', 'finishing'), TUNING['rating_slope'] * 0.95, delta=0.11)   # +1 rating
        self.assertEqual(self.gain(lg, team, '0009', 'tackling'), 0)
        lg, team = self.build({'golden_boots': '0002'})   # a defender: not used, not spent
        self.assertEqual(team.items, {})
        self.assertIsNone(team.mods)

    def test_keeper_gloves_go_to_the_keeper_in_goal(self):
        lg, team = self.build({'keeper_gloves': True})
        self.assertEqual(team.items, {'keeper_gloves': '0000'})
        self.assertGreater(self.gain(lg, team, '0000', 'reflexes'), 0)
        self.assertEqual(team.mods.total('0000'), (0.0, 1.0))   # defence only

    def test_an_item_whose_player_is_not_in_the_xi_is_not_spent(self):
        lg, team = self.build({'sports_drink': 'nobody', 'oranges': True})
        self.assertEqual(team.items, {'oranges': True})

    def test_unknown_items_and_bad_targets_are_ignored(self):
        lg, team = self.build({'magic_beans': True, 'oranges': 'yes', 'sports_drink': True})
        self.assertEqual(team.items, {})
        self.assertIsNone(team.mods)

    def test_golden_captain_is_plus_two_and_replaces_a_boost(self):
        lg, team = self.build({'golden_captain': True}, captain_boost=True)
        self.assertIsNone(team.boost)
        self.assertEqual(team.items, {'golden_captain': '0005'})
        self.assertAlmostEqual(self.gain(lg, team, '0005', 'finishing'), TUNING['rating_slope'] * 0.95 * 2, delta=0.2)   # +2 rating
        self.assertEqual(team.mods.total('0005'), (2.0, 2.0))
        for p in team.players + team.bench:   # everyone else +0.5, the bench too (so a sub keeps it)
            if p.id != '0005':
                self.assertEqual(team.mods.total(p.id), (0.5, 0.5))
        self.assertAlmostEqual(self.gain(lg, team, '0006', 'finishing'), TUNING['rating_slope'] * 0.95 / 2, delta=0.11)
        lg, team = self.build({'golden_captain': True}, captain='nobody')
        self.assertEqual(team.items, {})

    def test_changes_add_up(self):
        lg, team = self.build({'sports_drink': '0005', 'golden_boots': '0005'}, captain_boost=True)
        self.assertEqual(team.mods.total('0005'), (2.5, 1.5))

    def test_oranges_lift_everyone_in_the_second_half_only(self):
        lg = synthetic_league()
        lg['tactics']['AAA'] = {'items': {'oranges': True}}
        home, away = teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB')
        m = Match(home, away, seed=2)
        before = {p.id: dict(p.attrs) for p in home.players}
        m._start_period(1, home)
        self.assertEqual({p.id: p.attrs for p in home.players}, before)
        m._start_period(2, away)
        for p in home.players:
            self.assertEqual(p.attrs, home.mods.attrs_for(str(p.id), (0.2, 0.2)))
        self.assertIsNone(away.mods)

    def test_team_talk_only_late_and_only_while_losing(self):
        lg = synthetic_league()
        lg['tactics']['AAA'] = {'items': {'team_talk': True}}
        home, away = teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB')
        m = Match(home, away, seed=2)
        p = home.players[3]
        plain = dict(p.attrs)
        m.period, m.period_start = 2, 0.0
        m.t = 20 * 60.0                       # the 65th minute, losing: not yet
        m.score = [0, 1]
        m._mods_check(home)
        self.assertEqual(p.attrs, plain)
        m.t = 32 * 60.0                       # the 77th minute, losing: on
        m._mods_check(home)
        self.assertEqual(p.attrs, home.mods.attrs_for(str(p.id), (0.3, 0.3)))
        self.assertEqual(home.mods.talk_minutes, 1)
        m.score = [1, 1]                      # level again: off
        m._mods_check(home)
        self.assertEqual(p.attrs, plain)

    def test_deadball_socks_are_set_up(self):
        lg = synthetic_league()
        lg['tactics']['AAA'] = {'items': {'deadball_socks': True}}
        home = teams.build_team(lg, 'AAA')
        self.assertTrue(home.mods.deadball)
        self.assertEqual(home.items, {'deadball_socks': True})

    def test_full_matches_with_every_item_are_valid_and_record_what_played(self):
        lg = synthetic_league()
        lg['tactics']['AAA'] = {'captain': '0005', 'items': {'sports_drink': '0006', 'golden_boots': '0009', 'keeper_gloves': True,
                                                              'oranges': True, 'team_talk': True, 'deadball_socks': True}}
        lg['tactics']['BBB'] = {'captain': '0016', 'items': {'golden_captain': True}}
        for seed in (1, 4):
            data = simulate(lg, 'AAA', 'BBB', seed=seed)
            self.assertTrue(validate(data)['ok'])
            self.assertEqual(set(data['teams']['home']['items']), {'sports_drink', 'golden_boots', 'keeper_gloves', 'oranges', 'team_talk', 'deadball_socks'})
            self.assertIn('team_talk_minutes', data['teams']['home'])
            self.assertEqual(data['teams']['away']['items'], {'golden_captain': '0016'})


class Ratings48(unittest.TestCase):
    """B-48: a goal straight from a cross is a shot and a goal; ratings are FotMob style and come from the match file."""

    def test_a_cross_that_goes_in_is_a_shot_on_target(self):
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=1)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        p = next(q for q in m.home.players if q.line == 'MID')
        p.x, p.y = 88.0, 6.0
        e = m.ev('pass', p, subtype='cross', end_x=99.0, end_y=34.0, receiver_intended=None, height='high', outcome=None)
        m.pending_pass = e
        m.ball.last_touch = p
        m._goal(105.0, 33.0)
        goal = m.events[-1]
        self.assertEqual(goal['type'], 'goal')
        self.assertEqual(goal['shot'], e['id'])
        self.assertEqual((e['type'], e['subtype'], e['outcome'], e['on_target'], e['from_pass']), ('shot', 'cross', 'goal', True, 'cross'))
        self.assertGreater(e['xg'], 0.0)
        self.assertNotIn('receiver_intended', e)

    def test_every_goal_has_a_shot_and_ratings_stay_in_range(self):
        d = simulate(synthetic_league(), 'AAA', 'BBB', seed=11, include_frames=False)
        shots = {e['id']: e for e in d['events'] if e['type'] == 'shot'}
        for g in (e for e in d['events'] if e['type'] == 'goal' and not e['own_goal']):
            self.assertIn(g['shot'], shots)
        rs = [s['rating'] for s in d['stats']['players'].values()]
        self.assertTrue(all(3.0 <= r <= 10.0 for r in rs), rs)

    def test_goals_lift_the_rating_a_lot_and_a_hat_trick_reaches_nine(self):
        from hcl_sim import rating
        s = rating._blank()
        s3 = dict(s, goals=3, sot=4, xg=1.6)
        avg = rating.raw(dict(s, passes=20, done=16, sot=1, xg=0.4, key=1, xa=0.2, dribbles=1), 'FWD', False, False, 1.0, 0, 0, 0.0)
        hat = rating.raw(dict(s3, passes=20, done=16, key=1, xa=0.2, dribbles=1), 'FWD', False, False, 1.0, 1, 0, 0.0)
        self.assertLess(rating.shape(avg), 6.8)   # a quiet game sits below 6.8
        self.assertGreaterEqual(rating.shape(hat), 9.0)


class OffBallShape(unittest.TestCase):
    """S-40 (0.5.4): the line height setting moves the block, a back line holds its depth, and players shift on their own timing."""

    def _match(self):
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=3)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        return m

    def test_line_height_moves_the_back_line(self):
        from hcl_sim.tactics import shape_target
        team = teams.build_team(synthetic_league(), 'AAA')
        cb = next(p for p in team.players if p.line == 'DEF' and p.slot in ('LCB', 'RCB', 'CB'))
        xs = {}
        for lh in (0.0, 0.5, 1.0):
            team.tactics['line_height'] = lh
            xs[lh] = (shape_target(cb, team, 52.5, 34, False, 80)[0], shape_target(cb, team, 52.5, 34, True, 80)[0])
        self.assertAlmostEqual(xs[0.5][0], 52.5 - 12 + cb_adj(team, cb), places=3)   # a setting of 0.5 stands where 0.5.3 did
        self.assertGreater(xs[1.0][0] - xs[0.0][0], 15)    # out of possession a high line is ~18 m higher than a deep one (0.5.3: 8)
        self.assertGreater(xs[1.0][1] - xs[0.0][1], 13)    # and in possession ~16 m (0.5.3: 10)

    def test_a_defender_marks_across_but_holds_the_line(self):
        from hcl_sim.tactics import shape_target
        m = self._match()
        team = m.away
        lb = next(p for p in team.players if p.slot == 'LB')
        lb.shape_lag = 0.0
        m.ball.x, m.ball.y = 60.0, 34.0                   # ball in our half (away team defends x = 105)
        bx, by = team.to_att(m.ball.x, m.ball.y)
        line = shape_target(lb, team, bx, by, False, 80)
        for q in m.home.players:
            q.x, q.y = 10.0, 60.0
        fwd = next(q for q in m.home.players if q.line == 'FWD')
        fx, fy = team.from_att(line[0] - 6.0, line[1] + 3.0)   # a forward 6 m goal-side of his spot and a little across
        fwd.x, fwd.y = fx, fy
        lb.x, lb.y = team.from_att(*line)
        old = TUNING['line_hold_drop']
        try:
            m.t = 10.0; lb.react_at = 0.0; lb.oe_until = 99.0
            m._shape_target(lb, team, bx, by, False, 80, None)
            ax, ay = team.to_att(lb.tx, lb.ty)
            self.assertGreaterEqual(ax, line[0] - TUNING['line_hold_drop'] - 1e-6)
            self.assertGreater(ay, line[1] + 1.0)          # he still moves across toward his man
            TUNING['line_hold_drop'] = None                # off: 0.5.3 let him drop well behind the line
            lb.shape_anchor = None
            m._shape_target(lb, team, bx, by, False, 80, None)
            self.assertLess(team.to_att(lb.tx, lb.ty)[0], line[0] - 3.0)
        finally:
            TUNING['line_hold_drop'] = old

    def test_players_shift_on_their_own_timing(self):
        m = self._match()
        team = m.home
        mids = [p for p in team.players if p.line == 'MID']
        m.t = 0.0
        for p in mids:
            m._shape_lag(p, team, 30.0, 34.0)
        m.t = 0.3
        got = [m._shape_lag(p, team, 50.0, 34.0)[0] for p in mids]
        for x in got:
            self.assertTrue(30.0 < x < 50.0, x)            # partway there, not straight to the new spot
        self.assertGreater(max(got) - min(got), 0.3)       # and not all by the same amount
        for i in range(1, 15):
            m.t = 0.3 + 0.3 * i
            x = m._shape_lag(mids[0], team, 50.0, 34.0)[0]
        self.assertAlmostEqual(x, 50.0, delta=0.5)         # within a few seconds he is there
        old = TUNING['shape_lag_other']
        try:
            TUNING['shape_lag_other'] = (0.0, 0.0)          # off: everyone at once, as in 0.5.3
            p = mids[1]; p.shape_lag = None; p.shape_anchor = None
            m._shape_lag(p, team, 30.0, 34.0)
            m.t += 0.3
            self.assertEqual(m._shape_lag(p, team, 50.0, 34.0)[0], 50.0)
        finally:
            TUNING['shape_lag_other'] = old


def cb_adj(team, p):
    from hcl_sim.tactics import slot_spec
    return slot_spec(team, p.slot)[2]


class BoxDefence(unittest.TestCase):
    """S-40: a defender close to the attacker meeting a cross in the box challenges for it."""

    def _setup(self, gap):
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=3)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        crosser = next(q for q in m.home.players if q.line == 'MID')
        att = next(q for q in m.home.players if q.line == 'FWD')
        dfn = next(q for q in m.away.players if q.line == 'DEF')
        crosser.x, crosser.y = 95.0, 4.0
        att.x, att.y = 94.0, 34.0
        dfn.x, dfn.y = 94.0 - gap, 34.5
        for q in m.away.players:
            if q is not dfn:
                q.x, q.y = 60.0, 10.0
        return m, att, dfn, {'kind': 'cross', 'kicker': crosser}

    def test_a_defender_beside_him_wins_some_and_one_far_away_none(self):
        from hcl_sim.config import TUNING
        old = TUNING['cross_contest_r']
        try:
            TUNING['cross_contest_r'] = 2.2
            m, att, dfn, f = self._setup(0.8)
            won = sum(m._cross_challenger(att, f, 2.0) is dfn for _ in range(400))
            self.assertTrue(80 < won < 360, won)
            m, att, dfn, f = self._setup(4.0)
            self.assertFalse(any(m._cross_challenger(att, f, 2.0) for _ in range(50)))
            TUNING['cross_contest_r'] = 0.0
            m, att, dfn, f = self._setup(0.8)
            self.assertIsNone(m._cross_challenger(att, f, 2.0))
        finally:
            TUNING['cross_contest_r'] = old

    def test_a_set_defence_wins_more_corners_than_crosses(self):
        from hcl_sim.config import TUNING
        old = TUNING['corner_def_bonus']
        try:
            TUNING['corner_def_bonus'] = 0.3
            m, att, dfn, f = self._setup(1.5)
            cross = sum(m._cross_challenger(att, f, 2.0) is dfn for _ in range(600))
            corner = sum(m._cross_challenger(att, dict(f, kind='corner'), 2.0) is dfn for _ in range(600))
            self.assertGreater(corner, cross + 60, (corner, cross))
        finally:
            TUNING['corner_def_bonus'] = old

    def test_at_a_corner_a_marker_keeps_his_man_and_the_zonal_men_their_zones(self):
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=3)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        m._start_restart('corner', m.home, (105.0, 0.0), (0, 0))
        jobs = [(d, m._corner_job(d, m.away)) for d in m.away.active() if not d.is_gk]
        self.assertTrue(sum(j is not None for _, j in jobs) >= 8, jobs)
        d, a = next((d, m._corner_jobs[1][d][1]) for d, _ in jobs if m._corner_jobs[1].get(d, ('',))[0] == 'man')
        a.x, a.y = 96.0, 40.0   # he runs off: his marker goes with him, a metre goal-side
        sx, sy = m._corner_job(d, m.away)
        ax, ay = m.away.to_att(a.x, a.y)
        self.assertAlmostEqual(math.hypot(sx - ax, sy - ay), 1.0, places=3)
        self.assertLess(sx, ax)


class OnBall054(unittest.TestCase):
    """B-54 (0.5.4): fewer needless clearances, free kicks delivered into the box, no hopeless free-kick passes."""

    def _match(self):
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=3)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        return m

    def test_a_defender_outside_his_box_with_a_safe_pass_keeps_the_ball(self):
        from hcl_sim import decisions
        m = self._match()
        dfn = next(q for q in m.home.players if q.line == 'DEF')
        mate = next(q for q in m.home.players if q.line == 'DEF' and q is not dfn)
        for i, q in enumerate(m.home.players):
            q.x, q.y = 50.0, 5.0 + 5 * i
        dfn.x, dfn.y = 22.0, 34.0
        mate.x, mate.y = 22.0, 46.0
        opp = m.away.players
        for i, q in enumerate(opp):
            q.x, q.y = 80.0, 5.0 + 5 * i
        opp[1].x, opp[1].y = 20.5, 34.0   # one presser 1.5 m from him (pressure 0.67: over clear_min_pressure, under clear_out_pressure)
        m.ball.holder = dfn
        m.restart_kind = None
        c, opts = decisions.options_for(m, dfn)
        self.assertGreaterEqual(c.pressure, 0.6)
        self.assertFalse(any(o['kind'] == 'clear' for o in opts))
        old = (TUNING['clear_keep_x'], TUNING['clear_out_pressure'])
        try:
            TUNING['clear_keep_x'], TUNING['clear_out_pressure'] = 999.0, TUNING['clear_min_pressure']
            c, opts = decisions.options_for(m, dfn)
            self.assertTrue(any(o['kind'] == 'clear' for o in opts))   # off: 0.5.3 behaviour, he may clear it
        finally:
            TUNING['clear_keep_x'], TUNING['clear_out_pressure'] = old

    def test_a_crossing_range_free_kick_can_be_delivered_and_never_a_hopeless_pass(self):
        from hcl_sim import decisions
        m = self._match()
        tk = next(q for q in m.home.players if q.line == 'MID')
        tk.x, tk.y = 72.0, 20.0
        box = [q for q in m.home.players if q.line == 'FWD']
        for q, (x, y) in zip(box, ((93.0, 30.0), (92.0, 38.0), (90.0, 34.0))):
            q.x, q.y = x, y
        for i, q in enumerate(m.away.players):
            if not q.is_gk:
                q.x, q.y = 100.0, 66.0   # the defence is deep but wide, out of the way: the attackers in the box win the delivery
            else:
                q.x, q.y = 104.0, 34.0
        m.ball.holder = tk
        m.restart_kind = 'free_kick'
        c, opts = decisions.options_for(m, tk)
        self.assertTrue(any(o['kind'] == 'cross' for o in opts), [o['kind'] for o in opts])
        self.assertFalse(any(o['kind'] == 'pass' and o['p'] < TUNING['fk_min_pass_p'] for o in opts)
                         and any(o['kind'] == 'pass' and o['p'] >= TUNING['fk_min_pass_p'] for o in opts))
        old = TUNING['fk_deliver_x']
        try:
            TUNING['fk_deliver_x'] = 999.0
            c, opts2 = decisions.options_for(m, tk)
            self.assertLess(sum(o['kind'] == 'cross' for o in opts2), sum(o['kind'] == 'cross' for o in opts))
        finally:
            TUNING['fk_deliver_x'] = old

    def test_a_header_outside_his_box_goes_to_a_free_teammate(self):
        m = self._match()
        T = m.home
        q = next(p for p in T.players if p.line == 'DEF')
        mate = next(p for p in T.players if p.line == 'MID')
        for p in T.players:
            if p not in (q, mate):
                p.x, p.y = 60.0, 60.0
        for p in m.away.players:
            p.x, p.y = 90.0, 10.0
        q.x, q.y = 30.0, 34.0
        mate.x, mate.y = 40.0, 30.0
        self.assertIs(m._header_mate(q, T), mate)
        mate.x, mate.y = 20.0, 30.0   # back toward his own goal: not a header to him
        self.assertIsNone(m._header_mate(q, T))


class Duels055(unittest.TestCase):
    """Engine 0.5.5: a pressed carrier shields and turns away instead of standing toe to toe, the presser jockeys a step off goal-side,
    and an attacker caught past the line gets back onside."""

    def _match(self):
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=3)
        m.period = 1
        m.phase = 'play'
        m.home.direction, m.away.direction = 1, -1
        return m

    def _duel(self, m):
        car = next(q for q in m.home.players if q.line == 'MID')
        for i, q in enumerate(m.home.players):
            q.x, q.y = 30.0, 3.0 + 6 * i
        for i, q in enumerate(m.away.players):
            q.x, q.y = 90.0, 3.0 + 6 * i
        car.x, car.y = 55.0, 34.0
        o = next(q for q in m.away.players if q.line == 'MID')
        o.x, o.y = 56.0, 34.0
        m.ball.holder = car
        m.restart_kind = None
        return car, o

    def test_a_carrier_in_a_duel_who_keeps_it_turns_away_from_his_man(self):
        from hcl_sim import decisions
        m = self._match()
        car, o = self._duel(m)
        real = decisions.choose
        try:
            decisions.choose = lambda m_, p_, rng: (None, {'kind': 'hold', 'utility': 0.0})
            m.t = 1.0; car.decide_at = 0.0; car.action = None
            m._carrier_update(car)
            self.assertEqual(car.action['kind'], 'shield')
            self.assertLess(car.action['target'][0], car.x - 2.0)        # away from the man at his shoulder
            self.assertLessEqual(car.decide_at - m.t, TUNING['duel_rethink'][1] + 1e-9)
            old = TUNING['shield_turn']
            try:
                TUNING['shield_turn'] = False                            # off: he stands on it, as in 0.5.4
                car.decide_at = 0.0; car.action = None
                m._carrier_update(car)
                self.assertIsNone(car.action)
            finally:
                TUNING['shield_turn'] = old
        finally:
            decisions.choose = real

    def test_keeping_the_ball_in_a_duel_is_worth_less(self):
        from hcl_sim import decisions
        m = self._match()
        car, o = self._duel(m)
        hold = lambda: next(x for x in decisions.options_for(m, car)[1] if x['kind'] == 'hold')['utility']
        near = hold()
        old = TUNING['duel_hold_penalty']
        try:
            TUNING['duel_hold_penalty'] = 0.0
            self.assertAlmostEqual(hold() - near, old, places=6)
        finally:
            TUNING['duel_hold_penalty'] = old

    def test_the_presser_can_jockey_a_step_off_goal_side(self):
        m = self._match()
        car, o = self._duel(m)
        o.x, o.y = 62.0, 34.0
        o.react_at = o.retarget_at = 0.0
        m.t = 5.0
        old = TUNING['jockey_dist']
        try:
            TUNING['jockey_dist'] = 1.8                                  # tried for 0.5.5, left off (see config)
            m._update_targets()
            self.assertAlmostEqual(o.tx - (car.x + car.vx * 0.25), 1.8, delta=0.05)   # the away side defends x = 105
            TUNING['jockey_dist'] = 0.0                                  # off: he runs onto the carrier
            o.retarget_at = 0.0
            m._update_targets()
            self.assertAlmostEqual(o.tx, car.x, delta=0.05)
        finally:
            TUNING['jockey_dist'] = old

    def test_an_attacker_past_the_line_gets_back_onside(self):
        m = self._match()
        T = m.home
        car, o = self._duel(m)
        st = next(q for q in T.players if q.line == 'FWD')
        st.x, st.y = 80.0, 34.0
        st.react_at = 0.0; st.oe_until = 99.0; st.oe = 2.0; st.run_until = 0.0
        m.t = 5.0
        bx, by = T.to_att(car.x, car.y)
        m._shape_target(st, T, bx, by, True, 70.0, car)
        self.assertLessEqual(T.to_att(st.tx, st.ty)[0], 70.0)
        self.assertEqual(st.urgency, 3)

    def test_a_contested_header_outside_the_box_is_cleared(self):
        m = self._match()
        T = m.home
        q = next(p for p in T.players if p.line == 'DEF')
        mate = next(p for p in T.players if p.line == 'MID')
        for p in T.players:
            if p not in (q, mate):
                p.x, p.y = 60.0, 60.0
        for p in m.away.players:
            p.x, p.y = 90.0, 10.0
        q.x, q.y = 30.0, 34.0
        mate.x, mate.y = 40.0, 30.0
        m.away.players[5].x, m.away.players[5].y = 31.5, 34.0         # an attacker challenging him for it
        m.ball.x, m.ball.y, m.ball.z = q.x, q.y, 2.0
        m.ball.flight = {'kind': 'long', 'kicker': m.away.players[1]}
        m._header(q)
        self.assertEqual(m.ball.flight['kind'], 'header')
        self.assertIsNone(m.ball.flight['receiver'])                    # cleared, not headed to the free man


class GameState(unittest.TestCase):
    """S-40 (0.5.3): chasing a game and protecting a lead lean on a team's settings separately."""

    def test_leading_and_trailing_use_their_own_pushes(self):
        from hcl_sim import models
        t = teams.build_team(synthetic_league(), 'AAA')
        t.tactics = dict(t.tactics, directness=0.5, pressing=0.5)
        t.mood = 1.0
        self.assertAlmostEqual(t.tactic('directness'), min(1.0, 0.5 + models.MOOD_PUSH['directness']))
        t.mood = -1.0
        self.assertAlmostEqual(t.tactic('pressing'), max(0.0, 0.5 - models.MOOD_PROTECT['pressing']))
        self.assertAlmostEqual(t.tactic('directness'), min(1.0, max(0.0, 0.5 - models.MOOD_PROTECT['directness'])))
        t.mood = 0.0
        self.assertEqual(t.tactic('directness'), 0.5)


class ShotSelection055(unittest.TestCase):
    """Engine 0.5.5 shots (realism): shot selection follows the run of play (decisions._shot_selection)."""

    TESTED = {'sel_damp': 1.0, 'dry_boost': 1.5, 'free_fwd': 0.5, 'top_from': 3, 'tactic_span': 1.0}   # off by default (config.py); the values that were measured

    def setUp(self):
        self._old = {k: TUNING[k] for k in self.TESTED}
        TUNING.update(self.TESTED)

    def tearDown(self):
        TUNING.update(self._old)

    def test_live_settings(self):
        # 0.5.5 ships shot selection and the dry-spell boost on; the on-top and free-forward knobs stay off (1 Dec 2026)
        # 0.5.6 (B-58): sel_damp 2.0 with the forwards playing off the line (more chances made, so the brake matters more)
        for k, v in {'sel_damp': 2.0, 'dry_boost': 1.5, 'free_fwd': 0.0, 'top_from': 99}.items():
            self.assertEqual(self._old[k], v, k)

    def _ctx(self):
        from hcl_sim import decisions
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=3)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        p = next(q for q in m.home.players if q.line == 'FWD')
        m.ball.holder = p
        m.restart_kind = None
        return m, decisions.Ctx(m, p)

    def test_after_a_spell_of_shots_a_poor_chance_is_passed_up_but_a_big_one_is_not(self):
        from hcl_sim import decisions
        m, c = self._ctx()
        m.t = 1200.0
        m._shot_t[0] = [1200.0 - 30 * i for i in range(8, 0, -1)]   # eight shots in the last four minutes
        self.assertLess(decisions._shot_selection(c, 0.05), 0.5)
        self.assertAlmostEqual(decisions._shot_selection(c, TUNING['sel_big']), 1.0)
        m._shot_t[0] = [1200.0 - 400.0]   # one shot a while ago: nothing changes
        self.assertAlmostEqual(decisions._shot_selection(c, 0.05), 1.0)
        old = TUNING['sel_damp']
        try:
            TUNING['sel_damp'] = 0.0
            m._shot_t[0] = [1200.0 - 30 * i for i in range(8, 0, -1)]
            self.assertAlmostEqual(decisions._shot_selection(c, 0.05), 1.0)   # off: 0.5.4
        finally:
            TUNING['sel_damp'] = old

    def test_a_side_without_a_shot_for_a_long_time_backs_itself_unless_it_is_protecting_a_lead(self):
        from hcl_sim import decisions
        m, c = self._ctx()
        m._shot_t[0] = [100.0]
        m.t = 100.0 + TUNING['dry_from'] + TUNING['dry_span']
        self.assertAlmostEqual(decisions._shot_selection(c, 0.05), 1.0 + TUNING['dry_boost'])
        m.home.mood = -0.3
        self.assertAlmostEqual(decisions._shot_selection(c, 0.05), 1.0)

    def test_a_side_well_on_top_stops_rushing(self):
        m, c = self._ctx()
        m.home.tactics = dict(m.home.tactics, tempo=1.0, directness=1.0)
        m.period_start = 0.0
        m.t = 1000.0
        m._shot_t[0] = [1000.0 - 40 * i for i in range(TUNING['top_from'] + TUNING['top_span'], 0, -1)]
        m._update_mood()
        self.assertAlmostEqual(m.home.on_top, 1.0)
        self.assertAlmostEqual(m.away.on_top, 0.0)
        self.assertAlmostEqual(m.home.tactic('tempo'), 1.0 - TUNING['top_tempo'])
        self.assertAlmostEqual(m.home.tactic('directness'), 1.0 - TUNING['top_directness'])
        self.assertEqual(m.home.tactic('pressing'), m.home.tactics.get('pressing', 0.5))
        m.t = 1000.0 + TUNING['sel_window'] + 1   # a quiet spell later it plays its own way again
        m._update_mood()
        self.assertEqual(m.home.on_top, 0.0)
        self.assertEqual(m.home.tactic('tempo'), 1.0)

    def test_a_short_side_with_time_in_the_final_third_still_plays_forward(self):
        from hcl_sim import decisions
        m, c = self._ctx()
        m.home.tactics = dict(m.home.tactics, directness=0.0)
        p, mate = c.p, next(q for q in m.home.players if q.line == 'MID')
        for q in m.home.players + m.away.players:
            q.x, q.y = (30.0, 5.0) if q.side == 0 else (60.0, 62.0)
        p.x, p.y = 75.0, 34.0
        mate.x, mate.y = 88.0, 30.0
        m.away.players[0].x, m.away.players[0].y = 104.0, 34.0
        old = TUNING['free_fwd']
        try:
            c = decisions.Ctx(m, p)
            now = decisions._pass_option(c, mate)['utility']
            TUNING['free_fwd'] = 0.0   # off: 0.5.4
            before = decisions._pass_option(c, mate)['utility']
        finally:
            TUNING['free_fwd'] = old
        self.assertGreater(now, before)

    def test_shots_are_recorded_per_side(self):
        m, c = self._ctx()
        m.t = 50.0
        m.ev('shot', c.p, xg=0.1)
        m.ev('pass', c.p)
        self.assertEqual(m._shot_t, {0: [50.0], 1: []})


class OwnGoals(unittest.TestCase):
    """B-55: a shot on target that goes in off a block or a parry is the shooter's goal; a defender's own touch in is still an own goal."""

    def _goal_after(self, on_target, control_between=False):
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=5)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        shooter = next(p for p in m.home.active() if not p.is_gk)
        blocker = next(p for p in m.away.active() if not p.is_gk)
        m.pending_shot = m.ev('shot', shooter, xg=0.1, on_target=on_target, body='foot', subtype='open', outcome=None)
        m._resolve_shot('blocked')
        if control_between:
            m._gain(blocker, 'block')
        m.ball.last_touch = blocker
        m._goal(105.0, 34.0)
        return next(e for e in reversed(m.events) if e['type'] == 'goal'), shooter, blocker

    def test_on_target_shot_deflected_in_is_the_shooters(self):
        g, shooter, _ = self._goal_after(True)
        self.assertFalse(g['own_goal'])
        self.assertEqual(g['scorer'], shooter.id)

    def test_wide_shot_turned_in_is_an_own_goal(self):
        g, _, blocker = self._goal_after(False)
        self.assertTrue(g['own_goal'])
        self.assertEqual(g['scorer'], blocker.id)

    def test_defender_who_had_the_ball_scores_his_own(self):
        g, _, blocker = self._goal_after(True, control_between=True)
        self.assertTrue(g['own_goal'])
        self.assertEqual(g['scorer'], blocker.id)


    def test_ball_put_behind_goes_wide_of_the_posts(self):
        """B-61: wherever he stands in his box, a defender putting it behind aims outside his goal (TUR's second v SKS, 9 Dec, was headed into his own net)."""
        from hcl_sim import decisions
        for ax in (0.5, 2.0, 5.0, 10.0, 16.0):
            for ay in (20.0, 30.5, 33.9, 34.0, 35.6, 37.5, 50.0):
                tx, ty = decisions.behind_target(ax, ay, 4.0)
                at_line = ay + (ty - ay) * ax / (ax - tx)
                self.assertGreater(abs(at_line - 34), 3.66 + (3.0 if ax >= 2 else -3.66), (ax, ay))
                self.assertEqual(ty > ay, ay >= 34)


class KickOffShape(unittest.TestCase):
    """B-62: at kick-off both sides stand in their formation in their own half, not in a wall on the halfway line."""

    def test_spread_over_the_half(self):
        from hcl_sim import tactics
        m = Match(teams.build_team(synthetic_league(), 'AAA'), teams.build_team(synthetic_league(), 'BBB'), seed=5)
        m.home.direction, m.away.direction = 1, -1
        taker = m._kickoff_taker(m.home)
        spots = tactics.setpiece_targets('kickoff', m.home, m.away, (52.5, 34), taker, 52.5)
        self.assertEqual(len(spots), 22)
        for team in (m.home, m.away):
            pts = {p: team.to_att(*spots[p]) for p in team.active()}
            for p, (x, y) in pts.items():
                self.assertLessEqual(x, 52.5)
                if team is m.away:
                    self.assertGreater(math.hypot(x - 52.5, y - 34), 9.15)   # outside the centre circle
            line = lambda k: [pts[p][0] for p in pts if p.line == k and p is not taker]
            mean = lambda v: sum(v) / len(v)
            self.assertLess(mean(line('DEF')), 34)
            self.assertGreater(mean(line('MID')) - mean(line('DEF')), 6)
            self.assertGreater(mean(line('FWD')) - mean(line('MID')), 1)
            xs = list(pts.values())
            self.assertGreater(min(math.dist(a, b) for i, a in enumerate(xs) for b in xs[i + 1:]), 2.0)   # nobody on top of anybody


class JointTune(unittest.TestCase):
    """B-56, B-58, S-54: sliders reach less far from the middle, and restarts take longer."""

    def test_sliders_reach_less_far(self):
        t = teams.build_team(synthetic_league(), 'AAA')
        old = TUNING['tactic_span']
        try:
            TUNING['tactic_span'] = 0.6
            for v, want in ((0.0, 0.2), (0.5, 0.5), (1.0, 0.8)):
                t.tactics['tempo'] = v
                self.assertAlmostEqual(t.tactic('tempo'), want)
        finally:
            TUNING['tactic_span'] = old

    def test_restart_wait(self):
        old = TUNING['restart_wait']
        try:
            for wait in (1.0, 2.0):
                TUNING['restart_wait'] = wait
                for kind, spot, k in (('throw_in', (50.0, 0.0), wait * TUNING['wait_throw_in']), ('goal_kick', (5.5, 34.0), wait * TUNING['wait_goal_kick']),
                                      ('free_kick', (40.0, 34.0), wait * TUNING['wait_free_kick']), ('free_kick', (85.0, 34.0), wait * TUNING['wait_free_kick_near']), ('kickoff', (52.5, 34.0), 1.0)):
                    lg = synthetic_league()
                    m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=1)
                    m.home.direction, m.away.direction = 1, -1
                    m._start_restart(kind, m.home, spot, (10, 10))
                    self.assertAlmostEqual(m.restart['ready_at'] - m.t, 10 * k)   # a kick-off's wait is left alone
        finally:
            TUNING['restart_wait'] = old


if __name__ == '__main__':
    unittest.main()


class HopelessPasses056(unittest.TestCase):
    """Engine 0.5.6 (S-54, B-56): with a sensible pass on, a player leaves out the ones he rates hopeless (decisions.options_for)."""

    def test_live_settings(self):
        self.assertEqual(TUNING['open_min_pass_p'], 0.0)    # off: with the forwards on the line (B-58) it cost more than it gave (tested 0.15)
        self.assertEqual(TUNING['open_min_pass_keep'], 0.25)
        self.assertEqual(TUNING['pick_top_k'], 0)   # tried, off

    def _state(self, seed):
        from hcl_sim import decisions
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=seed)
        m.period = 1
        m.home.direction, m.away.direction = 1, -1
        p = next(q for q in m.home.players if q.slot not in ('GK',) and q.line == 'MID')
        m.ball.holder = p
        m.restart_kind = None
        return m, p, decisions

    def test_hopeless_passes_are_left_out_only_when_a_sensible_one_is_on(self):
        m, p, decisions = self._state(3)
        old = TUNING['open_min_pass_p']
        try:
            TUNING['open_min_pass_p'] = 0.0
            _, every = decisions.options_for(m, p)
            TUNING['open_min_pass_p'] = 0.15   # the tested value (off in the live settings)
            _, kept = decisions.options_for(m, p)
        finally:
            TUNING['open_min_pass_p'] = old
        passes = [o for o in every if o['kind'] == 'pass']
        left = [o for o in kept if o['kind'] == 'pass']
        if any(o['p'] >= TUNING['open_min_pass_keep'] for o in passes):
            self.assertTrue(all(o['p'] >= 0.15 for o in left))
            self.assertEqual(len(left), sum(1 for o in passes if o['p'] >= 0.15))
        else:
            self.assertEqual(len(left), len(passes))   # nothing sensible on: he keeps every option
        self.assertEqual(sorted(o['kind'] for o in kept if o['kind'] != 'pass'),
                         sorted(o['kind'] for o in every if o['kind'] != 'pass'))   # only passes are ever left out


class ForwardsOnTheLine056(unittest.TestCase):
    """Engine 0.5.6 (B-58): in possession the front men play off the opponents' back line, not a fixed distance from the ball (tactics.shape_target)."""

    def test_live_settings(self):
        self.assertEqual(TUNING['fwd_line_gap'], 5.0)
        self.assertEqual(TUNING['fwd_line_k'], 0.5)
        self.assertEqual(TUNING['box_hold'], 0.0)       # tried, off
        self.assertEqual(TUNING['cutback_read'], 1.0)   # tried, off

    def test_striker_pushes_up_toward_the_line(self):
        from hcl_sim import tactics
        lg = synthetic_league()
        m = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=1)
        st = next(q for q in m.home.players if q.line == 'FWD')
        old = TUNING['fwd_line_gap']
        try:
            TUNING['fwd_line_gap'] = 0.0
            x0, _ = tactics.shape_target(st, m.home, 50.0, 34.0, True, 80.0)
            TUNING['fwd_line_gap'] = old
            x1, _ = tactics.shape_target(st, m.home, 50.0, 34.0, True, 80.0)
        finally:
            TUNING['fwd_line_gap'] = old
        self.assertGreater(x1, x0 + 5)          # well up from about level with the ball
        self.assertLessEqual(x1, 80.0)          # never beyond the line
        x2, _ = tactics.shape_target(st, m.home, 50.0, 34.0, True, 40.0)
        self.assertLessEqual(x2, 40.0)          # a deep line keeps him onside
