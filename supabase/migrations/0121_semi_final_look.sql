-- The league Semi-final look, and the finals rounds wearing their own looks (the user, 10 Dec 2026). Data only. Safe to re-run.
insert into public.looks (key, name, settings) values ('semi_final', 'Semi-final', '{"accent":"#f5c542","banner":"SEMI-FINAL","theme":{"bg":["#1c2b4d","#070c18"],"edge":"#f5c542","ink":"#fff8e1","score":["#ffe9a8","#f5c542"],"plate":["#ffe08a","#f5c542"],"plateInk":"#2a1d00","glow":"#f5c542","clock":"#f5c542","clockInk":"#1b1400","fx":["shine","sparkle"],"art":"beams","spill":"gold"}}'::jsonb)
on conflict (key) do nothing;
-- Only where the round still wears the general Finals look, so a look picked by hand is kept.
update public.rounds set look = 'semi_final' where kind = 'finals' and look = 'finals' and name ~* 'semi' and name !~* 'cup';
update public.rounds set look = 'third_place' where kind = 'finals' and look = 'finals' and name ~* 'third';
