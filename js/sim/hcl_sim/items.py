"""Match items from the Advent calendar (S-53), and the Boosted Captain (S-33), as rating changes on a team's players.

A team sheet's `items` is {item: target}: a player id for the Sports drink and Golden boots, true for the rest. The engine uses an item only
when it can (its player is in the XI, a keeper is in goal...), and reports the ones it used in the match file (output.team_block), so an
item that couldn't play is not spent.

    sports_drink     one player +0.5 offence and defence, all match
    keeper_gloves    the keeper in goal at kick-off +1 defence, all match
    golden_boots     one forward or midfielder +1 offence, all match
    golden_captain   the captain +2 offence and defence and everyone else in the squad +0.5, all match (the finale, the user 1 Dec 2026);
                     never the Boosted Captain's drop (it replaces a boost on the same sheet)
    oranges          the whole team +0.2 offence and defence in the second half
    team_talk        the whole team +0.3 offence and defence from the 75th minute while losing
    deadball_socks   penalties and direct free kicks hit as if the taker had +1 offence (Match._shoot)

Every change is in rating points (the 1-10 offence and defence of the league), turned into attributes by ratings.derive, as the Boosted
Captain's +1 always was. Changes add up (a boosted captain with a Sports drink is +1.5). Nothing here uses the match's random numbers, so a
match without items or a boost plays exactly as before.
"""

from . import ratings

ITEMS = ('sports_drink', 'keeper_gloves', 'golden_boots', 'golden_captain', 'oranges', 'team_talk', 'deadball_socks')
PICKED = ('sports_drink', 'golden_boots')          # the items that name a player
ORANGES = 0.2
TALK = 0.3
TALK_FROM_MINUTE = 75
BOOST_DROP = -0.5
GOLDEN_CAPTAIN = 2.0
GOLDEN_TEAM = 0.5   # everyone but the captain, bench included (1 Dec 2026: 110-match test, wins 52 -> 67% v an equal side; the old +2 alone was worth no more than a boost)
DEADBALL_FINISHING = 0.0475   # what +1 offence adds to finishing (ratings.derive: 0.95 x 5 points per rating point), as a fraction


def clean(picks):
    """The sheet's items as {item: target}, keeping only known items with a sensible target."""
    out = {}
    if not isinstance(picks, dict):
        return out
    for k, v in picks.items():
        if k not in ITEMS:
            continue
        if k in PICKED:
            if isinstance(v, (str, int)) and not isinstance(v, bool) and str(v):
                out[k] = str(v)
        elif v is True:
            out[k] = True
    return out


class Mods:
    """A team's rating changes: fixed ones per player (`static`) and ones that come and go during the match (`dyn`, name -> (offence,
    defence, ids spared)). refresh() gives every player of the team (on the pitch or on the bench) the attributes for his total change."""

    def __init__(self, team, squad, attributes, form):
        self.rows = {str(s['id']): s for s in squad}
        self.over = attributes or {}
        self.form = form
        self.plain = {str(p.id): dict(p.attrs) for p in team.players + team.bench}   # as built: no change, form applied
        self.static = {}
        self.dyn = {}
        self.cache = {}
        self.key = {}
        self.next = 60.0
        self.oranges = self.talk = self.deadball = False
        self.talk_minutes = 0

    def add(self, pid, off, dfn):
        o, d = self.static.get(str(pid), (0.0, 0.0))
        self.static[str(pid)] = (o + off, d + dfn)

    def set(self, name, change):
        """Turns a team-wide change on ((offence, defence, spared ids)) or off (None). True when it changed."""
        if self.dyn.get(name) == change or (change is None and name not in self.dyn):
            return False
        if change is None:
            del self.dyn[name]
        else:
            self.dyn[name] = change
        return True

    def total(self, pid):
        o, d = self.static.get(pid, (0.0, 0.0))
        for off, dfn, spared in self.dyn.values():
            if pid not in spared:
                o, d = o + off, d + dfn
        return round(o, 2), round(d, 2)

    def attrs_for(self, pid, change):
        if change == (0.0, 0.0) or pid not in self.rows:
            return self.plain[pid]
        got = self.cache.get((pid, change))
        if got is None:
            row = self.rows[pid]
            shifted = dict(row)
            for k, c in zip(('offense', 'defense'), change):
                base = row.get(k)
                shifted[k] = max(1.0, min(10.0, (5.0 if base is None else float(base)) + c))
            got = ratings.derive(shifted, self.over.get(row['id']))
            if self.form:
                from .teams import FORM_ATTRS
                for k in FORM_ATTRS:
                    if k in got:
                        got[k] = round(max(1.0, min(99.0, got[k] * (1 + self.form))), 1)
            self.cache[(pid, change)] = got
        return got

    def refresh(self, team, physical=True):
        for p in team.players + team.bench:
            pid = str(p.id)
            change = self.total(pid)
            if self.key.get(pid, (0.0, 0.0)) == change and pid in self.key:
                continue
            self.key[pid] = change
            attrs = dict(self.attrs_for(pid, change))
            if p.is_gk and p.position != 'GK':   # an emergency keeper keeps his minimum goalkeeping (Match._emergency_keeper)
                for a in ('reflexes', 'handling', 'gk_positioning', 'diving'):
                    attrs[a] = max(attrs.get(a, 0.0), 25.0)
            p.attrs = attrs
            if physical:
                p.setup_physical()


def setup(team, squad, attributes, form, boosted, picks):
    """Sets team.mods, team.items (the items that will play: {item: player id or true}) and team.boost. Leaves all three as they were
    (None, {}, None) when the sheet has no boost and no item that can play, so such a team is built exactly as before."""
    picks = clean(picks)
    by = {str(p.id): p for p in team.players}
    cap = by.get(str(team.captain)) if team.captain else None
    used = {}
    m = Mods(team, squad, attributes, form)
    if 'golden_captain' in picks and cap:
        for p in team.players + team.bench:
            up = GOLDEN_CAPTAIN if p is cap else GOLDEN_TEAM
            m.add(p.id, up, up)
        used['golden_captain'] = str(cap.id)
        boosted = False                       # the Golden Captain is the better boost and never drops the team
    if boosted and cap:
        m.add(cap.id, 1.0, 1.0)
        team.boost = {'captain': cap, 'down': False, 'low_minutes': 0}
    sd = picks.get('sports_drink')
    if sd in by:
        m.add(sd, 0.5, 0.5)
        used['sports_drink'] = sd
    gb = picks.get('golden_boots')
    if gb in by and by[gb].position in ('FWD', 'MID'):
        m.add(gb, 1.0, 0.0)
        used['golden_boots'] = gb
    if 'keeper_gloves' in picks:
        gk = next((p for p in team.players if p.slot == 'GK'), None)
        if gk is not None:
            m.add(gk.id, 0.0, 1.0)
            used['keeper_gloves'] = str(gk.id)
    for k in ('oranges', 'team_talk', 'deadball_socks'):
        if k in picks:
            used[k] = True
    if not used and not team.boost:
        return
    m.oranges, m.talk, m.deadball = 'oranges' in used, 'team_talk' in used, 'deadball_socks' in used
    team.mods, team.items = m, used
    m.refresh(team, physical=False)           # Match() sets up the physical side of every player
