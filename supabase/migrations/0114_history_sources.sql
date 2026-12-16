-- 0114: where a History trophy's winner comes from, so Editor -> History can fill in the season being played from its results.
--   final  = the league's Grand Final (winner and runner-up)
--   shield = top of the table once every league match is played (one holder)
--   spoon  = bottom of the table at the same point (one holder)
--   cup    = the final of this season's cup with the same name (for example the Summer Cup)
--   null   = filled in by hand
-- Additive: older pages ignore the column.
alter table public.history_competitions add column if not exists source text
  check (source is null or source in ('final', 'shield', 'spoon', 'cup'));

update public.history_competitions set source = 'final'  where source is null and name = 'Regular Season';
update public.history_competitions set source = 'shield' where source is null and name ilike '%shield%';
update public.history_competitions set source = 'spoon'  where source is null and name ilike '%spoon%';
update public.history_competitions set source = 'cup'    where source is null and name = 'Summer Cup';
