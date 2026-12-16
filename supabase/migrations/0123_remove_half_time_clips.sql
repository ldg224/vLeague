-- Undo 0122 (the user, 10 Dec 2026): no half-time clips. The video and the empty `clips` bucket are removed through the Storage API. Safe to re-run.
drop policy if exists clips_read on storage.objects;
drop policy if exists clips_insert on storage.objects;
drop policy if exists clips_update on storage.objects;
drop policy if exists clips_delete on storage.objects;
