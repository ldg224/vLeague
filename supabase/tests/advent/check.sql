begin;
{PRE}
create temp table out (k text, v text) on commit drop;
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-4000-8000-00000000a001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'advent-test@example.invalid');
update public.profiles set club = 'TUR' where id = '00000000-0000-4000-8000-00000000a001';
delete from public.advent_opens where club = 'TUR' and day >= {DAY};   -- as if that day were today: nothing opened yet from it on (rolled back)
delete from public.club_items where club = 'TUR' and split_part(source, ':', 1) = 'advent' and split_part(source, ':', 2)::int >= {DAY};
create or replace function public.advent_today() returns int language sql stable as $$ select {DAY} $$;
grant select, insert on out to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000a001","role":"authenticated"}', true);
insert into out select 'state_before', count(*) filter (where item is not null)::text from public.advent_state();
do $$ begin perform public.advent_open({PREV}); insert into out values ('open1', 'ok'); exception when others then insert into out values ('open1', sqlerrm); end $$;
do $$ begin perform public.advent_open({NEXT}); insert into out values ('open3', 'ok'); exception when others then insert into out values ('open3', sqlerrm); end $$;
do $$ begin perform public.advent_open({DAY}); insert into out values ('open2', 'ok'); exception when others then insert into out values ('open2', sqlerrm); end $$;
do $$ begin perform public.advent_open({DAY}); insert into out values ('open2again', 'ok'); exception when others then insert into out values ('open2again', sqlerrm); end $$;
insert into out select 'coins', coins::text from public.stakes_wallets where user_id = auth.uid();
insert into out select 'state_after', string_agg(day || '=' || coalesce(item, '?'), ',') from public.advent_state() where day <= 3;
insert into out select 'items', count(*)::text from public.club_items where club = 'TUR' and source = 'advent:{DAY}';
insert into out select 'allowance', public.my_boost_allowance()::text;
do $$ begin insert into public.club_items (club, item, source) values ('TUR', 'boost_plus', 'hack'); insert into out values ('direct_insert', 'ALLOWED'); exception when others then insert into out values ('direct_insert', 'blocked'); end $$;
do $$ begin perform 1 from public.advent_days; insert into out values ('read_days', 'ALLOWED'); exception when others then insert into out values ('read_days', 'blocked'); end $$;
do $$ begin perform 1 from public.advent_club_days; insert into out values ('read_deal', 'ALLOWED'); exception when others then insert into out values ('read_deal', 'blocked'); end $$;
do $$ begin perform public.advent_deal('TUR'); insert into out values ('call_deal', 'ALLOWED'); exception when others then insert into out values ('call_deal', 'blocked'); end $$;
reset role;
-- 0109: what the door gave matches the club's own deal (an item, or coins into the wallet)
insert into out select 'gave_deal', case when cd.item = 'coins' then (case when not exists (select 1 from public.club_items i where i.club = 'TUR' and i.source = 'advent:{DAY}') then 'ok' else 'item given for coins' end)
  else coalesce((select case when i.item = cd.item then 'ok' else 'wrong item ' || i.item end from public.club_items i where i.club = 'TUR' and i.source = 'advent:{DAY}'), 'no item') end
  from public.advent_club_days cd where cd.club = 'TUR' and cd.day = {DAY};
insert into out select 'gave_item', item from public.club_items where club = 'TUR' and source = 'advent:{DAY}';
select k, v from out;
rollback;
