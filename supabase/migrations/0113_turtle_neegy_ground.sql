-- Round 20 Turtle v Neegy moves to Neegy's ground (2 Dec 2026, the user). Data only. Safe to re-run: it does nothing once applied.
-- Both league meetings were at Turtle's ground (Round 6, played 2 Dec, and Round 20), leaving TUR 11 home games and NGY 9. Now every pair meets
-- once at each ground and every club has 10 home games. Date, kick-off and round stay the same; nothing played, no Stakes lines. Longest home or
-- away run after the change: TUR 3, NGY 4.

update public.fixtures
set home = 'NGY', away = 'TUR', home_kit = null, away_kit = null
where id = 'r20-tur-ngy' and home = 'TUR' and away = 'NGY'
  and not exists (select 1 from public.results r where r.fixture = 'r20-tur-ngy');
