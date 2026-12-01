-- Advent calendar order shuffled (S-53, the user, 1 Dec 2026: "apart from day 12 and 24, randomise the order"). Door 1 was already opened
-- today, so it stays too; doors 2-11 and 13-23 get the same 21 items in a random order (no item on two days running). Only advent_days changes:
-- nobody has opened any of these doors, and the items' effects (Santa hats, the festive goal, the kit unlock) follow the item, not the door.
-- NOTE: 0103 upserts the original order, so never re-run 0103 after this one. Safe to re-run.

update public.advent_days a set item = v.item, amount = v.amount
from (values
  (2, 'golden_boots', 1),
  (3, 'keeper_gloves', 1),
  (4, 'goal_graphic', 1),
  (5, 'deadball_socks', 1),
  (6, 'sports_drink', 1),
  (7, 'coins', 250),
  (8, 'deadball_socks', 1),
  (9, 'keeper_gloves', 1),
  (10, 'golden_boots', 1),
  (11, 'oranges', 1),
  (13, 'coins', 500),
  (14, 'team_talk', 1),
  (15, 'sports_drink', 1),
  (16, 'oranges', 1),
  (17, 'coins', 250),
  (18, 'sports_drink', 1),
  (19, 'coins', 250),
  (20, 'santa_hats', 1),
  (21, 'team_talk', 1),
  (22, 'kit_slot', 1),
  (23, 'coins', 500)
) as v(day, item, amount)
where a.day = v.day
  and not exists (select 1 from public.advent_opens o where o.day = a.day);
