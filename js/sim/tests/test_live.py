"""Live matches (hcl_sim/live.py). Run with:  python -m unittest tests.test_live -v   (from js/sim)"""

import json
import unittest

from hcl_sim import output, teams
from hcl_sim.engine import Match
from hcl_sim.live import MAX_SUBS, build_live
from hcl_sim.validate import validate
from tests.test_engine import synthetic_league


def league(bench=False):
    out = synthetic_league()
    if bench:
        n = 200
        for code in ('AAA', 'BBB'):
            for pos in ('GK', 'DEF', 'DEF', 'MID', 'MID', 'FWD', 'FWD'):
                pid = f'{n:04d}'
                out['players'][pid] = {'id': pid, 'name': f'Bench {pid}', 'team': code, 'position': pos, 'offense': 4, 'defense': 4}
                n += 1
    return out


def play_out(m, each=None, step=20):
    until = 0
    while m.status != 'full_time':
        if m.status in ('lobby', 'half_time'):
            m.kick_off()
        until = m.t + step
        m.advance(until)
        if each:
            each(m)
    return m


class Live(unittest.TestCase):
    def test_untouched_it_is_the_same_match_as_a_simulation(self):
        lg = league()
        sim = Match(teams.build_team(lg, 'AAA'), teams.build_team(lg, 'BBB'), seed=5, fps=4).run()
        live = play_out(build_live(lg, 'AAA', 'BBB', 5, fatigue=1))
        self.assertEqual(sim.score, live.score)
        self.assertTrue(sim.frames == live.frames)   # not assertEqual: the diff of two long matches takes minutes

    def test_the_broadcast_view_is_told_each_stoppage(self):
        """Where play restarts, and a moment it never restarts before: a replay is fitted into that time."""
        m, stops, play, frames = build_live(league(), 'AAA', 'BBB', 5, fps=5), [], [], []
        m.kick_off()
        while m.t < 1500:
            m.advance(m.t + 2.25)
            news = m.news()
            stops += news['stops']
            play += news['play']
            frames += news['frames']
            self.assertEqual(news['periods'][0]['start_t'], 0)
        self.assertGreater(len(stops), 10)
        self.assertEqual([e['id'] for e in play], list(range(len(play))))
        for s, after in zip(stops, stops[1:]):
            live = [f[0] / 10 for f in frames if s['t'] + 0.3 < f[0] / 10 < after['t'] and f[5]]
            if live:
                self.assertGreaterEqual(live[0] + 0.21, s['at'])

    def test_live_3d_is_told_how_the_ball_was_played(self):
        """Body part, aim and what a save was reach the play messages, and only on the events that have them."""
        lg = league()
        for p in lg['players'].values():
            p['offense'] = p['defense'] = 10 if p['team'] == 'AAA' else 2   # one side far stronger, so there are goals
        m, play = build_live(lg, 'AAA', 'BBB', 6, fps=2), []
        m.kick_off()
        while m.t < 1500:
            m.advance(m.t + 2.25)
            play += m.news()['play']
        extra = ('body', 'header', 'height', 'end_x', 'end_y', 'end_z', 'result')
        for e in play:
            full = m.events[e['id']]
            for k in extra:
                self.assertFalse(k in e and e[k] is None)
            if e['type'] == full['type'] == 'pass':
                self.assertEqual([e.get(k) for k in extra], [full.get(k) for k in extra])
                self.assertIn('end_x', e)
            elif e['type'] == 'shot':
                self.assertIn(e['body'], ('head', 'foot'))
            elif e['type'] == 'save':
                self.assertIn(e['result'], ('caught', 'parried'))
            if e['type'] == 'goal':
                self.assertEqual(e['score'], full['score'])
                self.assertEqual(e.get('shot'), full['shot'])
            if e['type'] in ('take_on', 'tackle', 'aerial_duel'):
                self.assertIs(e['won'], full['won'])   # a False is sent too
            if e['type'] == 'shot':
                self.assertEqual(e.get('speed'), full.get('speed'))
        self.assertTrue(any(e.get('won') is False for e in play))
        self.assertTrue(any(e['type'] == 'goal' for e in play))
        self.assertTrue(any(e.get('header') for e in play))
        self.assertTrue(any(e['type'] == 'shot' for e in play))
        self.assertTrue(any(e['type'] == 'save' for e in play))

    def test_a_managed_match(self):
        m = build_live(league(bench=True), 'AAA', 'BBB', 9)
        m.auto = [False, True]
        # The lobby: a new shape and a change to the line-up, neither counts as a substitution.
        self.assertEqual(m.command(0, {'kind': 'formation', 'value': '3-5-2'}), '')
        off, on = next(p for p in m.home.players if p.position == 'FWD'), next(p for p in m.home.bench if p.position == 'FWD')
        self.assertEqual(m.command(0, {'kind': 'sub', 'off': off.id, 'on': on.id}), '')
        self.assertIn(on, m.home.players)
        self.assertEqual(m.subs_used, [0, 0])
        self.assertEqual([p.idx for p in m.players], list(range(22)))

        frames, events, asked, minute = [], [], [], set()

        def each(m):
            nonlocal frames, events
            news = m.news()
            frames += news['frames']
            events += news['events']
            json.dumps(m.state())
            now = int(m._game_minute())
            if now >= 20 and 'a' not in minute:
                minute.add('a')
                m.command(0, {'kind': 'tactics', 'values': {'tempo': 1, 'pressing': 9, 'bad': 1}})
                self.assertEqual(m.home.tactics['pressing'], 1.0)   # the slider as set; tactic() scales it by tactic_span
                self.assertEqual(m.command(0, {'kind': 'formation', 'value': '4-4-2'}), '')
                a, b = [p for p in m.home.active() if not p.is_gk][:2]
                slots = a.slot, b.slot
                self.assertEqual(m.command(0, {'kind': 'switch', 'player': a.id, 'with': b.id}), '')
                self.assertEqual((b.slot, a.slot), slots)
                m.command(0, {'kind': 'instruction', 'player': a.id, 'value': 'careful'})
            if now >= 30 and m.status == 'play' and len(asked) < 8:
                out = next(p for p in m.home.active() if not p.is_gk and str(p.id) not in asked and not any(p.id == x[0] for x in m.pending[0]))
                sub = next((p for p in m.home.bench if p.position != 'GK' and not any(p.id == x[1] for x in m.pending[0])), None)
                if sub:
                    asked.append(m.command(0, {'kind': 'sub', 'off': out.id, 'on': sub.id}))

        play_out(m, each)
        self.assertEqual(m.subs_used[0], MAX_SUBS)
        self.assertTrue(any('used' in a for a in asked))
        self.assertGreater(m.subs_used[1], 0)      # the computer changes its own side
        self.assertEqual(m.home.mood, 0.0)
        self.assertLess(min(p.energy for p in m.home.active()), 0.8)   # they tire
        self.assertTrue({r[0]: r for r in frames}.keys() == {r[0] for r in m.frames})   # every moment was sent (the last one of a half can be sent twice)
        self.assertEqual(sum(e['type'] == 'goal' for e in events), sum(m.score))
        self.assertTrue(m.command(0, {'kind': 'tactics', 'values': {}}))
        data = output.build(m)
        rep = validate(data)
        self.assertTrue(rep['ok'], rep['problems'][:5])

    def test_a_substitution_is_walked(self):
        """The player going off reaches the halfway line, his replacement waits there until then, and play waits for both."""
        m = build_live(league(bench=True), 'AAA', 'BBB', 12, fps=5)
        m.auto = [False, False]
        m.kick_off()
        m.advance(300)
        outs = [p for p in m.home.active() if not p.is_gk][:2]
        subs = [p for p in m.home.bench if p.position != 'GK'][:3]
        for a, b in zip(outs, subs):
            m.command(0, {'kind': 'sub', 'off': a.id, 'on': b.id})
        while m.subs_used[0] < 2:
            m.advance(m.t + 0.1)
        told = [e for e in m.events if e['type'] == 'substitution']
        self.assertGreaterEqual(told[1]['t'] - told[0]['t'], 11.9)   # one board after the other
        met = [False, False]
        while m.t < told[1]['until'] - 0.2:
            m.advance(m.t + 0.1)
            self.assertEqual(m.phase, 'dead')
            for i, (a, b) in enumerate(zip(outs, subs)):
                met[i] = met[i] or (abs(a.y) < 1.2 and 55 < a.x < 63)
                if not met[i]:
                    self.assertEqual((b.x, b.y), b.seat)
        self.assertEqual(met, [True, True])
        self.assertTrue(all(b.y > 0 for b in subs[:2]))
        while m.status == 'play':
            m.advance(m.t + 20)
        late = next(p for p in m.home.active() if not p.is_gk)
        m.command(0, {'kind': 'sub', 'off': late.id, 'on': subs[2].id})
        m.kick_off()
        m.advance(m.t + 1)
        e = next(e for e in m.events if e.get('reason') == 'half_time')
        self.assertEqual((e['player'], e['period'], m.phase), (subs[2].id, 2, 'dead'))
        self.assertEqual((subs[2].x, subs[2].y), subs[2].seat)

    def test_told_to_get_forward_or_stay_back(self):
        # How far ahead of his own team-mates he plays, on the ball: his place on the pitch alone depends too much on how the match goes.
        def ahead(told):
            m = build_live(league(), 'AAA', 'BBB', 3)
            m.auto = [False, False]
            p = next(p for p in m.home.players if p.line == 'MID')
            if told:
                m.command(0, {'kind': 'instruction', 'player': p.id, 'value': told})
            m.kick_off()
            xs = []
            while m.t < 900:
                m.advance(m.t + 1)
                if m.possession is m.home and m.phase == 'play':
                    mates = [q for q in m.home.active() if not q.is_gk and q is not p]
                    xs.append(m.home.to_att(p.x, p.y)[0] - sum(m.home.to_att(q.x, q.y)[0] for q in mates) / len(mates))
            return sum(xs) / len(xs)
        back, plain, forward = ahead('back'), ahead(None), ahead('forward')
        self.assertLess(back, plain - 2)
        self.assertGreater(forward, plain + 2)


if __name__ == '__main__':
    unittest.main()
