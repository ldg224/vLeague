-- S-64 (27 Dec 2026): the kit designer follows a club's own colours and kits. Before this the chat was never told either, so "similar to mine" was guesswork.
--   kit_looks     one sentence on what each uploaded kit looks like, written once per picture by the `ask` function (kitart.ts). Empty: a photo or a joke, so it's
--                 left out. A new picture has a new art_path, so an old sentence is never used for it.
--   kit_facts()   every club's colours and kits with those sentences, for the function only.
-- Additive. Safe to re-run.

create table if not exists public.kit_looks (
  club     text not null,
  slot     text not null,
  art_path text not null,
  look     text not null check (length(look) <= 400),
  seen_at  timestamptz not null default now(),
  primary key (club, slot),
  foreign key (club, slot) references public.club_kits (club, slot) on update cascade on delete cascade
);
alter table public.kit_looks enable row level security;
revoke all on public.kit_looks from anon, authenticated;
grant select, insert, update on public.kit_looks to service_role;

create or replace function public.kit_facts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'colour', c.colour, 'colour2', c.colour2, 'kits',
    (select coalesce(jsonb_agg(jsonb_build_object('slot', k.slot, 'name', left(k.design->>'name', 40), 'pattern', k.design->>'pattern', 'colours', k.design->'colours',
        'art', case when k.design->>'pattern' = 'custom' then k.art_path end, 'look', l.look) order by k.slot), '[]')
      from public.club_kits k left join public.kit_looks l on l.club = k.club and l.slot = k.slot and l.art_path = k.art_path
      where k.club = c.code and (k.design->>'pattern' <> 'custom' or (k.art_path is not null and k.art_status = 'approved')))) order by c.code), '[]')
  from public.clubs c where c.status = 'active'
$$;
revoke all on function public.kit_facts() from public, anon, authenticated;
grant execute on function public.kit_facts() to service_role;
