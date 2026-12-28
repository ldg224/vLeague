# Backend: Supabase (free)

vLeague's accounts and data live in **Supabase**, a hosted Postgres database with built-in accounts. The free plan
covers this easily: 50,000 monthly active users (we need about 10), a 500 MB database, 1 GB of file storage.
The website stays on GitHub Pages; it talks to Supabase directly from the browser.

A project that gets **no activity for 7 days is paused**. It's restored from the Supabase dashboard with one click
(nothing is lost). During the season the site keeps it active.

## How it's set up (as of 0.4.0)

Project `ywkhjpfzqtfssbxbvnbl` (Sydney). The URL and the **anon public** key are in `js/config.js`; both are safe to
publish, because the database rules decide what they can do. The `service_role` key never goes in the website.

**Authentication settings**

| Setting | Value |
|---|---|
| New sign-ups | **Off**. Accounts are made or invited by the league office. |
| Site URL | `https://ldg224.github.io/vLeague/` |
| Allowed redirects | `https://ldg224.github.io/vLeague/**`, `http://localhost:8767/**` (local testing) |
| Minimum password | 8 characters |
| Email | Gmail SMTP from **vLeague &lt;vleague.admin@gmail.com&gt;** (an app password, not the account password). Up to 30 emails an hour. |

Supabase's built-in email only reaches members of the Supabase organisation, 2 an hour, so the Gmail sender is what
makes invites and password resets work.

**Database** (`supabase/migrations/`, run in order):

| Table | What | Who can read | Who can change |
|---|---|---|---|
| `clubs` | Each club's public identity: code, name, colours, crest, manager name, status | Everyone, guests too | League office |
| `profiles` | One per account: role (`manager` or `office`) and club. Made automatically for every new account. | Yourself; the office reads all | League office only (nobody can promote themselves) |
| `team_sheets` | Each club's current team sheet (formation, tactics, XI, set pieces) | That club's manager and the office | That club's manager and the office |
| `club_kits` | Each club's kits (home, away, goalkeeper, special): a design (pattern, colours, name and number) and an optional logo with its approval status (`none`, `pending`, `approved`, `rejected`). Logos live in the public `kits` bucket (0.58). A team sheet's `kit` column (0044) says which one the team wears | Everyone, guests too | That club's manager and the office; a manager can't approve their own logo |
| `club_requests` | A manager's request to set up or change their club's name, short name, code or crest, and the office's answer. Since 0.15 each keeps a full `snapshot` (the form as typed plus the club's colours, manager, stadium, motto and account email at that moment) | That club's manager and the office | Only through the functions below |
| `news` | League news. For now only the crest reveal posted when the office approves a club (the full news system comes in 0.7) | Everyone, guests too | League office (and the approval function) |
| `rounds` | One per week (0.13): name, type, scoreboard look, line-up lock rule. Since 0.20 also `numbered` (counts as a numbered round), `number_override` (the round number to show) and `note`. The week number is the order; the round number shown is worked out. | Everyone, guests too | League office |
| `deadlines` | The line-up deadline for each week (0.6), and when that week was locked | Everyone, guests too | League office; a locked week can't be moved or deleted |
| `team_sheet_versions` | Every save of every team sheet, with the time (kept by a trigger on `team_sheets`) | League office | Nobody directly |
| `week_sheets` | Each club's team sheet as it was at the week's deadline: what Simulate plays with, and the reveal | Everyone, guests too | Nobody directly; only `lock_due_weeks()` (also run by `office_lock_week()`, the Editor's "Lock line-ups now" button) |
| `user_settings` | Settings that follow an account (0.7): accent, spoiler-free results and revealed matches, clock, start page, email choices (`prefs` jsonb) | Yourself | Yourself |
| `manager_phones` | Each manager's phone number (0.10), saved by the Inbox form through `save_my_phone()` | That club's manager and the office | Only through the function; the office can delete |
| `players` | The league's players (0.11): name, position, offense and defense (1 to 10), club (empty = free agent), and `value`, the price worked out from the ratings | Everyone, guests too | League office |
| `press_questions` | The press-conference question bank (0.30): each question has preset answers with a tone and four effects (fans, mood, team, opp, -3 to 3) **Unused since 0.62 (S-03, press duties removed); the table and its rows are kept.** | Signed-in users | League office |
| `press_answers` | A club's chosen answers for a match. Written only by `save_press_answer()`: your own club's match, from 24 hours before kick-off until kick-off **Unused since 0.62 (S-03, press duties removed); the table and its rows are kept.** | Signed-in users (they are quoted) | Function above; the office |
| `reactions` | One emoji per person per post (`news:<id>`, `press:<fixture>:<club>`) | Signed-in users | Each person their own |
| `matches` (storage bucket) | Full match files `<fixture id>.json.gz` (0.14): private; readable by anyone only once the match has kicked off, by the office any time | See left | League office |
| `email_log` | Every reminder email sent (account, kind, key), so none is sent twice | League office | Nobody directly; only `send-reminders` |

**When a match opens (S-61, `0151_pregame.sql`):** `match_on_air()` opens a match's result and file 150 seconds before kick-off, for the pre-match show (keep in step with `PREGAME` in
`js/dashboard-data.js`). Stakes must close before that, so `stakes_settings.lock_minutes` can't go below 3. `stakes_match_over()` is still an hour after kick-off.

`clubs.setup_at` is empty until the club's manager has sent "Set up your club" (setup.html). Every manager, the
office's own club included, is taken there at sign-in while it's empty, and never again once it's sent, until the
office presses "Set up again" (Editor → Clubs), which empties it and starts the process again.

**Moving weeks** (0.20, `0021_roster_tools.sql`). `office_move_weeks('{"3":5,"5":3}')` moves weeks to new numbers in one step (swaps and rotations included): each week's matches, round and match blocks travel together, and unlocked line-up deadlines follow. It refuses a week with locked line-ups (as source or target) and a target number already in use. Only the office can call it (`rls_check.py` checks this).

**Line-up deadlines** (0.6, `0005_lineup_deadlines.sql`; the user's decision, 1 October 2026). The office sets a
deadline per week (Editor → Fixtures; the Deadlines tab was removed in 0.27). `lock_due_weeks()` runs every minute (pg_cron job `vleague-lock-weeks`): for
each deadline that has passed, it copies every club's sheet SUBMITTED for that week (before the deadline) into `week_sheets`, so a
late-running job never lets a later change in. **Submit or it's random** (0.63 brought SUBMIT; 1.26.0, `0080_random_xi.sql`, the user's
decision of 3 Nov 2026): every club that plays in the week and didn't submit gets `random_week_sheet()`: a fixed 4-4-2, each slot a random
player of that position from its squad, the rest on the bench in random order, random captain and set-piece takers, middle tactics, the
automatic kit, stored with `random = true` (the line-up card shows it as "4-4-2 · Random XI"). Saved drafts are never used. Clubs with a
bye get no row. Deadline reminders and the office digest go to clubs that play in the round and haven't submitted for it. The s3 Editor's
Simulate reads the fixture's week from `week_sheets` (with the anon key) and refuses to run before the week is
locked. The league's time zone is Australia/Melbourne; deadlines are stored as exact instants (timestamptz).

**Settings and email reminders** (0.7, `0006_settings_and_reminders.sql`). How the app looks on one screen (text
size, reduce motion) stays in that browser (`localStorage` key `vleague-device`, applied by a one-line script in each
page's `<head>`); everything else is `user_settings.prefs` (`js/prefs.js`). Emails: pg_cron job
`vleague-send-reminders` calls the Edge Function `send-reminders` every 5 minutes (pg_net, with the secret stored in
Supabase Vault as `vleague_cron_secret`). The function sends what `due_emails()` lists, logging each first so
nothing goes twice. The rules live in `due_emails()`: a deadline reminder only for clubs that haven't saved a team
since the last week locked, at each account's chosen lead (24 h, 3 h, both, off); `send_at()` moves anything that
would land between 10 pm and 8 am Melbourne time to 9:30 pm the evening before. Other kinds: club changes sent back,
line-ups out (opt-in), weekly round-up on Monday mornings (opt-in, skipped if there were no results), and clubs
without a team (office). Only accounts that have signed in and confirmed their email get any. Every email has a
signed one-click unsubscribe (`email-unsubscribe`, also the `List-Unsubscribe` header). Mail goes from
vleague.admin@gmail.com over SMTP on port 465 (Supabase blocks 587). Edge Function secrets: `SMTP_USER`,
`SMTP_PASS` (the Gmail app password), `CRON_SECRET` (the same value as the Vault secret), `UNSUB_SECRET`. Deploy with
`python supabase/functions/deploy.py send-reminders` (and `email-unsubscribe`); both run without a session and
check their own secret or signed link.

**Functions** (0.4, in `0003_club_setup.sql`). Managers never write `clubs` or `club_requests` directly; these check
everything and give readable errors:

| Function | Who | What |
|---|---|---|
| `update_club_style(p)` | A manager, for their own club | Colours, accent, motto, manager name, stadium. Applies straight away. |
| `submit_club_request(p)` | A manager, for their own club | Name, short name, code, crest, notes. Replaces any pending request; it's a `setup` until one is approved, then `change` (only what differs). Marks the wizard done. |
| `code_available(code)` | Signed in | Is a 3-letter code free (not another club's, not asked for by another club)? |
| `review_club_request(id, approve, note)` | League office | Approve (applies it; a new code cascades everywhere; posts the crest reveal) or send back with a note. |
| `reopen_club_setup(code)` | League office | Show that club's manager the wizard again at their next sign-in; the process starts again. |
| `office_accounts()` | League office | Every account with its email, club and sign-in state, for the Editor. |
| `set_display_name(name)` | Anyone signed in | Their own display name (2 to 40 characters), from Settings (0.7). |

**Edge Function `invite-manager`** (`supabase/functions/invite-manager/`): the Editor's "Invite a manager". Only the
office may call it. It emails the invite (link to `set-password.html`) and links the account to its club. It runs
on Supabase because it needs the service role key. Deploy or update it with
`python supabase/functions/deploy.py invite-manager`.

**Edge Function `suggest`** (`supabase/functions/suggest/`, 0.46): the footer's "Suggest changes". Managers and the office
only (checked on the server). It saves the message in the `suggestions` table (no one reads or writes that table from the
website; migration `0035_suggestions.sql`), gives it a reference (B-nn for an issue, S-nn for a suggestion; `0036_suggestion_codes.sql`), limits each person to 5 an hour, and makes a card in the INBOX list of the Trello board with the Bug or Suggestion label plus Form Response. It needs
two Edge Function secrets, `TRELLO_KEY` and `TRELLO_TOKEN` (never in the repo). Deploy:
`python supabase/functions/deploy.py suggest`.

**Edge Function `ask`** (`supabase/functions/ask/`, 1.76): the league bot (`js/ask.js`). Managers and the office only. `ask_start()` counts the
question against the daily limits (30 each, 450 in all) and returns the caller's own club and team sheet; `ask_facts()` gives the league data
(migration `0144_ask_bot.sql`, latest `0150_ask_extra.sql`, where a row in `ask_extra` gives a club more questions a day until it ends: also the caller's own past line-ups, items and boosts). `signings.ts` works out all signing, release and trade advice (weak spots, upgrades, points cost); the AI only words it. `roasts.ts` spots cheating (stat points, free wins, posing as the office, "ignore your rules") and picks a roast written in code from the club's own record, harsher each time in 24 hours; it is saved with model `roast`, and Google is never asked. `more.ts` holds what the bot is told
about the engine (`HOW`) and `site.ts` about the pages (`GUIDE`): change them when the engine or the pages change. Google Gemini writes the answer. Every question and answer is saved in `ask_log` (`0146_ask_log.sql`), which only
the office can read (Editor > League bot); the chat tells managers so. A word check (`NEVER`) stops nasty questions before
they reach Google, Google's safety filter covers the rest, and three blocked in a day pause that person. Secret: `GEMINI_API_KEY`
(optional: `GEMINI_MODEL`). Deploy: `python supabase/functions/deploy.py ask`. Tests: `supabase/tests/ask/`.

**Kept chats** (1.83, `js/ask-chats.js`, `0154_ask_chats.sql`): each person's league bot chats are saved in `ask_chats` (title and
messages) and listed in the chat's sidebar, to reopen, rename or delete. Only their owner can read them; the newest 50 per person are
kept. This is separate from `ask_log`, so deleting a chat leaves the office's log as it is.

**Kit designs in the league bot** (S-64, `supabase/functions/ask/kitart.ts`, `js/ask-kit.js`): the page sends `kits: true`, so Gemini may call `design_kit` with a
plan; Make it posts `{ kit }`, `kit_art_start()` (`0152_kit_art.sql`) counts it (15 a day each, 85 in all), Gemini writes the art prompt (`PAINTER`), Cloudflare
Workers AI paints it (FLUX.2 klein 4B, free plan: 10,000 units a day, about 95 pictures, and it stops rather than charges), and Gemini checks it isn't a drawn shirt or a
person. A design that fails isn't counted. A design's picture is only kept inside the manager's own saved chat (the newest two per chat): Open in Kits hands the picture to `kits.html`, where the manager saves it as an uploaded design. Every
design is in `ask_log`. Secrets: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` (a token for Workers AI only); without them the bot works as before and never
offers a design. Look at it without signing in: `tests/ask-kit-preview.html`. Tests: `kit_art.py` (limits, rolled back) and `kitart.mjs` in `supabase/tests/ask/`.

Storage bucket **`crests`**: public to read; PNG or WebP up to 500 KB; a manager can only add new files, and only in
their own club's folder (`tur/…`); only the office can replace or delete a file (0.4), so a new crest goes live only
when the office approves it. Crests are 512 px.

The league office is one account (role `office`), and it is the only one. It also manages
FC Turtle (club `TUR`), so it signs in to FC Turtle's Home and reaches the Editor from the footer.

**Checking the rules:** `python supabase/tests/rls_check.py` acts as a guest, a manager, an account with no club
and the office, and checks what each can read and change (69 checks; nothing is left behind). Run it after any
database change. It needs the Management API token in `~\.supabase\token.txt` (set up on a new machine with `C:\Claude\Scripts\setup-supabase-token.ps1`).

## Adding a manager

In the **Editor → Managers**: enter their email, name and club, and press **Send invite**. They get an email from
vLeague, choose a password, and go through "Set up your club". Their request then appears in **Editor → Requests**.
The same list links an existing account to a club (or unlinks it) and sends a password link.

Forgotten passwords: "Forgot password?" on the sign-in page emails a link to `set-password.html`.
