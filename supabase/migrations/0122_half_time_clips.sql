-- Half-time clips (the user, 10 Dec 2026): a club's own video at half-time of its home matches. Safe to re-run.
-- Private: only a signed-in manager can load a clip, and only the league office can add, replace or remove one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', false, 10485760, array['video/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists clips_read on storage.objects;
create policy clips_read on storage.objects for select to authenticated using (bucket_id = 'clips');
drop policy if exists clips_insert on storage.objects;
create policy clips_insert on storage.objects for insert to authenticated with check (bucket_id = 'clips' and public.is_office());
drop policy if exists clips_update on storage.objects;
create policy clips_update on storage.objects for update to authenticated using (bucket_id = 'clips' and public.is_office()) with check (bucket_id = 'clips' and public.is_office());
drop policy if exists clips_delete on storage.objects;
create policy clips_delete on storage.objects for delete to authenticated using (bucket_id = 'clips' and public.is_office());
