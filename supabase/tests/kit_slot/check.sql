begin;
{MIGRATION}
{MIGRATION}
create temp table out (k text, v text) on commit drop;
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-4000-8000-00000000a106', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'kit-slot-test@example.invalid');
update public.profiles set club = 'TUR' where id = '00000000-0000-4000-8000-00000000a106';
delete from public.club_items where club = 'TUR' and item = 'kit_slot';
grant select, insert on out to authenticated;
-- Without the +1 kit unlock: the fourth special can't be saved or worn; the first three still can.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000a106","role":"authenticated"}', true);
do $$ begin insert into public.club_kits (club, slot, design) values ('TUR', 'special4', '{"v":1}') on conflict (club, slot) do update set design = excluded.design; insert into out values ('kit4_without', 'ALLOWED'); exception when others then insert into out values ('kit4_without', sqlerrm); end $$;
do $$ begin insert into public.club_kits (club, slot, design) values ('TUR', 'special3', '{"v":1}') on conflict (club, slot) do update set design = excluded.design; insert into out values ('kit3_without', 'ok'); exception when others then insert into out values ('kit3_without', sqlerrm); end $$;
do $$ begin insert into public.club_kits (club, slot, design) values ('TUR', 'special5', '{"v":1}'); insert into out values ('kit5', 'ALLOWED'); exception when others then insert into out values ('kit5', 'blocked'); end $$;
do $$ begin update public.team_sheets set kit = 'special4' where club = 'TUR'; insert into out values ('sheet4_without', 'ALLOWED'); exception when others then insert into out values ('sheet4_without', sqlerrm); end $$;
do $$ begin update public.team_sheets set kit = 'special3' where club = 'TUR'; insert into out values ('sheet3_without', 'ok'); exception when others then insert into out values ('sheet3_without', sqlerrm); end $$;
do $$ begin perform 1 from public.club_has_kit_slot('TUR'); insert into out values ('call_helper', 'ALLOWED'); exception when others then insert into out values ('call_helper', 'blocked'); end $$;
reset role;
do $$ begin insert into public.submitted_sheets (club, week, sheet) values ('TUR', 10, '{"kit":"special4"}') on conflict (club, week) do update set sheet = excluded.sheet; insert into out values ('submit4_without', 'ALLOWED'); exception when others then insert into out values ('submit4_without', sqlerrm); end $$;
-- With it (door 18 opened): all three work, and a locked sheet can wear it.
insert into public.club_items (club, item, source) values ('TUR', 'kit_slot', 'kit-slot-test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000a106","role":"authenticated"}', true);
do $$ begin insert into public.club_kits (club, slot, design) values ('TUR', 'special4', '{"v":1}') on conflict (club, slot) do update set design = excluded.design; insert into out values ('kit4_with', 'ok'); exception when others then insert into out values ('kit4_with', sqlerrm); end $$;
do $$ begin update public.team_sheets set kit = 'special4' where club = 'TUR'; insert into out values ('sheet4_with', 'ok'); exception when others then insert into out values ('sheet4_with', sqlerrm); end $$;
reset role;
do $$ begin insert into public.submitted_sheets (club, week, sheet) values ('TUR', 10, '{"kit":"special4"}') on conflict (club, week) do update set sheet = excluded.sheet; insert into out values ('submit4_with', 'ok'); exception when others then insert into out values ('submit4_with', sqlerrm); end $$;
do $$ begin update public.week_sheets set kit = 'special4' where club = 'TUR'; update public.fixtures set home_kit = 'special4' where home = 'TUR'; insert into out values ('locked4', 'ok'); exception when others then insert into out values ('locked4', sqlerrm); end $$;
select k, v from out;
rollback;
