-- S-60: the league bot's chats are kept. One row per chat, its messages as jsonb.
-- Only the person who wrote a chat can read, change or delete it. The office's record
-- of questions and answers stays in ask_log (0146); deleting a chat does not touch it.

create table if not exists public.ask_chats (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 80),
  messages   jsonb not null default '[]'
             check (jsonb_typeof(messages) = 'array' and octet_length(messages::text) <= 600000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ask_chats_user_idx on public.ask_chats (user_id, updated_at desc);

alter table public.ask_chats enable row level security;

drop policy if exists ask_chats_own on public.ask_chats;
create policy ask_chats_own on public.ask_chats for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.ask_chats from anon, public;
grant select, insert, update, delete on public.ask_chats to authenticated;

-- A new message moves a chat to the top of the list; a new name does not.
create or replace function public.ask_chats_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.messages is distinct from old.messages then new.updated_at := now(); end if;
  return new;
end $$;

drop trigger if exists ask_chats_touch on public.ask_chats;
create trigger ask_chats_touch before update on public.ask_chats
  for each row execute function public.ask_chats_touch();

-- The newest 50 chats per person are kept (free database space).
create or replace function public.ask_chats_trim() returns trigger
language plpgsql set search_path = public as $$
begin
  delete from public.ask_chats
   where user_id = new.user_id
     and id in (select id from public.ask_chats where user_id = new.user_id
                order by updated_at desc, created_at desc offset 50);
  return null;
end $$;

drop trigger if exists ask_chats_trim on public.ask_chats;
create trigger ask_chats_trim after insert on public.ask_chats
  for each row execute function public.ask_chats_trim();
