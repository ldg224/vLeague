-- Fans get no emails (user, 17 Dec 2026: "turn off emails for non-managers"). mail_accounts is the list every vLeague email is queued from
-- (reminders, line-ups, the weekly round-up, news, draft, the office digest), so a fan account (migration 0132) is left out of it here.
-- Sign-in emails (confirm your email, reset your password) come from Supabase Auth and still reach everyone.
create or replace view public.mail_accounts with (security_invoker = true) as
  select u.id as user_id, u.email, p.role, p.club, coalesce(s.prefs, '{}'::jsonb) as prefs,
         coalesce(p.display_name, split_part(u.email, '@', 1)) as name
  from auth.users u
  join public.profiles p on p.id = u.id
  left join public.user_settings s on s.user_id = u.id
  where u.email is not null and u.email_confirmed_at is not null and u.last_sign_in_at is not null
    and p.role in ('manager', 'office');
