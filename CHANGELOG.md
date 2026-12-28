# Changelog

Every published version of the vLeague app. Newest first. How versions work and how to roll back:
`docs/RELEASING.md`.

## 1.84.0 (28 Dec 2026)
Headlines: match ratings rebuilt | players judged by their position and minutes
### Changed
- Player ratings are worked out in a new way. Everyone starts at 6.5 and moves up or down with what they do, on a smooth scale from 3.0 to 10.0.
- Players are judged against what is normal for their position and the minutes they played, so defenders, goalkeepers and substitutes are rated on their own jobs.
- Live ratings during a match and the ratings saved at full time use the same sums.
- Matches already played keep the ratings they had, so season averages mix the old and new ratings for now.

No database change.

## 1.83.1 (28 Dec 2026)
Headlines: project notes brought up to date
### Changed
- The project notes for contributors now match how work is done: card IDs can be reused, the brand font is Archivo, and commits credit whichever model did the work. Nothing changes on the site.

No database change.

## 1.83.0 (28 Dec 2026)
Headlines: your league bot chats are kept | a sidebar lists them by title
### Added
- League bot chats are saved to your account, so they are still there after you close the chat, reload or sign in on another device.
- A sidebar in the chat lists your past chats with a title and date. Open one to carry on, rename it, delete it, or start a new one. On narrower screens it opens from a button in the chat's top bar.
- Only you can see your chats in that list. Your newest 50 are kept. A long chat keeps its last 40 messages and the pictures of its newest two kit designs. The office's log of questions and answers is unchanged.

Database change: `0154_ask_chats.sql` (new table `ask_chats`, already applied).

## 1.82.2 (28 Dec 2026)
Headlines: red cards get their own line on the match page
### Changed
- On the match page, players sent off are listed in their own row under the goalscorers, split by a line with a red card in the middle, each on their team's side. Live friendlies show the same.
- The small red card marks above the score are gone.

No database change.

## 1.82.1 (27 Dec 2026)
Headlines: kit designs now look like your club
### Fixed
- The league bot's kit designs follow your club. It knows your colours and what your kits look like, so "similar to mine" means just that, and colours that aren't yours stay out unless you ask for them (S-64).
- Tell it a design isn't your club and it starts again from your kits instead of tweaking the wrong one.
- The main part of a design goes across the front of the shirt, not just the sides and back.
### Changed
- You only need to say which kit you want. If you don't give a colour or theme, it uses your club's.

Database change: migration 0153 (already applied). The league bot's function is updated too.

## 1.82.0 (27 Dec 2026)
Headlines: the league bot can design you a kit
### Added
- Ask the league bot for a new kit. Say which kit and the colours, theme or pattern, tap Make it, and it paints a flat design that fits the kit template and shows it on a player you can turn. Tell it what to change, download it, or open it in Kits, where nothing changes until you save (S-64).
- Each manager can make 15 designs a day. The league has a daily total too, because the pictures are free. The bot won't draw real people.

Database change: migration 0152 (already applied). The league bot's function is updated too.

## 1.81.1 (26 Dec 2026)
Headlines: Summer Cup knockouts are at a neutral stadium
### Changed
- The Summer Cup semi-finals and Final are played at a neutral ground, vLeague Stadium, instead of the home club's. The fixtures list, the match page and its Venue card all show it (S-55).

No database change.

## 1.81.0 (25 Dec 2026)
Headlines: the Advent calendar and live match trial have finished
### Removed
- The Advent calendar: its tab on the league page and its page in the Editor. Items you won stay on your club page and still work on your team sheet all season.
- The live match trial: the banner on the Overview and the page itself. Old links go to the league page.

No database change. Edge Function `ask` updated.

## 1.80.1 (25 Dec 2026)
Headlines: red cards are listed under the score
### Added
- Red cards are listed under the score on the match page, below the goals, with the player and the minute. They show in league matches and in live friendlies (S-62).

## 1.80.0 (25 Dec 2026)
Headlines: matches kick off at the published time, and short line-ups play short
### Changed
- The football now starts at the published kick-off time. The warm-ups, line-ups, walk-out and anthem run in the 2 and a half minutes before it, with a countdown to kick-off in the corner (S-61).
- If you open a match page early, the pre-match show starts by itself.
- Pick 7 to 10 players and your club plays with those players. Empty spots are only filled when you pick fewer than 7. Someone always goes in goal, and a suspended player's spot is still filled (B-67).
- Stakes picks close 3 minutes before kick-off.
- The league bot can tell when a question is a joke or just stupid, and roasts you for what you typed. Real questions still get real answers.
### Fixed
- Goal, own goal and missed penalty icons no longer cover each other on the line-up or the momentum graph (B-70).

Migration `0151_pregame.sql`. Edge Function `ask` updated.

## 1.79.3 (25 Dec 2026)
Headlines: try to cheat the league bot and it will roast you
### Added
- Ask the league bot for stat points or free wins, pretend to be the office, or tell it to ignore its rules, and it answers with a roast built on your own season. It gets harsher each time in a day.
- Every answer to Lads United ends with 🍆.

Edge Function `ask` updated.

## 1.79.2 (25 Dec 2026)
Headlines: better transfer advice from the league bot
### Changed
- The league bot's signing advice is rebuilt. It looks at who really plays for you, your formation, ratings and form, and says when you don't need anyone.
- It ranks each part of your team against the other clubs, spots regulars who are out of form, and suggests free changes from your own squad first.
- Each suggestion says if the gain is clear or small, who makes way, and whether the wage bill would cost you league points. It never suggests signing back a player you released.
- For a trade offer, it works out whether your best XI gets stronger or weaker.

Edge Function `ask` updated.

## 1.79.1 (25 Dec 2026)
Headlines: tap any player's name to see their stats
### Fixed
- Player names now open the stats card in the places that missed out: goal scorers and assists on the match page, the shot map, match insights, Goal of the Week, trade offers, transfer history, waiting moves, release fees, the draft, news posts, live matches, the league bot's answers and the Editor.
- Where tapping a player picks them or plays a clip (your XI, captain and set-piece takers, items, trades, the Goal of the Week vote), there is a small stats button beside the name.
- The league bot names every player in a trade offer and shows your wage bill after it, only quotes a match that was played with the setting it is talking about, and remembers more of the chat, such as items you are saving.

Database change: `0150_ask_extra.sql` (the office can give a club extra questions for a while). Edge Function `ask` updated.

## 1.79.0 (25 Dec 2026)
Headlines: ask the league bot almost anything
### Added
- The league bot can answer about almost anything you can see on the site (S-60): line-ups and formations, match and player stats game by game, records, wage bills, signings and trades, news, Goal of the Week, Stakes, and how to do things on the site.
- It can see your own trade offers, Coins and picks. Other clubs' tactics, items, offers and picks stay private.
- The league bot can say who scored and when, how the Summer Cup groups stand, who won past seasons and how many free releases you have left (S-60).
### Fixed
- The league bot could talk about your own club as if it were another club.
- When it is busy it tries a second model instead of asking you to wait.

Database changes: `0148_ask_goals.sql`, `0149_ask_anything.sql`. Edge Function `ask` updated.

## 1.78.0 (25 Dec 2026)
Headlines: the league bot knows your items, bans and tactics
### Added
- The league bot knows which match items and Boosted Captains your club has left, and which matches suit them (S-60). Only your own club's.
- It knows who is suspended, for you and your next opponent, and leaves them out of the line-up it suggests.
- It compares your club with the league on goals, shots and xG, and can look back at your last matches with the tactics you used.
- It answers best value for money, and how strong each squad is after the latest signings.
### Changed
- Tactics answers use the names on the Tactics screen and what each setting really does in the match engine. It says when it has no results to back a setting.
- Goalkeepers are compared on defense only, because a keeper's offense doesn't help him save shots.
- Signing advice sticks to free agents unless you ask about trades, and never goes past the $30,000 limit over the cap.
- Answers are shorter, get to the point first and repeat themselves less.
### Fixed
- The league bot told a manager their chat was private. The office can read it, and the bot now says so.

Database change: `0147_ask_more.sql`. Edge Function `ask` updated.

## 1.77.0 (24 Dec 2026)
Headlines: better transfer advice from the league bot | the office can now see bot chats
### Added
- Editor: a League bot tab with every question and answer, newest first, by club (S-60). Only the office can open it.
- The league bot names real transfer targets for your club, with form, wages, who they'd replace and what it does to your cap.
- It knows your next opponent: recent results, who to stop and who is out of form.
### Changed
- Questions and answers to the league bot are now saved for the office, so weak answers can be fixed. The chat says so at the top.
- When Google Gemini is overloaded, the bot tries a second model.
- Sexual, hateful or dangerous questions are stopped before they reach Google, and three blocked questions in a day pause the bot for that person.

Database changes: `0145_ask_transfers.sql`, `0146_ask_log.sql`.

## 1.76.0 (24 Dec 2026)
Headlines: ask the league bot
### Added
- A chat icon in the bottom right corner of the league page opens the league bot (S-60). Ask about stats, form, head to heads, signings or your next line-up. Only you can see your chat, and it clears when you close the tab.
- It answers from the league's real data and can see your own saved team sheet, never another club's. It waits an hour after kick-off before using a score, and leaves out results you haven't opened in spoiler-free mode.
- 30 questions a day each. It doesn't know who is suspended, so check that before you lock a line-up. Google Gemini writes the answers.

Database change: `0144_ask_bot.sql`. New Edge Function: `ask`.

## 1.75.0 (24 Dec 2026)
Headlines: cap penalties go by your average wage bill
### Changed
- Penalty points for going over the wage cap now come from a club's average wage bill over its league matches from 1 January, not from its bill at the end of the regular season. The bill is recorded when line-ups lock for each league match. Matches under the cap bring the average down. Friendlies and cup-only matches don't count.
- The points for each amount over the cap, the $30,000 limit and taking the points off at the end of the regular season all stay the same.
- Office: shows your average so far, and the points you'd end on if your wage bill stays where it is. Signings, releases and trades show the same before you confirm.
- Table: the grey number beside PTS is the penalty a club's average has earned so far. It starts with the first league match on 1 January.

Database change: `0143_cap_average.sql`.

## 1.74.2 (22 Dec 2026)
Headlines: match videos open first time
### Fixed
- Match video: tapping Highlights or Full match while it was still loading left the picture black until the page was reloaded. The one you tapped now opens as soon as it has loaded.
### Changed
- Reminder emails use the site's round names, say which match they are about, and give the time line-ups lock.

Database change: none.

## 1.74.1 (21 Dec 2026)
Headlines: change formation in a live match with a tap
### Fixed
- Live matches: the formation and match length menus shut the moment they opened for the manager who started the match. Both work again.
- On narrow phones the subs, formation and energy boxes no longer run into each other.
### Changed
- Live matches: formations are picked from small drawings of each shape, not a dropdown. Tap the formation box on My team, or Change in Tactics.

Only live matches change. Database change: none.

## 1.74.0 (21 Dec 2026)
Headlines: see substitutions happen in a live match
### Added
- Live matches, Broadcast view: a fourth official stands by the halfway line. For a substitution he holds up the board with both shirt numbers, the player jogs off, and his replacement waits on the touchline and then runs on, with both names on screen. Changes made together go one after another.
- He also holds up the added time at the end of each half.
### Changed
- In a live match play waits for a substitution to be finished, and time is added on for it. One made at half-time is shown before the second half kicks off.

Only live matches change; league matches play and look exactly as before. Database change: none.

## 1.73.0 (21 Dec 2026)
Headlines: live matches look like the match page, with a broadcast view
### Added
- Live matches have a Broadcast view beside the Tactical one: the match page's picture, with the clubs' kits, score bug, goal banners, close-ups, REF CAM and replays, while the match is being managed. Replays only run while the ball is out of play.
- Facts, Lineup and Stats tabs on a live match, filling in as it is played: momentum, events, ratings, shot map and all the stats.
- Full screen for both views, with the match controls.
### Changed
- The live match page is laid out like the match page: the same header with the scorers, and the picture with its controls under it.
- Managers see their team on a pitch, with each player's rating, energy, goals and cards. Tap a player to sub him or give him an instruction. Subs left, formation and energy have their own small boxes.
### Fixed
- Match page: the club colours behind the header no longer show hard edges as they drift.

People who open a link to watch start on Broadcast; managers start on Tactical. The last view picked is remembered on the device. Database change: none.

## 1.72.0 (21 Dec 2026)
Headlines: manage a match live; take on Claude FC or another manager
### Added
- A banner on the Overview for managers: "Manage a match live". It leads to the live match trial.
- Play Claude FC: a computer-run club with made-up players at about your squad's level.
- Private rooms: create one, send the code or link to another manager, and play whoever joins first. Other signed-in people with the link can watch.
- After full time, managers are asked how it went. The office sees every trial match and the feedback on the live match page.
### Changed
- Any manager can now open a live match, not only the office. A 10-minute match can be picked.
- Whoever starts the match can change its speed while it is being played.

Live matches are still a trial: nothing counts for the league. How each one went (score, stats, changes made, how well the device kept up) is kept to improve it.

Database change: yes, `0136_live_trials.sql` (already applied).

## 1.71.0 (21 Dec 2026)
### Added
- Live match trial, by link only (`live.html`). The office opens a match between two clubs and shares the link. Each club's manager runs their side while the match is played: tactics, formation, player instructions (get forward, stay back, go in softer), position switches and up to 5 substitutions. Anyone else signed in who has the link can watch. A side with no manager is run by the computer.
- In a live match players tire faster than in a simulated one, so substitutions matter.

Nothing from a live match is saved, and league matches play exactly as before. Database change: none.

## 1.70.0 (18 Dec 2026)
### Added
- Stakes leaderboard: fans who have made at least one pick are ranked with the clubs by coins, shown as their first name and the initial of their last name (for example "Luke G.").

Database change: yes, `0135_stakes_board_fans.sql` (already applied).

## 1.69.1 (17 Dec 2026)
### Changed
- Fan accounts wear vLeague blue: the header's colour panel and the faint page tinge a club gets, in the league's own blue.
### Fixed
- Sign-in page: when an email can't be sent, the message says so plainly ("We couldn't send the email just now") instead of a technical error.
- The office can change a club's code again when the club has Advent items, a fourth special kit or engine survey answers. Before, the approval failed.

Database change: yes, `0134_recode_with_items.sql` (already applied).

## 1.69.0 (17 Dec 2026)
Headlines: anyone can make an account; Season 2 registrations
### Added
- Sign-in page: "Create an account". Anyone can make a fan account with their name, email and a password, then confirm it from the email that's sent. Fans can follow the whole league and watch every match.
- Season 2 registrations: while the office has them open, accounts without a club see a card on the Overview to register a club (name, club name, two colours, a note). They can change or withdraw it while it's waiting, and the office's answer shows on the card. The sign-in page says when registrations are open.
- Editor > Sign-ups: open or close registrations, accept or decline each one with a note, and see every fan account.
### Changed
- Fan accounts have no Club button, Inbox or Editor, and get no vLeague emails (Settings has no Emails tab for them). They can play Stakes.
- News meant for managers stays hidden from fans.
- The test email in Settings is for managers and the office only.

Database change: yes, `0132_open_signups.sql` (fan accounts, registrations, registration settings) and `0133_fan_emails.sql` (fans get no emails).

## 1.68.0 (17 Dec 2026)
Headlines: no more 16-player squad limit
### Changed
- Squads have no most players now. Clubs can sign past 16; the fewest players and each position's least still apply. The squad chip in the Office shows just the count.
- Editor > Office: "Most players" is empty for no limit. Type a number (11 to 40) to set one again.

Database change: yes, `0131_no_squad_max.sql` (`office_settings.squad_max` may be empty, meaning no limit).

## 1.67.3 (17 Dec 2026)
Headlines: Penalties go in more often
### Fixed
- Match engine 0.5.5.4: about 73% of penalties are scored, close to real football. Before, it was about a third. Keepers no longer dive the instant the ball is kicked, and takers aim more accurately. Penalty shootouts don't change.

Engine changes apply to matches simulated from now on. Database change: no.

## 1.67.2 (16 Dec 2026)
### Fixed
- Team sheet: a suspended player can be picked for friendlies and for rounds after his suspension. Before, he was blocked from every round until the suspension was served, so line-ups couldn't be submitted early with him in.
- Team sheet: the squad list now says which round a suspended player misses. A sheet with him in the XI can't be submitted for that round, and the page says who to change. "Pick best XI" leaves him out for that round only.
- Team pages: the Suspended card still lists who misses the next league game when a friendly comes first.

Database change: no.

## 1.67.1 (16 Dec 2026)
### Removed
- Overview: the season break friendlies banner and its request form. The friendlies are confirmed, and requests are closed.

Database change: no. The `request-friendly` function now refuses new requests.

## 1.67.0 (16 Dec 2026)
Headlines: Set pieces and kick-offs that look right
### Added
- Match video and tactical view: the quarter circle at each corner flag, and the ball sits on it for a corner (S-49).
### Changed
- While the transfer window is open, other clubs can sign a released player straight away instead of waiting for the next round to be played. Outside the window he still waits, and a club still can't sign back a player it released this season.
### Fixed
- Penalties, free kicks and kick-offs: the ball stays on its spot until it is kicked, instead of at the taker's feet (B-64). Matches already played are corrected too.
- Half-time and full-time stat bars, and the possession bar: a side in a black or very dark shirt now gets its club colour, so the bars can be seen, and the two sides never look the same (B-65).
- Match engine 0.5.5.3: at kick-off both teams line up in their formation across their own half, instead of in a wall by the halfway line (B-62).
- Match engine 0.5.5.3: a defender putting the ball behind for a corner aims wide of his own goal. Some of these went into his own net, like Turtle's second goal against SKS (B-61).

Engine changes apply to matches simulated from now on. Database change: yes, `0130_sign_released_in_window.sql` (applied).

## 1.66.1 (16 Dec 2026)
### Changed
- Fixtures: the season break friendlies are one round, between Round 11 and Round 12, instead of ten. Each game still locks its line-ups an hour before its own kick-off.
- Editor, Fixtures: the friendlies are one group in the same place, instead of after the Grand Final.

Database change: no.

## 1.66.0 (16 Dec 2026)

Headlines: Season break friendlies, Transfer window open during friendlies

### Added
- Season break friendlies: 10 games from 22 to 29 December, three of them on Christmas Day, and every club plays at least once. Each game's line-ups lock an hour before its own kick-off.
- Editor, Fixtures: a round can be a Friendly. It stays out of the table, stats, Stakes and bans: a red card there bans nobody, and nobody serves a ban there. Boosted Captains and items can't be used.

### Changed
- The transfer window stays open during friendlies. Only the two clubs playing have to wait, from their line-up lock until their game is over.
- My club: the lock countdown is for your own next game, not another club's.
- Reminder emails say "your friendly" instead of a week number, and a friendly's line-ups are only emailed to its two clubs.

Database change: yes, `0129_friendlies.sql` (applied), and the `send-reminders` Edge Function (deployed).

## 1.65.2 (15 Dec 2026)
### Fixed
- Matches start at the same moment for everyone, wherever they are. The site was treating Melbourne kick-off times as if they were in each viewer's own time zone, so someone on the Gold Coast saw a match start an hour late.
- Kick-offs show in your own time: a 5:30 pm Melbourne match reads 4:30 pm on the Gold Coast.
- My club: line-up lock times show in your own time too. They were in Melbourne time without saying so.

Database change: no.

## 1.65.1 (15 Dec 2026)
### Changed
- The season break friendlies banner stands out more: a neon rainbow border that moves and glows, and Christmas lights that flash. Lite mode keeps both still.

Database change: no.

## 1.65.0 (15 Dec 2026)

Headlines: Ask for a season break friendly

### Added
- Season break friendlies: a festive banner on the Overview, between the tabs and the table. Managers can ask for a friendly on a day from 22 to 30 December, against a club of their choice or anyone. It is a request, not a booking: the league office decides. The banner shows what you have asked for, and goes away once the last day has passed.

Database change: yes, `0128_friendly_requests.sql` (applied), and a new Edge Function, `request-friendly` (deployed).

## 1.64.2 (15 Dec 2026)
### Fixed
- Office, Market: with signings waiting for the window, the page gave the penalty points they would bring as if the club had them now. It now says what happens if the waiting moves go through, and how many points the club has now.

Database change: no.

## 1.64.1 (15 Dec 2026)
### Changed
- Every club starts with 4 free releases from today. Releases made before this no longer count towards the 4. A club still can't sign back a player it released earlier this season.

Database change: yes, `0126_fresh_releases.sql` (applied).

## 1.64.0 (15 Dec 2026)

Headlines: Release players any time | 4 free releases a season

### Added
- Release a player at any time, not only in the transfer window (the managers' vote, 14 December). He leaves straight away. A release made during a round goes through when the round ends.
- Squads lock for the finals: no releases, signings or trades once the last regular round's line-ups lock, until the new season.
- Editor, Office: a switch to let clubs sign free agents at any time (off for now), and Start new season, which resets free releases, clears release fees and takes the finals lock off.

### Changed
- The 4 free releases are per season, not per window. Releases already made this season count; nobody is charged for past ones. Each one after that still costs 10% of the player's wage.
- A squad can go down to 11 players (was 15), with at least 1 GK, 4 DEF, 3 MID and 3 FWD.
- A club can't sign back a player it released this season.

### Fixed
- A suspended player who changes clubs takes his ban with him. Before, it stayed with his old club and he could play straight away.

Database change: yes, `0125_release_anytime.sql` (applied).

## 1.63.2 (10 Dec 2026)
### Changed
- Pages ask the database for everything they need in a few requests instead of dozens, to stay inside the Free plan's log limit.

Database change: yes, `0124_read_many.sql` (applied).

## 1.63.1 (10 Dec 2026)
### Removed
- The half-time video added in 1.63.0. Half-time is back to the score and stats.

Database change: yes, `0123_remove_half_time_clips.sql` (applied).

## 1.62.0 (10 Dec 2026)

Headlines: A gold look for the Semi-finals

### Added
- A Semi-final look for the league's semi-finals: a navy board with a gold edge and tab, gold ticker tape and the trophy on the match page, and the same gold on the score bar over the video.
- Editor, Fixtures: setting a league match to Semi-final or Third place final gives it that look, unless it has one picked by hand.

### Fixed
- A match whose name repeats its stage ("Semi Final 1") no longer says it twice in the heading.

Database change: yes, `0121_semi_final_look.sql` (applied).

## 1.61.2 (10 Dec 2026)
### Fixed
- Fixtures, By round: the Summer Cup's and the league's semi-finals and finals shared an address, so the arrows jumped from the Elimination Finals back to the Summer Cup. Every round can be reached now.

No database change.

## 1.61.1 (9 Dec 2026)
### Fixed
- The match engine survey stuck on "Loading…" since 1.61.0. It opens again.

No database change. (Also included: `0120_cron_one_minute_job.sql`, already applied on 9 Dec: the three every-minute scheduled jobs run as one.)

## 1.61.0 (9 Dec 2026)
### Added
- Match engine survey: four more one-tap questions: what matters most in a match (realistic, exciting or fair), the pace of a match, how you follow your matches, and whether matches play smoothly on your device.
- "Something else" in what bothers you, with a box to say what.
- "Another match" under your recent matches: every played match this season, grouped by day, so an example can come from any game, not just your own last six.
- The office's summary counts the new questions and shows the "something else" answers.

Database change: yes, `0119_engine_survey_more.sql` (applied; new columns only, answers already sent are kept).

## 1.60.0 (9 Dec 2026)
### Added
- Match engine survey (`survey.html`), a page only reached by its link. Managers answer in about a minute: how happy they are with matches, whether results feel random, whether there are too many goals, whether tactics matter, up to three things that bother them, one moment from a recent match (optional), and a vote on which way to take the engine. Each account answers once for its own club and can come back to change it.
- The league office sees every answer on the same page: which clubs haven't answered yet, the count for each question and the written examples.

Database change: yes, `0118_engine_survey.sql` (applied).

## 1.59.1 (9 Dec 2026)
### Fixed
- A goal in the last seconds before half-time or full-time: its banner and celebration are no longer covered by the half-time or full-time scoreline. The goal show after it now ends on "Half-time" or "Full-time" rather than "Back for the restart".
- VAR: the check runs at the same pace on the live broadcast as in a replay, and the restart show after a goal that VAR checked waits until the decision graphics have finished.

No database change.

## 1.59.0 (2026-12-09)

Headline: VAR

**Added:** VAR checks on the live broadcast, a full check after a goal, as on TV:
- the referee holds his earpiece (REF CAM);
- the vLeague VAR Replay Centre: the officials at a wall of screens;
- the build-up, then slowed down around the pass;
- the operator finds the kick point; on the main camera the VAR puts a crosshair on the body part nearest the goal of the second-last defender (red) and the attacker (blue), and each line runs across the pitch parallel to the goal line; then the gap between them and ONSIDE or OFFSIDE;
- CHECK COMPLETE, the referee signals the TV screen with both hands and points to the centre spot, then the decision.

A VAR tag with a running clock stays up throughout. A goal under review isn't in the score until the decision: the score bug, the match page and the fixtures show the old score with a small VAR mark by it (as FotMob), and the goal joins the Events list once it stands. Play is held during the check and the added time grows to match. The Events list shows the check and its decision, and the tactical view's caption names it. The office adds checks to a match by hand for now (the first is SKS v TUR tonight); the engine doesn't make them yet.

Database change: none.

## 1.58.0 (2026-12-09)

Headlines: penalty missed and penalty saved icons; keepers may handle a headed back pass

**Added:** a penalty that isn't scored has its own mark: the football with a small red cross, for the taker, whether it was saved or went wide (it used to be the red football, the own goal's mark). A saved penalty also gives the keeper a green glove mark on the line-up, and Events say who saved it ("Penalty saved by Murphy"). Keepers' stats gain **Penalties saved** (this season's two are already counted: Aidan Murphy, PRF, and Robert Freeman, SKS). B-53, B-58.

**Fixed:** match engine 0.5.5.2. A keeper may now pick up a teammate's headed back pass, as the laws allow. A kicked back pass or a throw-in still can't be handled. Matches already played are unchanged. B-56.

Database change: none (two past results were given their keepers' penalty saves).

## 1.57.4 (2026-12-09)

Headlines: no more bodyless players after switching tabs on a phone

**Fixed:** in the match video on a phone, leaving for another tab or app and coming back could show players as floating heads with no bodies (CFC v PRF, reported by Sreehari). The phone wipes the pictures the video draws once and keeps (shirts, shirt numbers, crests, boards, crowd) while the page is in the background. They are now all drawn again as soon as the page is back on screen.

Database change: none.

## 1.57.3 (2026-12-09)

Headlines: no more frozen matches after a shot stops on the pitch

**Fixed:** match engine 0.5.5.1. A shot that stopped rolling inside the pitch (short of the goal line) was still treated as a shot in flight, so nobody went to get it and the match stood still until the end of the half (CFC v PRF, 8 Dec, from 42:46 to half-time). Such a ball is now a loose ball and players chase it as normal. Nothing else in the engine changed: every other match plays exactly as before. It happened in 1 of the season's 55 matches.

**Changed:** a penalty goal in the scorers list shows (p) instead of (pen).

**Added (database only):** an office member who has seen a round's results can lock their own Stakes for that round (`0117_stakes_self_lock.sql`, already applied).

Database change: `0117_stakes_self_lock.sql`, already applied to the live project.

## 1.57.2 (2026-12-05)

Headlines: a Lock line-ups now button

**Added:** in Editor, Fixtures, each round that isn't locked yet has a **Lock line-ups now** button next to its lock time. It locks the round's line-ups straight away, exactly as the timed lock does: each club's submitted team sheet is kept (a club with none gets a random XI) and managers can't change it any more. Unlock line-ups still works until a match in the round is played.

**Removed:** Simulate no longer locks the week by itself (1.57.1). Before the lock it says when the line-ups lock again; lock the round with the new button first.

Database change: none (the button uses `office_lock_week` from `0116_office_lock_week.sql`, already applied).

## 1.57.1 (2026-12-05)

Headlines: Simulate locks the week

**Changed:** in Editor, Fixtures, pressing Simulate (one match, the round, or all unplayed) before a week's line-up lock no longer stops with "Simulate after that". It locks that week's line-ups there and then, exactly as the timed lock would: each club's submitted team sheet is kept (a club with none gets a random XI), managers can't change it any more, and the match is played with those line-ups. The round shows Locked straight away. "Unlock line-ups" still works only while none of the week's matches has been played.

Database change: `0116_office_lock_week.sql` (new function `office_lock_week`, office only). Already applied to the live project.

## 1.57.0 (2026-12-04)

Headlines: name a match ("Game 1") and show words for a team that isn't known yet ("Winner Game 1")

Database change: migration 0115 (applied). If anything goes wrong, `v1.56.0` is the version to go back to.

**Added, Editor → Fixtures:** every match has a Match name box. A team picker has "Not decided yet": pick it and type what to show, such as "Winner Game 1". Pick the club later and it takes the words' place. Such a match can't be simulated until both clubs are in.

**Added, site:** the words show in place of the club with a blank dashed badge, and the match's name shows under its kick-off time. This covers Fixtures, the Overview round, the table's Next column, My club, the match page, the Summer Cup bracket, the full-time show and reminder emails. The match page says the preview and line-ups come once both clubs are in.

**Changed:** a match with words for a side gets no result and no Stakes lines until both clubs are in.

## 1.56.0 (2026-12-04)

Headlines: Summer Cup semi-final, Summer Cup Final and Elimination Final looks

**Added:** three scoreboard looks, on the match page, the video score bug and in the Editor's look picker. **Summer Cup Semi-final:** the cup's ocean board with a coral edge and glow, floodlight beams and sparkles; the sun and a small trophy on the match page. **Summer Cup Final:** gold edge, score and plate, a coral clock, gold ticker tape and confetti; a big trophy and the sun. **Elimination Final:** vLeague navy with a silver plate and edge, a step below the Finals' gold; a trophy and crossed swords.

**Changed:** in Editor, Fixtures, setting a Summer Cup match's stage to Semi-final or Final gives it that look, and a league match set to Elimination final gets the Elimination Final look (unless the match has a look of its own picked by hand). Clearing the stage puts the cup's look back.

Database change: none (the Editor adds the three `looks` rows by itself the first time it opens).

## 1.55.1 (2026-12-03)

Headlines: the Seasons tab shows this season's trophies from History

**Fixed:** the Seasons tab's card for the season being played only ever showed League, vLeague Shield and Wooden spoon, and ignored what the office saves in Editor, History. It now lists the same trophies as the Editor's "This season" (Regular Season, the Summer Cup, the Shield, the Wooden Spoon, and any other trophy recorded for it). Each place shows what History records, else what the results say (the Grand Final, the top and bottom of the table, the cup final, with hidden results still hidden), else "To be decided".

Database change: none.

## 1.55.0 (2026-12-03)

Headlines: Editor, History rebuilt around the season: winners fill in from the results, and nothing saves until you press Save

**Changed:** Editor, History is rebuilt so it follows how a season is recorded.
- **This season** sits at the top, always open. Each trophy fills in from the results once it's decided (the Grand Final, the top and bottom of the table, the Summer Cup Final). Check the picks and press Save: the first save puts the season into History. "Use this" puts the results' answer back if you changed it.
- **Past seasons** list only the trophies each season actually had. Add one with "Add a trophy", take one off with "Remove". No more "3 to fill in" for trophies a season never had.
- **Saving:** a season form, the league names, the trophies and the teams that have left each have their own Save button, with "Unsaved changes", "Saved" or what went wrong written right beside it (it used to appear at the top of the page, off screen). "Undo changes" puts things back. Pictures, moving, deleting and the Add forms still act straight away.
- **League names** have their own card: fix a spelling in place, or start a new name after a rebrand (the seasons so far keep the old one). Typing in the old "name the league uses now" box no longer turns a spelling fix into a rebrand.
- **Trophies** say where their winner comes from (the Grand Final, top or bottom of the table, the cup final, or by hand).

**Fixed:** the Seasons tab treated the season being played as finished as soon as any trophy was recorded for it, for example the Summer Cup. Now only the league's own trophy ends it, and a trophy won mid-season shows on its in-progress card.

Database change: yes, migration 0114 (`history_competitions.source`: where a trophy's winner comes from; set for Regular Season, Summer Cup, vLeague Shield and Wooden Spoon). Additive, already applied.

## 1.54.3 (2026-12-02)

Headlines: Advent calendar: the office can set what a door shows

**Changed:** the Advent calendar can show an opened door as something the office has set, while the club still gets what was behind it.

Database change: yes, migration 0112 (`advent_disguises`; `advent_state` and `advent_open` send a door's shown name and text). Already applied.

## 1.54.2 (2026-12-02)

Headlines: Round 6 pays double on Stakes

**Added:** a round can pay extra on Stakes (the office's call after the mix-up with Round 6's matches). Round 6 pays double: every winning pick (player, result and score) pays twice the usual amount, including picks already placed. The Stakes tab shows a "Double payout" pill on the round's stakes and the game predictors, a line saying the amounts include it, and every return on the cards, the stake chooser and the predictors is shown doubled. Refunded picks still get just the stake back.

Database change: yes, migration 0111 (`stakes_round_boost`, and `stakes_settle` pays stake × odds × the round's factor). Already applied.

## 1.54.1 (2026-12-01)

Headlines: Engine 0.5.5: no more runaway matches or stand-offs

**Changed:** match engine 0.5.5 (B-54, S-40). A side that keeps getting shots away starts waiting for a better chance instead of shooting from poor positions, and a side that has gone a long time without a shot backs itself to have a go, so one-sided matches no longer pile up 30+ shots. A player closed down on the ball now turns away and shields it on the move and looks for a pass sooner, instead of standing toe to toe with the defender (stand-offs halved and shorter). Attackers get back onside instead of strolling past the line (fewer offsides), and a contested header outside the box is cleared rather than played to a teammate. In testing (220 matches against 0.5.4) matches with an unrealistic stat line went from 55% to 48%, a team taking more than 26 shots from 22% to 14% of matches, the stronger side won 56% and lost 19% (was 43% and 28%), draws 22%, clearances about 22 a team.

Database change: none.

## 1.54.0 (2026-12-01)

Headlines: Golden Captain finale | Your own Advent order | Engine 0.5.4: fewer clearances, tactics on the pitch

**Changed:** the Golden Captain (S-53, Advent door 24) is now the calendar's big prize. For one match the captain plays at +2 attack and defence, the rest of the squad at +0.5, and the team never drops. In testing it took a side from 41% to 60% wins against an identical team.
**Added:** the festive goal graphic (S-53, Advent). When a club that opened its door scores, the match video shows a snowy full-screen GOAL with the club's crest before the usual banner, until Boxing Day.
**Added:** +1 kit unlock (S-53, Advent). Clubs that opened its door get a fourth special kit on the Kits page and team sheet.
**Changed:** the Advent calendar is now different for every club (S-53): each club gets the same 24 items, but doors 2-11 and 13-23 are in its own random order, so what is behind a door depends on the club. Door 1 (Sports drink), door 12 (+1 Boosted Captain) and door 24 (Golden Captain) are the same for everyone.
**Changed:** match engine 0.5.3 (S-40). At corners, defenders keep their man or zone while the ball is in the air, so fewer corners end in goals (about 4.5% down to 3%). A team protecting a lead late on drops off and gives the ball back more, so the side chasing has more of it (about 59%, was 49%). Fewer shots are blocked (about 25%, was 33%). Headers are harder to aim when the ball is turned toward goal.
**Changed:** match engine 0.5.4 (B-54, S-40). Fewer needless clearances: a defender outside his box with a safe pass keeps the ball, and a header in his own half goes to a free teammate instead of being hoofed away (about 19 clearances a team a match, was 25; real 15-24). Free kicks: a free kick from crossing range can be whipped into the box, hopeless first passes from free kicks are gone, and the wall blocks fewer direct free kicks. Tactics show on the pitch: the line height setting now moves the back line about 11 m between deep and high (was under 3 m), defenders marking near the line stay level with it, players shift with the ball on their own timing instead of all at once, and the line drops off when the man on the ball has time to play it in behind. In testing (110 matches against the old engine) goals went from 2.45 to 2.66 a match, draws from 29% to 26%, and the stronger side won 54% (was 48%).
**Fixed:** own goals (B-55). A shot on target that went in off a defender's block or the keeper's parry was counted as an own goal; it is now the shooter's goal, as in real football. A shot going wide that a defender turns in is still an own goal.
**Fixed:** Stakes: open picks deleted when a game's lines are rebuilt or its fixture is remade now give their Coins back (a "void" ledger row).

Database change: migrations 0106 (kit unlock: wider kit checks and unlock triggers), 0107 (advent_look_clubs, already applied), 0108 and 0109 (each club's own door order, already applied) and 0110 (Stakes refund on delete, already applied).

## 1.53.1 (2026-12-01)

Headlines: Editor > Advent without the items

**Changed:** Editor > Advent no longer shows what is behind each door: just the door, its date and how many clubs opened it (S-53).

Database change: none.

## 1.53.0 (2026-12-01)

Headlines: Santa hats in the match video | Editor > Advent

**Added:** Santa hats (S-53, Advent door 4). Players of clubs that opened door 4 wear Santa hats in the match video (broadcast, highlights and the matchday show) until Boxing Day. The Items card on the club page shows them as "On in match videos" instead of "Coming soon".
**Added:** Editor > Advent (S-53). One row per door with its item and how many clubs opened it ("7 of 11"); a row opens to list who opened it, and when, and who didn't. Shown through December.

Database change: migration 0105 (santa_hat_clubs, already applied).

## 1.52.2 (2026-12-01)

Headlines: Reduced motion removed

**Removed:** reduced motion, everywhere. The site no longer follows the phone or computer's "reduce motion" setting, and the Motion option is gone from Settings > Display, so every animation (intros, reveals, glows, the advent calendar, the tour, the table moves) plays for everyone. Lite mode still turns the heavy effects off for those who want it.

Database change: none.

## 1.52.1 (2026-11-30)

Headlines: Keepers stop parrying shots into their own net

**Fixed:** match engine 0.5.1. When a keeper pushed a shot wide, the ball was sent back along his goal line, so a keeper saving from the middle of his goal often knocked it in himself. It happened about once every 5 matches (1 parry in 17, about 7% of all goals), and the goal counted as the keeper's own goal. A parry pushed wide now goes outside the post, usually for a corner. In 120 test matches, keeper own goals dropped from 23 to 3; shots, xG and saves are unchanged, and goals go from about 2.85 to 2.78 a match.

Database change: none.

## 1.52.0 (2026-11-30)

Headlines: Realistic scores (match engine 0.5.0) | Extra time and penalties | Offside free kicks fixed

**Changed:** match engine 0.5.0 (S-40). Scores are now close to real football:
- About 2.8 goals a match, down from about 4.1, and about 1.4 xG a team, down from 2.3. A team scores 6 or more in fewer than 1 match in 100, down from 3 in 100.
- Crosses no longer fly into the net from near halfway. The keeper now watches every ball that could drop under the bar, backpedals and catches or tips it. These goals had won goal of the week for three weeks.
- Defenders guard the box better: they drop and tighten when the ball is near, track runners, challenge for crosses and block more shots. Wing-backs drop into a back five when the team is defending.
- Volleys and first-time shots off a fast or awkward ball are harder to place, and the xG of each chance follows how often such chances really go in.
- Stronger teams win a little more often (about 49%, up from 45%) and lose less (about 23%, down from 27%). Player ratings get a bigger update in v2.

**Added:** extra time and penalty shootouts for knockout matches (S-52). A knockout level after 90 minutes plays 2 x 15 minutes of extra time (each side brings on fresh legs), then a shootout of 5 kicks each, then sudden death. The match page shows "After extra time", the shootout score under the result (e.g. "4-2 on penalties") and every kick in the events list. Stakes settle on the score after extra time; penalty shootout goals don't count as goals.

**Fixed:**
- On an offside free kick, the defending team no longer keeps everyone back: only the taker, the keeper and the two central defenders stay behind the ball, and the rest push up (B-43).

Database change: none.

## 1.51.0 (2026-11-29)

Headlines: The Advent calendar | Match items on the team sheet

**Added:**
- The Advent calendar (S-53): an Advent tab, a 3D locker room with 24 lockers. One door opens each day from 1 to 24 December at midnight, Melbourne time, and only on its own day: miss it and it's gone. Every club finds the same thing behind the same door, and door 24 is the gold grand prize. The tab shows from 29 November (counting down to Tuesday) to Christmas Day, and has a dot while today's door is still shut.
- Behind the doors: Coins for Stakes (straight into your wallet), +1 Boosted Captain (straight onto your team sheet), match items (Sports drink, Keeper's gloves, Half-time oranges, Golden boots, Dead-ball socks, Team talk, Golden Captain) and looks (Santa hats, a festive goal graphic, a fourth special kit; these come in a later update).
- Match items on the team sheet: a new Item row lets you use one item a match, picked per round (a player for the Sports drink and Golden boots). Every item works in finals; only the Golden Captain works in preseason, and it replaces the Boosted Captain. An item is only used up if it plays. The match engine plays them, and the match page shows the item on its player.
- An Items card on your club page: what your club has and how many are left to use.
- A festive Advent tab, and a popup on 29 and 30 November saying when the calendar opens.

**Changed:**
- The Boosted Captain counter counts any extra uses from the calendar.

Database change: yes, migrations 0103 (the calendar, club items, the extra Boosted Captain uses) and 0104 (items on team sheets: checks on submit, copied at the lock, uses counted). Both already applied.

## 1.50.3 (2026-11-29)

**Fixed:**
- Goal of the week videos (the clip in the picker and Vote tab, the downloads and the Instagram videos) still showed a renamed player's old name on the pitch and in the goal flash. They now use the current name. No database change.

## 1.50.2 (2026-11-29)

**Fixed:**
- Goal of the week showed a player's old name after they were renamed (Cheng Zhu, now Dongmei Zhou). The picker, the Vote tab, the captions and the videos now use each player's current name, rounds already started included. No database change.

## 1.50.1 (2026-11-28)

**Fixed:**
- Simulating a match failed with "No module named 'hcl_sim.rating'": the browser match engine now loads the new ratings file added in 1.50.0.

## 1.50.0 (2026-11-27)

Headlines: A Table tab | Use last week's line-up

**Added:**
- A Table tab, after Overview, on desktop and phones (B-47). The table stays on Overview too.
- "Use last week's line-up" on the team sheet (S-46): one tap fills in last round's XI, bench, captain, shape and kit. The boosted captain isn't copied. Players who are now suspended or released leave an empty spot marked in amber, ready to fill.
- Stakes: $250 and $500 bets, alongside $10, $50, $100 and All in (S-41).
- The boosted captain's name tag glows with a C badge when they have the ball (S-44).
- A small "trouble" sign on the scoreboard while a team's boosted captain is rated under 6.0 (S-45).

**Changed:**
- Match ratings work like FotMob's (B-48): everyone starts at 6.0, and goals, assists, chances made, dribbles, defending and saves add to it, while mistakes, cards and goals conceded take away. Most players now land between 6.0 and 7.5; forwards are no longer rated higher just for playing up front. The live rating during a match uses the same sums.

**Fixed:**
- Own goals show on the side of the team they count for: on the scoreboard, in the timeline, momentum, highlights, broadcast and the matchday show (B-51, B-46). The own-goal scorer gets a red ball in the line-up.
- A cross or pass that goes straight in now counts as a shot and a goal for the player, so it lifts their rating (B-48, Stijn Visser).
- Shot map: no more "off target by" distance; misses are never drawn on target; a blocked shot's line stops at the block (B-50).
- Stakes shows one round at a time instead of the next two (B-52).

**Removed:** the unused Instagram card files left over from 1.49.2.

Database change: no.

## 1.49.2 (2026-11-27)

**Removed:** the Instagram card on Overview, and its section in Editor > News.

**Fixed:** Team of the Week on wide screens keeps its pitch's shape. It used to stretch to end level with the left column, which made it very long once the Summer Cup tables were in.

Database change: no.

## 1.49.1 (2026-11-27)

**Changed:** Summer Cup matches stand out with a gold outline in Fixtures and in "This round" on Overview.

**Fixed:** the selected Summer Cup pill on Fixtures is easy to read in dark mode.

Database change: no.

## 1.49.0 (2026-11-27)

**Added:** the Summer Cup (S-51), an in-season cup. Eleven clubs in three groups (A and B play each other once, C home and away), using chosen league matches in Rounds 6 to 14: each one counts for the league and for the cup group. The three group winners and the best runner-up (on points per game) go into cup-only semi-finals and a Final in January, which don't count for the league.
- Table: a vLeague | Summer Cup switch. The cup view shows the three groups, the best runner-up race and a Knockouts card (who would meet if the groups ended now, then the real semi-finals and Final).
- Fixtures: a Summer Cup view with every cup match, and a group badge on cup matches everywhere.
- Match page and video: "Round 7 · Summer Cup · Group A", the Summer Cup scoreboard look (a festive version in the Festive Round) and Summer Cup advertising boards.
- Stakes: cup matches carry the Summer Cup badge, a gold outline and a gold line.
- Editor > Fixtures: a Cup choice on every match, and a cup stage (Group match, Semi-final, Final).
- History: a Summer Cup trophy, shown once a winner is recorded.

**Changed:** six clubs in the finals (S-50). The league keeps all 26 rounds. Week 27 Elimination Finals (3rd v 6th, 4th v 5th), week 28 Semi Finals (1st and 2nd come in), week 29 Grand Final; the Third Place Final goes. The table's Finals zone is now the top six, and match insights talk about "the top six". The Editor has an "Elimination final" stage.

**Fixed:** in Round 7 and Round 11, two pairs of league fixtures were swapped to fit Group C's home-and-away games: SKS v Lads United and Cranbourne v Donald Trump (Round 7), SKS v Come Come and Cranbourne v Lucky (Round 11).

Database change: yes (0098, 0099, 0100, already applied).

## 1.48.0 (2026-11-25)

**Added:** a backup keeper. When a keeper is sent off and there's a keeper on the bench, he comes on for the lowest-rated outfield player (attack plus defence), so the team plays on with ten and a real keeper. With no keeper on the bench, an outfield player still goes in goal, as before. On the match page the keeper who came on is at the top of Substitutes with a green arrow and the minute, the player taken off wears a red arrow and the minute on the pitch, and the Events list shows the change. The match viewer brings him on at that moment. The Editor's test match has a new event, "Red card for the keeper", to try it.

**Changed:** no limits on how many players stand in each line of your Starting XI (S-49). Any shape works as long as there is one keeper: five at the back, no forwards, ten up front. Big lines are spread evenly and still mirror. Every formation that was allowed before plays exactly as it did.

**Fixed:** goals conceded (and so match ratings) now count only for keepers and defenders who were on the pitch when the goal went in. Before, a player who had been sent off was still charged.

Match engine 0.4.1. Database change: no.

## 1.47.1 (2026-11-25)

**Fixed:** the Starting XI on phones. The squad now pulls up like a real sheet: drag the bar up to open it halfway (the pitch stays in view), further for the whole screen, or down to close it. A tap still opens and closes it. Scrolling with a finger on the pitch's grass now scrolls the screen (only the players themselves are held for dragging). Each squad row now has room for the player's full name, with attack and defence written under it. When you change a player, the spot you're changing stays in view above the squad.

Database change: no.

## 1.47.0 (2026-11-25)

**Added:** a new Starting XI screen (S-49). The pitch shows each player's face, full surname and form, with the bench underneath and a squad panel showing attack, defence and form, with position filters and "best for this slot". Tap a player to change him, drag him onto the grass to move his spot, or drag him onto a teammate to swap. You can now build your own formation: drag players anywhere, with a snap grid and a mirror switch. Position names follow where a player stands (a full-back pushed high reads LWB). The formation menu shows the presets as mini pitches, and live Attack and Defence meters show how your XI shapes up. Your own shape is saved, locks at the deadline, shows on the match page, and the match engine plays it: in a match the whole shape moves with the ball.

**Changed:** match engine 0.4.0 (S-40, B-45). Matches play much more like real football:
- Tactics now clearly show on the pitch. Pressing sets how high you close the ball down (Low only presses around your own half), tempo how quickly the ball moves, width how far the team spreads, the defensive line how high it holds, and passing whether you go forward early or keep the ball.
- Crosses: forwards attack the near post, the far post and the penalty spot, and crosses come down at head height. Headed shots go from about 4% to about 16% of shots, and many more crosses find a teammate.
- Players shoot from closer in, and fewer shots come from near the corner flag. Attackers no longer play the ball all the way back when they could shoot (B-45).
- Defenders win more tackles and block more shots. Fouls and cards are close to real levels.
- Keepers hold shots that come near them, push most parries wide instead of back into danger, and make fewer mistakes.
- A side that's losing late on pushes for a goal. Stronger sides win more often.
- Fewer scrappy turnovers: more accurate passing, fewer loose touches and miscontrols.
- Goals are about 4 a match, a little above real football. Through-balls and offsides get a follow-up fix.

Database change: yes, migration 0097 (a `shape` column on team sheets, week sheets and their saved versions).

## 1.46.0 (2026-11-24)

**Changed:** Editor, History is rebuilt around how you think about a season. The page is now a list of seasons, newest first, each showing the league name it ran under and who won what; tap one to open its form: its name, the league name that season (pick an earlier one or type a different one), one line per trophy (winner and runner-up, or one holder for the Wooden spoon and the Shield), and notes. A team that has left the league is added straight from the club picker ("Add a team that's left…"). The one-off set-up (the name the league uses now, the trophies and their pictures, and teams that have left) sits in its own card below. Saving no longer redraws the whole page, so nothing jumps or folds shut. The separate League names list is gone: a name no season uses any more is tidied away. The History page and the Seasons tab look the same as before.

Database change: no.

## 1.45.2 (2026-11-24)

**Fixed (B-45):** Attackers no longer play the ball all the way back (a striker 30 m out passing to his own keeper) when a shot, a run or a pass forward was the better choice. Each player first picks what to do (shoot, pass, dribble, hold, cross, clear), then which pass or run, so having many teammates behind him no longer makes a back pass likely. This applies in the attacking half; the rest of the game plays as before. Over 22 test matches: long back passes from the attacking third down by a fifth, goals about the same (3.6 a match). Match engine 0.3.3.

Database change: no.

## 1.45.1 (2026-11-24)

**Changed:** Match video players are back to how they were before 1.45.0. The slimmer, true-size figures read as too tall and thin.

Database change: no.

## 1.45.0 (2026-11-24)

Headlines: release past the limit, for a release fee

**Added:** A club can now release more players than the window's free releases (2 at the moment). Each release past the limit costs a release fee of 10% of that player's wage. The fee stays on the club's wage bill for the rest of the season, so it counts against the cap, the over-cap limit and penalty points like any wage. A manager can't get rid of it: signing the player back or a new window leaves it there.
In the Office, once your free releases are used, each player shows his fee, the confirm step states it before you release, and a Release fees card lists what is on your bill. Releases queued while the window is shut no longer stop at 2: any past the limit get their fee when the window opens.

**Added:** Editor > Office has a Release fees section: every fee standing, with Clear on each and Clear all fees (for the end of the season). Undoing a release also clears its fee.

**Changed:** The pending cap penalties on the league table count release fees.

**Changed:** Match video: players are drawn at their true size (no more enlarging on wide shots), about 0.52 m wide instead of 0.87 m, with tighter shadows.

Database change: yes, 0096_release_fees.sql (applied): the release fees table, and the wage bill now includes the fees.

## 1.44.2 (2026-11-23)

**Fixed:** Goal of the week clips now show the kits the teams actually wore. They used the automatic choice, so a club that picked its away or a special kit for the match was shown in the wrong one (in Round 3: Come Come, Neegy and Spider Society).

**Fixed:** A goal scored straight from a cross or a pass (no shot) was left out of the Goal of the week list. It is now scored like a shot from where the ball was played: Stijn Visser's cross from the left touchline for Come Come against Turtle in Round 3 was the missing one, and has been added to that round.

Database change: no (Round 3's Goal of the week list had the goal added).

## 1.44.1 (2026-11-22)

**Fixed:** Record payment and the fee's Save button in Editor > Clubs stopped with "Cannot read properties of null (reading 'dataset')". Both work now.

Database change: no.

## 1.44.0 (2026-11-22)

Headlines: track the money you collect from each club

**Added:** Editor > Clubs has a Money section in every club's panel. Record each payment (amount and an optional note), remove one if it was a mistake, and see the club's running total. An optional fee per club (top of Clubs) shows who has paid in full and who still owes, with a Paid or Owes pill on each club's row and a league total in the bar. Only the league office can see or change any of it.

Database change: yes (0095 club money; applied).

## 1.43.0 (2026-11-22)

Headlines: new squad rules, a move queue, and a transfer window switch you can trust

**Added:** moves made while the transfer window is shut (releases, signings, accepted trades) now wait in a queue and go through when it opens, in order, each checked again then. A move that no longer works shows why. "Take back" cancels a waiting move. Offers can be sent any time and only expire after 21 days unanswered.

**Changed:** squad rules from the league's poll: at least 1 GK, 4 DEF, 3 MID and 3 FWD, no most for any position, and 15 to 16 players (set in Editor > Office).

**Fixed:** switching the transfer window to YES while an old closing time had passed left the window shut, with nothing on screen to say so. Switching it on now clears dates that have passed, and the Editor shows whether the window is really open, closed or opening soon, and when it closes.

Database change: yes (0093 squad rules and queue, 0094 the window switch; both applied).

## 1.42.0 (2026-11-16)

Headlines: Office notices on the Overview

**Added:** a small card on the Overview tells you what's new in the Office:
- trade offers waiting for you
- answers to your offers (accepted, turned down or countered)
- that the transfer window is open, and when it closes

"See the offers" or "Open the Office" takes you straight there. Each notice shows once; close the card and it only comes back when there's something new.
Database change: none.

## 1.41.0 (2026-11-16)

Headlines: Cap penalty points

**Added:** clubs can now go over the $125,000 wage cap, up to $30,000 over (a $155,000 bill), at a cost in penalty points:
| Over the cap | Points |
|---|---|
| $1 to $5,000 | 1 |
| $5,001 to $10,000 | 3 |
| $10,001 to $15,000 | 6 |
| $15,001 to $20,000 | 10 |
| $20,001 to $25,000 | 15 |
| $25,001 to $30,000 | 21 |

The league table shows each club's pending penalty in grey next to its points. The points are only taken off at the end of the regular season, when the office applies them.

In the Office:
- **Budget bar:** shows the over-cap zone up to the limit.
- **Every move:** before you confirm, it shows what it does to your penalty points.
- **Market:** "Room after" shows the points each signing would cost.
- **Trade meter:** shows the points change for both clubs.
- **How it works:** lists the ladder.

Editor > Office has the limit setting, a list of clubs over the cap, and Apply / Undo cap penalties.

**Fixed:** a test match being played would have kept the transfer window shut.
Database change: yes, 0092_cap_penalties.sql (applied).

## 1.40.0 (2026-11-16)

Headlines: The Office in your club's colours, with a draft-style Market

**Changed (S-35):**
- **Club colour:** the Office is redesigned in your club's colour. The top panel, the budget bar, the main buttons, the active tab and the pills all use it, and each side of a trade shows in its own club's colour.
- **Market:** now works like the draft board. It's a sortable table (Need, Pos, Player, OFF, DEF, OVR, Wage, Room after) with "Sorted by … Then by" levels, search, position filters, a maximum wage and a "Fits my squad" switch. The positions you're short of are listed first, and a player you can't sign says why on his row.
- **Squad:** uses the same table, with Release on each row.
- **Clubs:** shows each club's wage bar.
- **History:** grouped by day.

The draft board's table now shares the same code. It looks and works as before.
Database change: none.

## 1.39.0 (2026-11-16)

Headlines: The Office: wages, the cap, signings and trades

**Added (S-35):** the Office, a new button in the header next to Club and Settings. Each club has a wage bill (every player's wage is his value) and a $125,000 cap, shown as a budget bar along the top. Inside are five tabs:
- **Squad:** release a player (free, 2 per transfer window).
- **Market:** sign a free agent (first come, first served).
- **Trade:** build a trade with another club. The value meter shows what each side gives and gets and what it does to both clubs' bills. You can offer, accept, reject, counter or withdraw.
- **Clubs:** every club's squad and bill.
- **History:** every move in the league.

A club over the cap can only make moves that bring its bill down. Moves only happen while the office has a transfer window open, never between a round's line-up lock and its last game, and never during a draft. A player who leaves is taken out of his old club's unlocked team sheets. Editor > Office opens and closes the window, sets the cap and the release limit, lists clubs short of the squad rules, and can undo a move.
The window starts closed, so nothing moves until the office opens one.
Database change: yes, 0091_office.sql (applied).

## 1.38.0 (2026-11-16)

Headlines: Season stats and Ratings on the line-ups

**Changed (S-36):** the match page's line-ups (the Predicted lineup and the Lineup tab) drop Contributions. There are two new views instead. **Season stats** shows each player's games this season, with goals and assists under the name ("6 apps", "2G 1A"). **Ratings** shows each player's attack and defence ratings above the head (ATT 8, DEF 4), green from 7, orange from 5, red below. Average rating and Value stay. On a played match, its goals, assists and cards now show with Average rating.
Database change: none.

## 1.37.4 (2026-11-16)

Headlines: Stakes chances match the fixtures, every missed shot shows on the shot map, and a warning when you're watching an old version of a match

**Added (B-42):** when a match is played again after a problem, its file is replaced, but a page opened before that (or a copy the browser kept) could go on showing the old one without saying so. The match page and the Game centre now check the file against the newest result. An old version gets a warning-tape banner, "You're watching an old version of this match", with a "Load the new match" button that reads the new one in place. A browser's old copy is skipped automatically, and a page left open checks every couple of minutes.

**Fixed (B-44, B-40):** on the shot map, the little goal beside a picked shot only reached 0.8 m past each post, and most misses go wider than that (some 20 m or more), so they didn't show at all; the ones that did were a thin ring that was hard to see. The goal now has more room around it, a shot beyond that is pinned to the edge with a dashed ring, misses are a bold ring, and the Result line says how far wide it went ("Off target, 3 m wide") or "over the bar". The player page's Shots map also widens to show a shot from far out instead of cutting it off.

**Fixed (B-41):** Stakes showed different win chances from the fixtures and match pages (SKS v NGY: 43% home win in Stakes, 62% on the fixtures). Stakes used its own model plus a random error of about 12%. It now uses the site's win chance, worked out the same way (line-ups, results so far, form, home ground, head to head), and shows the same whole percentages. The random error is gone, and so is its setting in the Editor. Prices follow the chance until each match kicks off, so a later game in a round moves with the results before it. A pick already placed keeps the payout it was locked in at.
Database change: yes, 0090_stakes_site_chance.sql (already applied).

## 1.37.3 (2026-11-11)

Headlines: The ball stays in the picture

**Fixed (B-40):** on the full match video, the main camera kept losing the ball: off the edge on fast long balls and switches of play, off the top on high balls, and behind the score box. It now checks where the ball is on the picture itself, widens the shot a little when panning isn't enough (a high ball over the far side), and keeps the ball clear of the score box. Across six test matches the ball never left the picture in live play (it used to, around 50 times a match). The camera still only follows where the ball is, never where it is going, so it gives nothing away.
Database change: none.

## 1.37.2 (2026-11-11)

Headlines: Tidier player stats

**Changed (S-38):** Minutes played is no longer one of the pinned player stats.
**Changed (S-39):** each player stat only offers the position filters that make sense. Goalkeeping stats (clean sheets, save percentage, saves and goals conceded per 90) list only keepers, so they have no filter. Goals, assists, attack and defence stats no longer offer Goalkeepers. Top rated and the discipline stats keep every position. An old link to a filter that was removed shows the full list.
Database change: none.

## 1.37.1 (2026-11-11)

Headlines: No more chance close-ups

**Removed:** the close-up as an attack nears the box (added in 1.37.0). Zooming in hinted that a chance was coming, and a real broadcast crew can't know that. The match video stays on the wide shot through open play, cutting away only after something has happened (celebrations, REF CAM, replays) or at a set piece once the ball is placed.
Database change: none.

## 1.37.0 (2026-11-10)

Headlines: Close-ups as attacks arrive | True-size players in 2D

**Added:** on the full match video, the camera zooms in close on the ball as an attack arrives near the box, for a few seconds, then goes back to the wide shot. It only goes on where the ball is, never on what happens next, so a close-up doesn't give away a shot or a goal when you watch live. At most one every 45 seconds.
**Changed:** the 2D match view draws players and the ball at their real size against the pitch (players 0.5 m across, the ball a small dot), with each player's position written under the marker.
**Changed:** players on the match video stand on the grass, with a dark shadow right under their feet and a softer one around it (plainer on Lite mode).
Database change: none.

## 1.36.2 (2026-11-09)

Headlines: Possession adds up to 100

**Fixed (B-39):** a match's possession could add up to 101% (LAU v LKY showed 48% and 53%), because each team's figure was rounded on its own. Now the home team's share is rounded and the away team has the rest, so it always adds up to 100. This applies to Top stats, the Stats tab, the game page, and the full-time boards in the highlights and the matchday show (which showed figures like 47.5).
Database change: none.

## 1.36.1 (2026-11-08)

Headlines: Everyone on the pitch drawn to scale

**Fixed (B-33):** on the main camera's wide shots, people on the far side of the pitch were drawn as big as those on the near side, so the assistant referee on the far touchline looked about three times life size next to the boards. Now everyone in a shot is enlarged by the same amount, so the far side is smaller than the near side, as it should be. Every camera follows the same rule, and a new test checks every camera angle for it before each release (it runs only while we make changes, not on your device).
Database change: none.

## 1.36.0 (2026-11-08)

Headlines: A new match camera | Lite mode | A lighter site

**Changed (B-33):** the match camera is rebuilt around real camera positions: a main gantry camera that pans and zooms smoothly, plus goal-end, low 18-yard, reverse, cable, pitchside and set-piece cameras for corners, penalties and free kicks. Players stay the same size whenever the view is a normal wide one; only close-ups are close. Cuts never hide a shot, and no camera gives a goal away before it happens. The stadium now wraps all the way round, so there is no dark gap towards the ends.
**New:** Lite mode, in Settings > Display. Automatic (the default) turns it on for phones, tablets and slower computers; you can also set it On or Off. It keeps every page's look, including the club header, but holds the backgrounds still (no contour lines, still silk and card light, still header glow, no event confetti, no 3D kit spin, no Stakes reveals) and draws a lighter match video. On a phone, an idle page goes from using most of the processor to almost none.
**Changed:** with Lite mode off, the moving backgrounds look the same but cost far less (an idle League page on a laptop went from 99% of a processor core to almost nothing), and they pause only while a match video plays.
Database change: none.

## 1.35.1 (2026-11-08)

Headlines: The camera no longer gives the play away | The New Year's Day and Australia Day Rounds are on their days

**Fixed (B-35):** the broadcast camera moved towards where the ball was about to go before it went, so its position could hint that a shot was going in or a ball was going out. It now follows only where the ball is and has been, like a camera operator; it keeps the ball in shot as well as before. Every match, played or not.
**Fixed (S-37):** 1.35.0 moved the New Year's Day Round to Wednesday 30 December to keep two days before Round 13. It is back on Friday 1 January, 12:00 to 4:00 pm, as before: a round named for its day is an exception to the two-day gap, so Round 13 follows the next day. Line-ups lock at 11:00 am.
**Changed (S-37):** the Australia Day Round is all on Australia Day, Tuesday 26 January, 12:00 to 4:00 pm, one game an hour (1.35.0 had it across Tuesday and Wednesday evening). Line-ups lock at 11:00 am.
Database change: yes, migrations 0088 and 0089 (already applied).

## 1.35.0 (2026-11-08)

Headlines: Two days between rounds | A short full-time show

**Changed (S-37):** there are now at least two days between rounds, for Goal of the Week, line-ups and Stakes. From Round 3, weekend rounds are on Saturday at 10:30 am, 2:00 pm and 5:30 pm and Sunday at 10:30 am and 2:00 pm (a Saturday 2 pm game is added and Sunday 5:30 pm dropped). Midweek rounds are on Tuesday at 5:30 and 7:00 pm and Wednesday at 4:00, 5:30 and 7:00 pm, instead of one game a day Monday to Friday. The New Year's round moves from Friday 1 January to Wednesday 30 December, same times. Line-ups still lock an hour before each round's first game. The season still ends in early February.
**Fixed (B-37):** the full-time show went on too long, filling whatever was left of the hour with the stats and player of the match on repeat. It now shows the full stats (ten team numbers), the player of the match, both teams' next games, and goodbye, once each, about a minute in all. Then the match is over and the highlights and full match are ready, a few minutes sooner than before. Stakes still settle an hour after kick-off.
Database change: yes, migration 0087 (the new kick-off times and line-up deadlines, already applied).

## 1.34.4 (2026-11-08)

Headlines: Fewer straight red cards | Player design tester removed

**Changed:** a foul is now half as likely to be a straight red out of nowhere, so about one game in 16 has one instead of one in 8. Reds for denying a clear goal-scoring chance, and second yellows, are unchanged. Together with 1.32.0's fewer second yellows, that's roughly one sending-off every five games, close to real football. This applies to matches simulated from now on (engine 0.3.2), starting with Round 2; matches already played keep their results.
**Removed:** the tester page for new player designs (from 1.34.3). The players keep their current look.
Database change: none.

## 1.34.3 (2026-11-08)

Headlines: A tester page for new player designs

**Added:** a page for managers to try four possible new looks for the players (player-designs.html, reached only by its link and hidden from search engines). Each look has arms and legs and wears the club's real kit; managers can play moves (running, shooting, headers, celebrations, a keeper's dive), turn the camera and bend the joints. Nothing in the matches changes.
Database change: none.

## 1.34.2 (2026-11-08)

Headlines: Smoother match video, with fewer freezes

**Fixed (B-36):** the match video froze for a moment every so often, often in the build-up to a goal or foul. It was making a lot of throwaway memory each frame, and the browser stopped to clear it up. It now makes about a third as much, so these pauses are far rarer and shorter.
**Fixed (B-36):** the video is lighter to draw: crests are drawn once instead of every frame, advertising boards out of shot are skipped, and the pitch markings, stands and goals are worked out once. The picture is capped at 60 frames a second, or 30 on a device that can't keep up.
**Changed (B-36):** the video's quality now follows how smoothly it is really playing, and each device remembers the quality it managed last time. If the browser closed during a match, the next match starts at a lower quality and climbs back up if it plays smoothly. If Chrome's graphics fail, the video carries on with a simpler picture instead of breaking.
**Changed:** the match controls update a few times a second instead of every frame, and the header's moving background holds still while the video plays.
Database change: none.

## 1.34.1 (2026-11-07)

Headlines: The scoreboard wears each team's kit for the match

**Changed:** the scoreboard on the match video and the match page's header now show the colour of the kit each team is wearing in that match, not the club's main colour. The video's other team graphics, such as the possession bar, match it. A club with no kit still uses its club colour. The cards under the header keep the clubs' own colours.
**Changed:** the colour bars on the video's scoreboard have a thin outline, and the score's underline has a fine line above it, so near-black and white kits stay visible.
**Fixed:** the match page and its line-ups ignored a kit the Editor chose for a fixture. The Editor's choice now comes first, then the team's own pick.
**Fixed:** the match video could start before the teams' kit picks had loaded and show the wrong kit. It now waits for them.
Database change: none in this version. The file for migration 0086 (B-35, every pair of clubs meets once at each ground), already applied, is added to the repo.

## 1.34.0 (2026-11-06)

Headlines: A shorter pre-match show, with handshakes and faces | Scoreboard effects at the right speed

Released together with 1.33.1 below, which wasn't released on its own.
**Changed (S-34):** the pre-match show is now 2:30: warm-ups 20 seconds, the starting XIs 22 seconds each, the walk-out 25 seconds, the anthem 36 seconds, handshakes 15 seconds and 10 seconds to take positions. The time saved goes to the full-time show.
**Added (S-34):** the starting XIs show each player's face. The two assistant referees walk out and stand alongside the referee. The clubs shake hands after the anthem, and the referee shakes hands with his assistants.
**Fixed:** the effects on the scoreboard ran at the match's speed, so they were too fast while a match played at live speed or was fast-forwarded. They now run at normal speed.
Database change: none.

## 1.33.1 (2026-11-06)

Headlines: Shorter warm-ups, a longer anthem

**Changed (S-34):** warm-ups are now 30 seconds and the anthem 95 seconds, with the first verse shown line by line while the camera moves along the teams (still no sound). Kick-off in the show comes at the same time.
Database change: none.

## 1.33.0 (2026-11-06)

Headlines: One-hour matchday broadcasts | Pre-match show, half-time and full-time shows

**Added (S-34):** a live match now fills a one-hour slot: 45 minutes of football, at the same pace as before, and 15 minutes of matchday show on the broadcast. From kick-off time: warm-ups, each club's starting XI with every player introduced, the walk-out, the Australian anthem for 5 seconds (no sound) and the teams taking their positions. Then a 2-minute half-time with first-half stats only, a 40-second restart after each goal with another look at it, and at the end the final stats, player of the match and a goodbye.
**Changed:** the match header says Pre-match, Half-time or Full time during those parts of the show. Full time, the table, Stakes and highlights now arrive 60 minutes after kick-off, not 45. Someone who rewinds a live match watches the football without the show. The show is live only, on the Broadcast view: Tactical holds still during it, and the highlights and full match replay don't include it.
**Fixed:** the highlights' team screen said "WEEK 5" for Round 1. It now says the round's name and number.
Database change: 0085 (Stakes settles 60 minutes after kick-off), applied with this release.

## 1.32.0 (2026-11-05)

Headlines: Fewer red cards | Penalties look right

**Fixed (B-31):** too many red cards. A booked player now goes in less hard and is much less likely to get a second yellow, so sendings-off drop from about one a match to about one in every three matches (0.86 to 0.30 a match over test simulations). Yellow cards, goals and everything else stay about the same. This applies to matches simulated from now on (engine 0.3.1).
**Fixed (B-34):** the keeper now walks onto his line for a penalty and stands on it (he stopped about a metre short, then jumped to 0.3 m off it), on matches simulated from now on. The penalty and centre spots are bigger on the video when the camera is close, and on the tactical view, on every match.
Database change: none.

## 1.31.1 (2026-11-05)

Headlines: Stats keep hidden results hidden

**Fixed:** with spoiler-free on, the Stats tab and Overview's Top rated, Top scorers and Top assists still counted results you had hidden, so a list could give a score away. They now leave them out, with a "results hidden" line and Show all, as the table and Team of the week do.
Database change: none.

## 1.31.0 (2026-11-05)

Headlines: Preseason is put away now it's over

**Changed:** once every preseason game is played, preseason is hidden from the table, stats, Team of the week, Fixtures (all views and This round), club pages and players' match logs, and the Preseason | vLeague switch goes away.
**Added:** a "Preseason table, stats and fixtures" link on the current season's card in the Seasons tab (or go to `league.html#preseason`) opens it all again in that browser tab, in purple, with the switch to go back. Links to preseason match pages still work.
Database change: none.

## 1.30.1 (2026-11-05)

Headlines: Player stats wait for full time

**Fixed:** the player popup counted every saved result, so a match still playing out, or (for the office) one that hadn't kicked off, showed up early in a player's stats, match list and maps, final score included. A match now only counts at full time, for everyone, as on the rest of the site.
Database change: none.

## 1.30.0 (2026-11-05)

Headlines: Event weeks dress the match page | Confetti, snow and fireworks

Released together with 1.29.0 below, which wasn't released on its own.
**Added:** event looks now dress the match page: Opening Week, Spring Blossom, Movember, Derby, Festive, New Year's, Australia Day, Last Round, Semi final, Third place final, Grand final and Lunar New Year. The header wears the same design as the video's scoreboard, falling pieces (confetti, snow, ticker tape and more) cross the page's background above the contour lines, and props stand in the bottom corners: a tree with flashing lights and presents, a kangaroo, trophies. New Year's has fireworks. A normal week and preseason matches keep the page as it was. The page's effects hold still while a video plays.
**Added:** on the video (highlights and full match), pieces now fall past the scoreboard with no visible edge, and move on the full match view too.
**Added:** the Spring Blossom, Last Round, Third Place Final and Lunar New Year looks in the Editor's look picker, a Third Place Final round, and a Third place final stage.
**Changed:** Festive, Movember, New Year and Australia Day are redone, and each finals stage has its own finish.
**Fixed:** a plate no longer says the same thing twice ("MOVEMBER ROUND · MOVEMBER"), and the Grand Final's stage can now be set in the Editor (its round wasn't marked as finals).
Database change: 0083 and 0084 (the looks, the Third Place Final round and stage, the Grand Final's round marked as finals), applied with this release.

## 1.29.0 (2026-11-04)

Headlines: A new scoreboard, and Fresh Chalk for Opening Week

**Changed:** the scoreboard on the match video (highlights and full match) is redesigned at the same size. Its background is now artwork: dark mowing stripes on every look, with chalk pitch markings or floodlight beams on some. The score and clock are angled blocks, the score is underlined in both clubs' colours, and the club stripes glow.
**Added:** the Fresh Chalk look, a mown pitch with chalk markings, for Opening Week. A look can now name its artwork (`mow`, `chalk` or `beams`).
**Fixed:** a long name on the plate above the scoreboard no longer touches its edges, and the Derby look's orange bar stays inside the board's corners.
Database change: 0083 (the Fresh Chalk look, set on Opening Week if the round is still on Classic), applied with this release.

## 1.28.2 (2026-11-04)

Headlines: Boosted Captain entrance plays every time

**Changed (S-33):** the Boosted Captain entrance now plays every time the match page is opened or reloaded, instead of once per match on each device. It plays once per page open, so tapping the pills or a live refresh doesn't start it again.
Database change: none.

## 1.28.1 (2026-11-04)

Headlines: See your own Boosted Captain as soon as you submit

**Changed (S-33):** a club now sees its own Boosted Captain entrance and glow on the Predicted lineup as soon as it has submitted the boost. Everyone else, the office included, still sees it from the lock, so it stays a surprise for rivals.
Database change: none.

## 1.28.0 (2026-11-04)

Headlines: Boosted Captain entrance

**Added (S-33):** when the Predicted lineup shows a boosted captain, a gradient C grows to fill the screen over "BOOSTED CAPTAIN" and the player's name, then flies down and lands on the C beside his name on the pitch. It plays once per match on each device, about 4 seconds for each boosted captain, and a tap or Esc skips it. It doesn't play with reduced motion on. A boost stays secret until the line-ups lock, so it can't appear before then.
Database change: none.

## 1.27.0 (2026-11-04)

Headlines: Boosted Captain

**Added (S-33):** Boosted Captain. A switch in the captain's menu and on the submit panel, off by default, turns on a boost for one round. The captain gets +1 offense and +1 defense for that match. While the captain's match rating is below 6.0, every teammate has -0.5 of each, until the rating is back at 6.0 or above; the captain keeps the +1. A club has 5 uses a season, finals included, and none in preseason. A captain who can't play has no boost and the use isn't spent, a postponed match gives the use back, and a random XI can't use it. A boosted captain glows on the line-ups from when they lock, with a short animation (none if reduced motion is on).
**Changed:** finals now use their round's locked team sheets. Before, a finals match with a stage set ignored them and the engine picked the teams.
**Engine 0.3.0:** matches without a boost play exactly as before.
Database change: 0082 (`week_sheets.boost`, `sheet_boosted`, `boost_weeks`, `my_boost_weeks`, changes to `submit_team_sheet` and `lock_due_weeks`), already applied.

## 1.26.2 (2026-11-04)

Headlines: Preseason suspensions stay out of the real season

**Changed:** a red card or two yellows in preseason no longer carries into the real season. The ban is still served in the club's next preseason game if it has one. If it has none, the player is free to play in the real season and the ban waits for next season's preseason.
Database change: none.

## 1.26.1 (2026-11-04)

Headlines: Stakes keeps unplayed matches secret

**Fixed (B-32):** results are saved before a match is played, and Stakes was reading them too early. A player's card could count a match that hadn't been played, saving a result would have paid out picks straight away, and a round left the Stakes page once its results were saved. Stakes now uses a match only after full time (kick-off plus the 45-minute live match). Picks settle within a minute of full time, and a round stays on the page until every game in it is over. No pick had been paid out early, and open picks were left as they were.
**Changed, security checks:** the week-lock and deadline-reminder checks now test the submit-or-random rule from 1.26.0. No change to how locks or reminders work.
Database change: 0081 (`stakes_match_over`, `stakes_settle_due` and the `vleague-stakes-settle` job, plus changes to `stakes_usual_info`, `stakes_club_rating`, `stakes_settle` and `stakes_slate`), already applied.

## 1.26.0 (2026-11-03)

Headlines: Submit your team sheet or get a random XI

**Changed:** when a round locks, a club that hasn't SUBMITTED a team sheet for it no longer plays its last saved sheet. It gets a random XI instead: a 4-4-2 with a random player of the right position in each spot, the rest of the squad on the bench in random order, and a random captain and set-piece takers. The match page shows that team as "4-4-2 · Random XI". My club, the deadline reminder email and the line-ups email say so too.
**Changed, emails:** deadline reminders now go to every club that plays in the round and hasn't submitted for it. Before, saving any change to the sheet counted as picked.
**Fixed by hand:** preseason week 3: Lucky FC and Paragon Rangers FC hadn't submitted, so their old sheets were swapped for random XIs before their matches were played.
Database change: 0080 (`random_week_sheet`, the new lock rule, `week_sheets.random`, the reminder rule), already applied. Edge Function `send-reminders` redeployed.

## 1.25.0 (2026-11-03)

Headlines: Trophies on every team page

**Added (S-31):** every team page has a Trophies card with a row for each competition the club has won or finished runner-up in, with the trophy's picture, the seasons and a count if it won it more than once. A club that has won nothing shows an empty card. The pictures come from Editor → History.
**Changed:** the text-only Honours rows in the Club card are gone, replaced by the Trophies card.
Database change: none.

## 1.24.1 (2026-11-03)

Headlines: Own goals under the right club

**Fixed:** an own goal was listed under the club of the player who scored it. It now shows under the club that gets the goal (still marked as an own goal) on the Game centre scoreboard and in the scorer lists of the highlights and full-match videos.
Database change: none.

## 1.24.0 (2026-11-02)

Headlines: Match ids follow the round codes

**Changed:** every match's id (in its address, `match.html?id=...`) now follows the round code and the clubs as they are: `p1-ccf-prf` for a preseason match, `r1-dtp-sks` for Round 1, `sf-...` and `gf-...` for the finals, with `-2` for a second meeting in a round. Before, an id was made once from the week number and never changed, so many said the wrong round and some the wrong clubs (`w3-ccf-cfc-2` was SKS v TUR). Results, Stakes, Goal of the Week and each manager's opened results all moved with them. The Editor renames ids by itself after any change to the fixtures, so they stay right.
**Kept:** old match links still work: the match page finds where an old id went and shows the new address.
Database change: 0079 (the renaming function, the old-id table; 125 matches renamed), already applied.

## 1.23.3 (2026-11-02)

Headlines: Round links use round codes

**Changed, Fixtures:** round links now use the round code instead of the week number: `#fixtures/round/P1` to `P3` for preseason, `#fixtures/round/1` to `22` for the season, `#fixtures/round/SF` and `/GF` for the finals. Before, `#fixtures/round/5` opened Round 1. Links shared before this change point at a different round now.
No database change.

## 1.23.2 (2026-11-02)

Headlines: Tidier Stakes leaderboard

**Changed, Stakes:** the leaderboard no longer says "No picks settled yet" under every club; the "3 of 5 right" line only appears once a club has picks settled.
No database change.

## 1.23.1 (2026-11-02)

Headlines: Round codes P1–P3, 1–22, SF, GF

**Fixed:** preseason rounds are now Round P1, P2 and P3 (with their names), the season's rounds are 1 to 22, and the finals are SF and GF. The Stakes tab and a club's fixtures printed the raw week number, so the first real round showed as "Round 5"; they now use the round code like the rest of the site.
No database change.

## 1.23.0 (2026-11-02)

Headlines: Result prices follow the players' ratings all season

**Changed, Stakes:** 1.22.0 fixed each club's strength at the moment the engine games were played, so rating changes during the season would not have moved the prices. Now every time a match is priced, the database reads the current ratings of each club's best goalkeeper, 4 defenders, 3 midfielders and 3 forwards. What each rating is worth in goals was measured from 1,115 match-engine games, 330 of them with deliberately varied squads, and the chances it gives match what the engine actually did. A rating change shows up in the next price with no re-run (for example, +2 on DTP's forwards takes their home chance against SKS from 46% to 55%). The fit only needs redoing if the match engine itself changes.
Database change: 0078 (the coefficients, the club strength read live from players, the pricing), already applied.

## 1.22.0 (2026-11-02)

Headlines: Result prices come from the match engine

**Changed, Stakes:** the chances behind the game predictors are no longer a guess from squad value. The real match engine played 785 games (every pairing of clubs, home and away), a goals model was fitted to what it did, and each match's chance of a home win, a draw and an away win comes from that model. Checked against the engine's own games, a chance of 45% happened 45% of the time. The honest result is that the engine is very open: no side is more than about a 55% favourite, so prices run roughly 1.8× to 4.8×, and a 12× shot would be wrong.
**Added, Stakes:** a small random error on every match's chances (12% of each chance by default, the same all week, different for every match), so the prices can't be used to read results. Editor → Stakes has a "Random error on result chances (%)" box; 0 makes the prices exact.
**Added:** `supabase/tools/stakes_model.py` plays the engine and fits the model. Run it again when squads change, then put the new numbers in a migration.
Database change: 0077 (the club ratings table, the error, the pricing), already applied.

## 1.21.1 (2026-11-02)

Headlines: Softer result prices

**Fixed, Stakes:** the result prices in 1.21.0 leaned too hard on squad value and on a few early results, so a side like SKS away at DTP paid nearly 13×. Ratings now weigh squad value half as much and early results less, so prices spread out only as the season shows it (that match is now about 5.9×, and most games sit between 1.8× and 3.7×).
Database change: 0076 (replaces the two rating functions), already applied.

## 1.21.0 (2026-11-02)

Headlines: Game predictors pay by the real chance

**Changed, Stakes:** a win, draw or loss no longer pays the same 2.2× or 3× for every match. Each match now has a chance for a home win, a draw and an away win, worked out from each club's squad and its results so far (preseason included), and each result pays about 1 ÷ its chance, less a small cut. A strong favourite at home might pay 1.2×, an even match around 2× to 3.5×, and a long shot up to 15×. Each button shows its chance and payout, the price can move until the round locks, and your pick keeps the payout it was placed at.
**Changed, Editor → Stakes:** "Right win pays" and "Right draw pays" are replaced by "League's cut on results (%)" (default 8) and "Biggest result payout" (default 15).
Database change: 0075 (new settings, the chance and price on each result stake, the slate and the pick function), already applied.

## 1.20.0 (2026-11-02)

Headlines: Stakes by the round, with goals and shots, and an expected figure on every card

**Added, Stakes:** forwards can now be offered **goals**, **shots** or **shots on target**, spread across the round so it isn't all one stat. Every card shows the player's **Expected** figure for the stat in a full match, worked out from every game he has played, **preseason included**, with a line under it saying how many matches it rests on (and how many were preseason). Until a player has two games' worth of minutes his figure is steadied by his position's average, and the card says so.
**Added, Stakes:** tap a player's photo, name, line or expected figure to open his player popup. Player names in "Your picks" open it too.
**Changed, Stakes:** a round's stakes now appear **7 days before the round's first game**, made from each club's squad when no team sheet is in yet (a player who doesn't play is refunded, as before). The whole round **locks when its first game starts**, not game by game; locked rounds stay on the page with a "Locked" tag until every game is played, and Take back goes away.
**Changed, Editor → Stakes:** goals and shots are new tick boxes under the stats; Lines open this many days ahead is now 7.
**Fixed, Stakes:** a stat missing from a played match counts as 0 instead of refunding the pick.
Database change: 0074 (new stats, the round lock, the expected figure, the slate; coming rounds' unpicked stakes are remade), already applied.

## 1.19.2 (2026-11-02)

Headlines: Reset wallets reaches every account

**Fixed, Stakes:** Editor → Stakes → Reset wallets only reset wallets that already existed, and a wallet is only made when a manager first opens Stakes. Anyone who hadn't opened it yet was missed and later started at the starting Coins instead of the reset amount. The reset now gives every account a wallet at the amount you choose, opened or not.
Database change: 0073 (replaces the reset function), already applied.

## 1.19.1 (2026-11-02)

Headlines: The five-goal video no longer freezes

**Fixed, Goal of the week:** "Download all 5 as one wide video" froze for several seconds part-way through, because each goal's pictures were loaded while it was recording. They are now all loaded first (the button says "Loading the goals…"), then it records without stopping.
No database change.

## 1.19.0 (2026-11-02)

Headlines: Instagram clips for Goal of the week | A branded winner video

- **Added, Goal of the week:** Editor → Goal of the week now makes Instagram-sized videos (1080 × 1920, for Reels and Stories). Each of the five goals has an "Instagram clip" button, and "Download all 5 Instagram clips" records them one after another. The 16:9 download is still there.
- **Added, winner:** press "Make winner" on the goal the WhatsApp vote picked, then "Make the winner's Instagram video": a vLeague intro, the goal with a panel for the scorer, club, score, minute and stats (distance, xG, header or volley, passing move, assist), a GOAL flash at the moment of the goal, and an outro with the address (about 9 seconds). It shows a preview to check before you download, with a caption to copy.
No database change (the winner is saved with the round's goals).
## 1.18.1 (2026-10-28)

Headlines: Every club on the Stakes leaderboard

**Fixed:** the Stakes leaderboard left out clubs whose manager had not opened Stakes yet, and left out accounts with the office role (including the Turtle account), and only showed the top five. It now lists every club, by club name, with each club's Coins (a club that has not played shows the starting Coins).

**Changed:** the leaderboard rows use the club name instead of the manager's name, and the tour says "richest clubs".

Database change: 0072 (the leaderboard lists every club), already applied.

## 1.18.0 (2026-10-27)

Headlines: Assistant referees in the picture | Throw-ins and corners you can see

**Added:** in the Full match / Broadcast view, an offside now shows the assistant referee on the touchline with the flag held straight up. The camera opens out a little to hold him, the flag and the players on the offside line, then eases back.

**Added:** when the ball goes out, the assistant on that side runs to the spot and shows the restart with the flag, pointing the way the ball is going: a throw-in towards the goal the throwing team is attacking, a goal kick up the pitch, a corner down at the corner flag. The camera now frames the touchline or the corner for these, so throw-ins on the near side, which used to be out of the bottom of the picture, are in view. Nothing is zoomed in on: it is the normal wide shot, a little wider where it needs to be.

**Changed:** the flag is bigger, so it reads in the wide shot.

**Fixed:** the browser console warning "Multiple GoTrueClient instances detected". Two parts of a page asking for the database at the same moment could each build their own sign-in client; they now share one. It was harmless, and signing in and out work as before.

## 1.17.1 (2026-10-27)

Headlines: Broadcast view is back

**Fixed:** the Broadcast / Full match view had disappeared from the match page. A comment added in 1.17.0 swallowed part of a line in the broadcast view's code, so the view failed to load and the page quietly hid its tab. Highlights, the scoreboard and the tactical view were not affected.

## 1.17.0 (2026-10-27)

Headlines: Event scoreboards | A look for every round or match

**Added:** four event looks for the scoreboard: **Movember**, **Australia Day**, **New Year** and **Festive**. Each has its own colours and decoration (a big moustache behind the score that also replaces the dash between the scores, the Southern Cross, sparkle and confetti, a string of lights with snow), on the Game centre's scoreboard and on the score bug over the match video (broadcast and highlights). The layout stays the same; only the skin changes.

**Added:** a look picker in Editor > Fixtures. Every round has one (the look for the whole week) and every match has one (its own look, or "Same as the round"). Each choice shows a small preview of the design and saves at once. The old Scoreboard look dropdown in round settings is replaced by it.

**Changed:** the referee and assistants wear one shared kit per match that clashes with neither team's shirts.

**Fixed:** a second yellow shows as one yellow-and-red mark on the scrubber, not two yellows.

**Changed:** looks now come from one list (`js/looks.js`), so a new look or effect is a small addition and works on every scoreboard. How: `docs/LOOKS.md`.

Database change: 0071 (a look column on matches and the four new looks), already applied.

## 1.16.2 (2026-10-27)

Headlines: More realistic shots

**Changed:** shots are now aimed at different heights, so goals go in across the whole frame (including the top corners) instead of almost always low. Better finishers go for the corners more often and miss more when they do, and long shots balloon over the bar more. Results and shot counts stay in the realistic range (about 3.3 goals and 27 shots a match).


## 1.16.1 (2026-10-27)

Headlines: Stakes only in the real season | Cleaner pages

**Changed:** Stakes now runs only for real-season rounds. Preseason rounds get no stakes, show none and refuse picks.

**Removed:** the explanatory filler lines under the Stakes wallet and in its tour, and on the match, line-up, home, suggest, draft and kit pages. Keys and interaction hints stay.

Database change: 0070, already applied.

## 1.16.0 (2026-10-26)

Headlines: Stakes game predictors are win, draw or win

**Changed (MU-1):** the game predictors below the Stakes cards are now simply Team A win, Draw or Team B win, like FotMob's Predict. Every game of the round has three big choices, each showing what it pays; tap one (it lights up in that club's colour), set your stake and Lock in. A right win pays 2.2 times your stake and a right draw pays 3 times; both are settings in Editor > Stakes. This replaces the exact-score predictor. A pick keeps the payout it was placed at, and your pick history names the result and the final score.

Database change: 0069, already applied.

## 1.15.1 (2026-10-26)

Headlines: Stakes averages made honest

**Fixed (MU-1):** a Stakes card said "Averages 33.8 a match" even when the player had played fewer than two full matches, when the number was really his position's average. It now says "Averages 33.8 a match" only for his own average, "Keepers average 3.5 a match" (or Forwards, Defenders, Midfielders) when he has played fewer than two, and "Starting line, no matches yet" when nobody in his position has played. The lines themselves are made exactly as before.

Database change: 0068, already applied.

## 1.15.0 (2026-10-26)

Headlines: Game predictors | Leaderboard on top

**Added (MU-1):** game predictors. Below the stake cards, every game of the round has its own score predictor. A red - and a blue + under each team's score set the score you expect (the tiles light up once you touch them), tap the Stake pill to change your stake, then Lock in. The exact score pays 8 times your stake and the right result with the wrong score pays 2 times (both are settings). A locked-in prediction shows what it pays and can be taken back until picks close.

**Changed (MU-1):** the big cards are player over/under stakes only (at most 8 a round). The leaderboard is now a strip along the top of the Stakes page. Editor > Stakes has a "Show the game predictors" switch and the two payouts.

Database changes: 0066 (a predictor for every game) and 0067 (the round's stakes are all player stakes), already applied.

## 1.14.0 (2026-10-26)

Headlines: Stakes redesigned | Guess the score

**Changed (MU-1):** Stakes is now a set of cards, at most 8 a round (set in Editor > Stakes). Each is its own card: the player's portrait on his club's colour, his match, the line in big type and how much he usually does, then a big red UNDER on the left and a blue OVER on the right. The stakes are the most valuable starters across the whole round, with at most 2 from one match. Every card is the same height and the grid fills every row, so nothing sits alone underneath; the stake chooser slides over the card instead of making it grow.

**Added (MU-1):** guess-the-score stakes. Some of a round's stakes (2 by default) are a match drawn at random where you predict the final score, with a + and a - under each team's score (hold to run). The exact score pays 8 times your stake and the right result with the wrong score pays 2 times; both are settings.

**Changed (MU-1):** the Stakes intro no longer shows a tagline.

**Fixed (MU-1):** a stake smaller than 10 Coins was refused even when the smallest stake was set lower.

Database changes: 0064 (stakes per round) and 0065 (score predictions), already applied.

## 1.13.2 (2026-10-26)

Headlines: Stakes intro fix

**Fixed (MU-1):** the Stakes intro now fills only the part of the screen you can see, so you always see it, and the page loads behind it.

No database change.

## 1.13.1 (2026-10-26)

Headlines: Stakes intro

**Added (MU-1):** a short intro plays when you open the Stakes tab: a coin drops in and spins, STAKES rises letter by letter, then the cards slide in. A tap or any key skips it, and it doesn't play if you have reduced motion on.

No database change.

## 1.13.0 (2026-10-26)

Headlines: Stakes settings in the Editor

**Added (MU-1):** Editor > Stakes has every Stakes setting (starting Coins, daily top-up, bail-out, payout multiplier, stake limits, lines per club, which stats are offered, how hard the lines are, when betting locks, leaderboard on or off), a switch to show the Stakes tab, a switch to open or close betting, and a wallet reset. The Stakes tab is hidden from managers until the office switches it on. A pick keeps the payout it was placed at, so changing the multiplier never changes picks already made.

Database change: 0063 (Stakes settings), already applied.

## 1.12.0 (2026-10-26)

Headlines: Stakes tab | Click any player name

**Added (MU-1):** a Stakes tab on the dashboard: over/under bets on key players' stats, using fake Coins. New database tables (0061).

**Added:** every player name opens a player card with detailed stats, a match log, league places, and shot and position maps.

**Added (S-34):** assistant referees. Two run the touchlines in lime tops, level with the second-last defender (the offside line). The flag goes straight up for an offside and waves for a foul near the touchline that led to a card or a penalty. Shows in the match viewer and the highlights, for every match.

**Added (S-35):** a club can make up to three special kits. Once the Special kit is made, an "Add a special kit" button adds Special 2 and Special 3. They can be picked for a match like the first one, and the automatic away-shirt rule tries each in turn. Small database change (0062, widens the allowed kit names).

**Added (S-33):** a missed or saved penalty now has the red ball on the Lineup pitch and a "Penalty saved / missed" tag with a red dot in the Highlights (the Events list already had the red ball). The Lineup icon shows for matches played from now on and for live ones.

**Fixed (B-28):** two moments close together in the same stoppage (a save then the rebound goal) now play as one continuous replay, with no wipe between them.

**Fixed (B-27):** at a penalty the referee now stands beside the box, clear of the line of players, until just after the kick.

**Fixed (B-29):** when a foul earns a card, the referee goes to the player who earned it and shows it to him, not to where the foul happened.

Database changes 0061 (Stakes) and 0062 (kit names) are already applied.

## 1.11.4 (2026-10-26)

Headlines: Penalties: keepers in the right places

**Fixed (B-27):** at a penalty the taker's own goalkeeper no longer stands in the line of outfield players outside the box; he stays back by his own goal. The keeper facing the penalty now starts exactly on his goal line, in the centre, instead of up to a metre off it. Applies to matches played from now on; matches already played are unchanged.

No database change.

## 1.11.3 (2026-10-26)

Headlines: Suggest changes is back, dates on the team fixtures

**Fixed:** the "Suggest changes" link was missing from the footer of the league-style pages (league, team, club, match, editor, kits, settings). Managers and the office see it there again.

**Changed:** Fixtures sorted by team now show each match's date above its time or score.

No database change.

## 1.11.2 (2026-10-25)

**Fixed, Fixtures planning:** preseason rounds no longer count as games in the Who plays who table, the season planner or the Add the next round pairing (who has met, home and away, and the round count it suggests). Test matches were already left out.
No database change.

## 1.11.1 (2026-10-25)

**Fixed, season planner:** the preview named rounds by their database week number ("round 6") instead of the Editor's round names, so unnumbered weeks such as preseason threw the count off. It now shows the same labels the rounds will get ("Round 1").
No database change.

## 1.11.0 (2026-10-25)

- **Added, season planner:** Editor → Fixtures has "Plan the rest of the season". Pick how many rounds (it suggests enough to finish the current round robin), and it tries dozens of plans and previews the best one with a score out of 100: every pair meeting equally often, home and away level, no long home or away runs, fair byes and rematches kept apart. Press Create to save the rounds, dated a week apart like the last round.
- **Added, Who plays who:** a club-by-club table in Editor → Fixtures showing how many times each pair meets, with the home and away split and games played on hover. It includes the planned rounds while you preview them.
No database change.

## 1.10.1 (2026-10-24)

- **Fixed, insights:** a preseason match's calendar insights (opening match, first home or away match, days since the last match) now count the earlier preseason games, so the second preseason game no longer says every club is playing its first.
- **Fixed, line-ups:** the match page's lineup card, the win chance and the insights only use a team sheet the club actually submitted. A draft that the lock picked up for a club that never submitted is no longer shown or used as its line-up.
No database change.

## 1.10.0 (2026-10-24)

- **Fixed, shot map:** the little goal now shows where a shot crossed the line as the shooter sees it (standing on the pitch facing the goal), and the line from the shot on the big pitch ends at the matching side of the goal. Before, shots at one end of the pitch showed on the wrong side. Which goal a shot was aimed at now comes from each half's attacking direction in the match file.
- **Changed, shot map:** every shot on the pitch is the same size, goals included (it used to follow xG).
No database change.

## 1.9.2 (2026-10-24)

**Fixed, Goal of the week:** the Editor's tab no longer gives away goals from matches that have not kicked off yet. Rounds and goals only count once their match has kicked off (the Test matches round is unchanged). Reset a week and find the best 15 again to clear any shortlist made earlier.
No database change.

## 1.9.1 (2026-10-24)

**Changed, ladder order:** clubs level on points are now split by goal difference, goals for, goals against, fewest red cards, fewest yellow cards, head to head among the clubs still level, away goals (most), then name.
No database change.

## 1.9.0 (2026-10-24)

- **Added, shot map:** the match page's Stats tab has a shot map after FotMob's: one pitch with both clubs' shots in their colours (ring = missed or blocked, filled = on target, ball = goal, size = xG), the picked shot's type, situation and result with a little goal and its xG and xGOT, arrows to step through the shots, and All / 1st / 2nd pills.
- **Added, xG by type of play:** the Stats card has an Expected goals group: xG, xG open play, xG set play, non-penalty xG and xG on target. xGOT is an estimate worked out from where the shot crossed the line, as the engine does not rate placement.
- **Changed, Goal of the week:** the Editor's "Download all as one video" now makes an edited reel: branded intro, a title card and lower-third for each goal, the highlights' blue wipes, and an outro.
- No database change.

## 1.8.3 (2026-10-24)

**Changed, team pages:** the Suspended card is redone: each player shows their kit icon, name, number and position, with a Reason column; the card is red so a ban reads as bad news.
No database change.

## 1.8.2 (2026-10-24)

**Added, team pages:** a Suspended card under the table on a club's Overview, listing the players banned for the club's next game and why. Results hidden by spoiler-free mode stay out.
No database change.

## 1.8.1 (2026-10-24)

**Changed, Team of the week:** a round's team now shows only once every game in that round has been played (postponed games do not hold it back).
No database change.


## 1.8.0 (2026-10-23)

- **Added, suspensions:** a player sent off (red card or two yellows) can't be picked for their club's next game. On the team sheet they show greyed out as "Suspended" with the reason, they're left out of the XI, the bench and Pick best XI, and a saved sheet that had them is refilled. Only finished matches count, so nothing shows before kick-off. The match engine already left them out.
- **Added, match page:** under Substitutes, a player suspended for that match shows with a red name and the reason ("Suspended · Red card v LFC (week 2)").
- **Added, preseason scorebug:** the score bug on the broadcast and highlights has a purple plate, outline and clock for preseason matches.
- No database change.

## 1.7.2 (2026-10-23)

**Changed:** the match page's top card (round, clubs, date and time, and the Preview / Head-to-Head tabs) is outlined in purple all the way round for a preseason match.

No database change.

## 1.7.1 (2026-10-23)

**Fixed:** red-card marks showed beside the clubs on the Fixtures tab, the Overview round card and team pages for a match that had been simulated ahead of time, before it kicked off. They now show only once the match has finished (or, while it is live, as they happen). The old Game centre's "Met this season" line also left out matches that haven't been played yet. A test covers it.

No database change.

## 1.7.0 (2026-10-23)

Headlines: Editor Fixtures match cards

**Changed:** Editor, Fixtures is redone. Each match is a card with an outline that says its state: blue "To simulate", red "Kicked off, not simulated", green "Simulated" (with "Hidden until kick-off" while it is still to come), dashed amber "Postponed", dashed grey "No kick-off yet". Cards sit two across where there is room. The kick-off, clubs, kits and buttons are laid out inside each card; a preseason round gets a purple edge and tag. Every button and setting works as before, and no score is shown.

No database change.

## 1.6.3 (2026-10-23)

**Changed:** Editor, Fixtures no longer shows the score of a simulated match. A played match says "Simulated" instead, so the office can't read results before they are released and managers have nobody to ask. Play again and Remove result still work as before.

No database change.

## 1.6.2 (2026-10-23)

**Changed:** the table and stats switch now reads Preseason | vLeague (it said Season).

No database change.

## 1.6.1 (2026-10-23)

Headlines: Players turn, with faces and printed backs

**Changed:** players in the match views (Highlights and Full match) now have a front and a back. A player turns to face the way he runs (or the ball, when standing), seen from whichever camera is showing: a simple face and a hairline on the front, hair and his surname and number on the back. The shirt is drawn from the kit editor's own design (pattern, whole-kit art, uploaded logo, and now the club crest, which was missing), with the small chest number at the front and the surname and big number at the back, placed exactly where the editor puts them. Each player's own name and number are printed, not the editor's sample text.

**Fixed:** players were drawn tiny on steep and far cameras (the cable cam, the gantry, the corner, the wide shot). A player is now drawn at his real height for the camera's distance whatever its tilt, never smaller than a set minimum, and the wide and gantry cameras are a little closer.

No database change.

## 1.6.0 (2026-10-23)

Headlines: Preseason table and stats

**Added:** "Preseason" is now a round Type in Editor, Fixtures (beside Regular, Special and Finals). A preseason round is shown in deep purple (#8522f0) with a Preseason tag in Fixtures, the match page, My club's position and the "Which round is this team sheet for?" picker. While preseason is on, the Overview table, Stats tab, leaders, Team of the week and each team page's table show the preseason games only (a purple "Preseason table"). They switch to the real season on their own once every preseason game has finished, or the first real match kicks off, whichever is first. A Preseason | Season switch on the table and Stats lets anyone look at the other one at any time, and the choice is remembered until the phase changes. Preseason results are kept, never deleted, and never touch the real ladder, the Shield, win chances or form.

**Changed:** one shared rule (`js/scope.js`) now decides which table a game belongs to, instead of each page repeating it.

Database change: `0059_preseason_rounds.sql` and `0060_preseason_kind.sql` (the round Type "preseason"; rounds 2 to 4 are set to it). Already applied.

## 1.5.1 (2026-10-23)

Headlines: No more false line-up warning

**Fixed:** the "Line-ups due" dot on the Club button and the "Line-ups due shortly" pop-up kept appearing after a team sheet was submitted. They now look at the submitted sheet for the club's next round, and no longer show for a round the club doesn't play (a bye or postponed match).

No database change.

## 1.5.0 (2026-10-23)

Headlines: Team sheet shows Submitted; space pauses matches

**Changed:** once a team sheet is submitted and unchanged, the panel says SUBMITTED and offers a button to submit the next round's sheet instead of asking again.
**Added:** pressing space while watching a match pauses and plays it.

No database change.

## 1.4.1 (2026-10-22)

Headlines: Shirt number colour in matches

**Fixed:** the print colour a manager picks in the kit editor now shows on the shirt numbers in the match viewer and highlights. Before, the number was always black or white.

No database change.

## 1.4.0 (2026-10-20)

Headlines: Voting moves to WhatsApp

**Removed:** the Vote tab and the Goal of the week card on the league page. Voting now happens on WhatsApp.
**Added:** in the Editor, once the five goals are picked, each clip can be downloaded on its own, or all five as one video.
**Changed:** the Editor no longer opens voting.

No database change.

## 1.3.1 (2026-10-18)

Headlines: Kits on the predicted lineup

**Changed:** the portraits on the Predicted lineup now wear the club's real kit as soon as the club submits its team, not only after the lock.

No database change.

## 1.3.0 (2026-10-18)

Headlines: Faces everywhere | Real kits on portraits

**Added:** player portraits now show in more places: Team of the Week, the stat leader cards and full stat lists, both match lineups (Predicted and as played), the My club pitch and squad picker, the squad list on each team page, the scorer and card rows in a match's Events, and the Goal of the week cards and ballot.
**Changed:** in the match lineups the portrait wears the club's real kit for the match (once the lineup has locked), and the shirt number now sits beside the surname (7 Rodriguez) instead of on the shirt. The My club pitch and the Draft tab dress the portraits in the club's real home kit (and goalkeeper kit) too. On the My club pitch the slot name (ST, CB) moves to a small tag on the portrait.
**Changed, also in this version:** a goal's scoring club now comes first in the Goal of the week lines ("Neegy FC · v Lucky FC · 23′"); a penalty goal is marked (pen) in the scorers under a match's score.

No database change.

## 1.2.0 (2026-10-18)

Headlines: Player portraits | Faces on the Draft tab

**Added:** every player now has an illustrated portrait in his club's colours, drawn in the browser from his id (`js/portrait.js`), so no image files are stored. Each player has a look (European, Latin, Middle Eastern, South Asian, East Asian, Black or Pacific Islander) that sets his skin tone, hair, beard and facial features. They show on the Draft tab: the board, Available players, My queue, Team values and the player card.
**Added, Editor > Players:** a portrait on every row (click it for a new face), a Look picker, and a "Set looks from names" button. New and pasted players get a look from their name.

**Database change:** migration 0058 adds `look` and `face` to `players` (additive, already run on the live project; the 200 existing players have had their looks set).

## 1.1.0 (2026-10-18)

Headlines: Kit sheet download

**Added:** a "Download kit sheet" button on the Kits page. It saves one picture of all four kits (Home, Away, Goalkeeper, Special) in a grid, with their names and the club name in the team colour.

No database change.

## 1.0.0 (2026-10-16)

Headlines: the new league page | Match pages, redone

This is vLeague 1.0: the website revamp replaces the old site.

**Database change:** migrations 0053 to 0057 (all already run on the live project, and all additive). If anything goes wrong, `v0.69.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, whole site (the website revamp, WR-01 to WR-45):** one FotMob-style league page. A header card with Club, Settings and Editor buttons and a Seasons toggle, then tabs for Overview, Table, Fixtures, Player stats, Team stats, Seasons, News and Draft (with a LIVE indicator). Everything needs sign-in, and the guest dashboard and the old navigation and pages are gone.
- **Added, league tabs:** the full table with Finals and Wooden spoon zones and All / Home / Away / Last 5 filters; Fixtures by date, round or team; Overview widgets and Team of the week (S-09); stat cards and full stat lists; the Seasons tab; the News tab (the old Inbox).
- **Changed, match page:** new frame, header and tabs: Preview (team form, insights, predicted line-ups, win chance), Head-to-Head, Facts, Lineup, Stats, and Highlights / Replay / Live under the header. My club, Settings and Kits are redesigned to fit.
- **Added:** vLeague Shield for the table leader once every league match is played (S-26); custom formations (S-30); a rating cost for players out of position (S-25); arrow keys and F in the match viewer (S-28); Goal of the week (S-05).
- **Fixed:** match ratings (B-20); name tag stripe uses the team colour (B-22); highlights no longer capped at three minutes (B-23); free kicks now get shot at (B-21); keepers move toward the ball on goals instead of away (B-26).

## 0.69.1 (2026-10-12)

Headlines: the Test page can choose kits too

Needs 0052 (already run). If anything goes wrong, `v0.69.0` is the version to go back to.

- **Added, Editor > Test:** a Home kit and an Away kit choice for the test match, listing the kits of the clubs you picked (a random club stays automatic).

## 0.69.0 (2026-10-12)

Headlines: the Editor can choose which kit each team wears in a match

**Database change:** run `supabase/migrations/0052_fixture_kits.sql` (adds `home_kit` and `away_kit` to fixtures). Until it is run, the new choice is hidden and nothing else changes. If anything goes wrong, `v0.68.2` is the version to go back to (`docs/RELEASING.md`).

- **Added, Editor > Fixtures:** each match has a kit choice for the home side and the away side, listing the kits that club has made in the kit studio (Home, Away, Special, under the names the club gave them). "Automatic" leaves it as before.
- **Changed, Game centre and match views:** a kit chosen in the Editor wins over the kit a team picked on its own team sheet, which still wins over the automatic choice. Changing a match's teams clears the choice.

## 0.68.2 (2026-10-11)

Headlines: Home is back to how it was before 0.68

No database change. If anything goes wrong, `v0.68.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Home:** the 0.68.0 and 0.68.1 redesign is undone: the match band, the random photos and the notice strip are gone, and Home is laid out as in 0.67.1 again (club header, What's new note).
- **Changed, everywhere:** sections on My club, League, Inbox and Settings are back in their boxes, as in 0.67.1.
- **Removed:** the nine Home photos in `assets/img/home/`.

## 0.68.1 (2026-10-10)

Headlines: a new background on Home every visit

No database change. If anything goes wrong, `v0.68.0` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Home:** the band at the top shows one of nine football photos, picked at random each time you open Home (floodlit stadium, stands at sunset, a full crowd, empty seats, a kick, a challenge and two balls on grass). The photos are from Unsplash, resized for phones (150 to 550 KB each). Photos showing a real club's or brand's name were left out.

## 0.68.0 (2026-10-10)

Headlines: a calmer Home built around your next match | sections across the app lose their boxes

No database change. If anything goes wrong, `v0.67.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Home (S-15):** rebuilt on the guest dashboard's pattern. One band at the top, over the stadium in your club's colour, holds your next match: both crests, the kick-off time big, how long until kick-off and until your line-up locks, and one button (Pick your XI, Change your XI, or Watch live during the match). Match preview is a text link beside it. Once the week locks, both team sheets fold inside the band under "See line-ups". The separate club header is gone (your club is already in the band and the colours).
- **Changed, Home (S-16):** Your season is two lines: position, points and form, then your last result. The full table stays on League.
- **Changed, Home (S-17):** What's new and the club-changes notice are one thin strip above the match, one message at a time. You can close What's new (until the next version) and "Waiting for the league office". "Club changes sent back" stays until it's fixed.
- **Changed, everywhere (S-11):** sections on My club, League, Inbox and Settings are flat, as on the guest dashboard: a bold heading over a thin line instead of a rounded box.

## 0.67.1 (2026-10-10)

Headlines: every custom kit shows again (B-17); trophy cabinet is a club’s history (B-19)

Database change: migration `0051_kit_office_uploads.sql` (applied). If anything goes wrong, `v0.67.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed (B-17):** whole-kit designs and logos uploaded by a league office account were saved but never shown, so the kit appeared in its average colours (three of FC Turtle’s four kits). Uploads now go live straight away whoever makes them, and the three stuck kits are live. The office can still reject a kit. On team pages, the header band and the players’ shirts now show a club’s uploaded home design too, not its average colour.
- **Removed (B-19):** the Club history text on team pages and its field in Editor → Clubs. A club’s history is now its trophy cabinet (from Editor → History). Text already written is kept in the database, not deleted.

## 0.67.0 (2026-10-10)

Headlines: team pages redesigned

No database change. If anything goes wrong, `v0.66.0` is the version to go back to (`docs/RELEASING.md`).

- **Changed, team pages:** a new design. The top is a band of the club’s own home-kit fabric with the crest on its edge, and the name, motto, manager and stadium, last five results and ladder position sit below it on the page, so they read clearly whatever the club’s colours. The squad hangs in a dressing room: one shirt per player in the club’s home kit (or its colours) with their number on it, then the trophy cabinet, kits, weekly cap and club details.
- **Fixed, team pages:** the diagonal sash covered the club name and text on some clubs; very bright club colours filled the whole header; crests sat in a hard square box; the trophy cabinet’s shelf cut through its captions; the code and short name repeated the name.

## 0.66.0 (2026-10-10)

Headlines: league history, trophies and trophy cabinets

Database change: migration `0050_league_history.sql` adds the history tables and a public `trophies` picture store (only the office uploads), and removes `clubs.honours` (never filled in; the cabinet replaces it). If anything goes wrong, `v0.65.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, History page** (`history.html`), open to everyone: built like a clubhouse honours board. The latest champions lead the page with their trophy; then one board per competition lists every season’s winner and runner-up, newest first, with season notes and a roll of honour (titles by club) below. Linked from League and the guest dashboard.
- **Added, Editor → History:** add seasons, competitions (League, Grand Final, Christmas Cup…) and past teams. Each competition has a winner’s and a runner-up’s trophy picture (400 × 400 PNG), and any single award can have its own picture. Winners and runners-up can be a current club or a past team (kept by name, code and manager), so clubs that have left still get their credit.
- **Added, team pages:** a **trophy cabinet** under the club’s header, worked out from the history (how many times, and which seasons).
- **Removed:** the typed-in Honours field in Editor → Clubs (from 0.65.0); the cabinet replaces it. The club History text stays.

## 0.65.0 (2026-10-10)

Headlines: a page for every team (S-04)

Database change: migration `0049_club_history.sql` adds `clubs.history` and `clubs.honours`. If anything goes wrong, `v0.64.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, team pages** (`team.html?c=CODE`), open to everyone, guests too. The top is cut like the club’s shirt: its colours with a sash in the second colour, the crest, the name and motto, and the last five results (each opens the match). Below: the squad by position with shirt numbers, ratings and values; the squad’s value against the $125,000 weekly cap; the club’s kits; its details (code, short name, colours, stadium, manager); and its history and honours. Results you haven’t revealed stay hidden (spoiler-free).
- **Added, Editor → Clubs:** **History** (short text; **bold** and *italic* work) and **Honours** (one per line, for example “Championships: 1”) for each club, shown on its team page.
- **Changed:** club names in the League table open their team page, and My club has a **Team page** button.

## 0.64.0 (2026-10-10)

Headlines: drag and drop on the team sheet (S-01)

No database change. If anything goes wrong, `v0.63.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, My club → Team sheet:** drag a player from the Players list onto a spot on the pitch to put them there, drag one pitch player onto another to swap them, or drag a pitch player back onto the Players list to bench them. It works with a mouse or by touch (on a phone, hold a name in the list for a moment, then drag). Drag near the top or bottom of the screen and the page scrolls, so you can reach a spot that's off screen. Tapping to pick still works as before.
- **Added:** a **Clear all positions** button under the pitch puts everyone back in the Players list so you can redo your XI from scratch (with an **Undo**). While you drag, empty spots on the pitch light up so you can see where to drop.

## 0.63.0 (2026-10-10)

Headlines: a big SUBMIT button for team sheets

Database change: migration `0048_submitted_sheets.sql` (applied). If anything goes wrong, `v0.62.1` is the version to go back to (`docs/RELEASING.md`).

- **Added, My club → Team sheet:** a big **Submit team sheet** button in your club's colour, with a line saying whether the next round is submitted. Press it, pick the round (each upcoming round your club plays is listed with the opponent, kick-off and when it locks) and press Submit. You can submit ahead for later rounds, submit again after changes, or withdraw a submission, until that round locks.
- **How it counts:** your sheet still saves as a draft while you edit, so nothing is lost. When a round locks, the sheet you submitted for it is used; if you didn't submit, your latest saved sheet is used, as before. If your XI isn't full, Submit tells you (empty spots are filled automatically).
- **Database:** new `submitted_sheets` table (your own club only; written only through `submit_team_sheet()` and `withdraw_team_sheet()`, which check the round is yours and hasn't locked). Locking now prefers a submitted sheet; `week_sheets.submitted` records which was used.

## 0.62.1 (2026-10-10)

Headlines: drag rounds to reorder them again (Editor → Fixtures)

No database change (it uses `office_move_weeks()`, which is already there). If anything goes wrong, `v0.62.0` is the version to go back to (`docs/RELEASING.md`).

- **Added back, Editor → Fixtures:** the six-dot handle on each round (taken out in the 0.40 rebuild). Drag a round by it onto another round to take its place; the rounds in between shift along one. Or focus the handle and press the up or down arrow. Matches, round settings and deadlines all move with the round, open rounds stay open, and a round with locked line-ups can't be moved (its handle is greyed out). Only whole rounds move: matches don't drag between rounds.

## 0.62.0 (2026-10-10)

Headlines: press and media duties removed (S-03)

No database change (the press tables and their rows are kept, just no longer used). If anything goes wrong, `v0.61.5` is the version to go back to (`docs/RELEASING.md`).

- **Removed, Inbox:** press conferences. Managers no longer get press questions before a match, and there are no answer meters or quotes. Reactions on league news stay.
- **Removed, matches:** press answers no longer nudge a club's ratings (they could move them up to 3%). Every match is played on the players' own ratings.
- **Changed, code:** the press code is gone; news reactions moved to their own small file (`js/news-reactions.js`).

## 0.61.5 (2026-10-10)

Headlines: DeepClean 1, signed-in pages (B-17)

No database change. If anything goes wrong, `v0.61.4` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, Editor on phones:** the tab row (Clubs, Players, Fixtures, News, Draft, Test) made the whole page wider than the screen, so phones showed the Editor zoomed out. The tabs now scroll sideways and the page fits.
- **Fixed, Home → Your season:** the form (and the last match) counted test matches, so a club with no real games showed "L W". Test matches are left out, as they already were from the table.
- **Fixed, Matches:** a club that hasn't played said "No games yet" twice. Once now.
- **Fixed, My club:** on phones the line under the club's name could start with a dot ("· Luke Grogan · FC Turtle Stadium"). The motto has its own line, and the manager and stadium never split.
- **Fixed, Editor → Clubs:** six old set-up requests showed broken crest pictures (the crest moved when the club got its final code). They now show the club code instead.
- **Fixed, League:** the page had no heading for screen readers.

## 0.61.4 (2026-10-10)

Headlines: DeepClean 1, first pass (B-17): signed-out pages and the code

No database change. If anything goes wrong, `v0.61.3` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, guest dashboard on phones:** the match list cut long names off ("Cranbourne U…", "Donald Trump …") and lined home names up unevenly. Phones now show each club's short name (Cranbourne, DT FC, Rangers…). The "v" between the teams sits level with the names (it sat low).
- **Fixed, guest dashboard on phones:** the big next-match card split a club's name mid-word ("CRANBOURN / E UNITED FC"). Names now wrap between words.
- **Fixed, Game centre:** the page had no heading for screen readers; it now has one ("FC Turtle v SKS FC").
- **Removed:** code left over from removed features: an unused name re-roll function and nine unused style rules (old draft columns and mode picker, a recent-picks fold, an editor deadline row, a line-up events row, two setup bits and a login hint).

## 0.61.3 (2026-10-10)

Headlines: last check that the old s3 site is retired (S-02)

No database change. If anything goes wrong, `v0.61.2` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, Highlights:** the closing card showed the old site's address (ldg224.github.io/s3). It now shows ldg224.github.io/vLeague.
- **Checked (S-02):** nothing on the live site reads the old s3 site any more. League data, match files, crests and news all come from Supabase; the only use left is the `?src=` test copy, which works on localhost only. No links to the old site in pages, functions, emails or news.

## 0.61.2 (2026-10-10)

Headlines: highlights show every goal, red card and penalty (B-14)

No database change. If anything goes wrong, `v0.61.1` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, Highlights (B-14):** the video was held to about three minutes, so a busy match lost goals, red cards and penalties. Every goal, red card and penalty is now always in, however long that makes it (a 10-goal, 16-red test match runs about six minutes). Saves, chances, the woodwork and yellows still fill out a normal match to about three minutes.

## 0.61.1 (2026-10-10)

Headlines: two line-up fixes (B-15, B-16)

No database change. If anything goes wrong, `v0.61.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, Game centre line-ups (B-16):** a player sent off for a second yellow showed a yellow card and the yellow-and-red together. He now shows just the yellow-and-red. The timeline still lists both cards at their minutes.
- **Fixed, Game centre line-ups (B-15):** the little count on the goals and assists badges (for two or more) was dark navy and got lost on phones against dark kits and the pitch. It's now dark on a bright gold disc with a white ring, a little bigger.

## 0.61.0 (2026-10-10)

Headlines: the office can pick for a club by a rule; the scoreboard shows the kit's colour

Database change: migration `0047_draft_office_pick_how.sql` (applied). If anything goes wrong, `v0.60.3` is the version to go back to (`docs/RELEASING.md`).

- **Added, Editor → Draft → More actions:** "Random pick for them" is now **Pick for them**, with a choice: the highest-rated player who fits (OVR, as on the Draft page), the best-value player who fits, the next in their queue, or a random player who fits. Every choice keeps to the roster rules and falls back to a random player who fits.
- **Changed, Game centre scoreboard:** it now clearly shows the colour of the kit each team wears, the same colour as the stats: stronger team halves on the Derby look, and the team underlines in the kit colour on every look (with a thin outline so dark kits still show).
- **Changed, My club → Kits:** an uploaded design's colour is now its commonest colour, not the average (the average of stripes or a texture was a muddy colour that isn't on the shirt). Designs uploaded before this keep their old colour until they're uploaded again.

## 0.60.3 (2026-10-10)

Headlines: match views back to plain numbers (they were lagging)

No database change. If anything goes wrong, `v0.60.2` is the version to go back to (`docs/RELEASING.md`).

- **Removed, match views:** names on the back of shirts (0.60.1, 0.60.2) made matches lag badly. The match views are back to how they were in 0.60.0: each club's kit, including uploaded designs, with the player's number on top. Uploads still go live at once (0.60.1).

## 0.60.2 (2026-10-10)

Headlines: sharp names and numbers on shirts

No database change. If anything goes wrong, `v0.60.1` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, match views:** names on the back of shirts were blurry and blocky up close (they were baked into a small picture and stretched). Names and numbers are now drawn as sharp text at full size, and long names shrink to fit.
- **Fixed:** the number on the front, and on teams without a kit, sometimes came out in black instead of the kit's print colour. Front and back now use the same print colour.

## 0.60.1 (2026-10-10)

Headlines: names on the back of the shirt, and kit uploads go live at once (S-23)

Database change: migration `0046_kit_auto_approve.sql` (applied). If anything goes wrong, `v0.60.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, match views:** a player running away from the camera shows the back of his shirt with his own surname and number, like a TV broadcast; running towards it or across, the front. Players standing still keep the side last shown, so shirts don't flicker. Works on every kit, including uploaded designs and teams with no kit yet. Long names shrink to fit the back.
- **Changed, My club → Kits:** uploaded logos and whole-kit designs no longer wait for the office. They go live as soon as the club saves. The office's list at the bottom of the Kits page now shows recent uploads with a **Take down** button (and **Put back**).

## 0.60.0 (2026-10-10)

Headlines: design a kit in Photoshop (S-23)

Database change: migration `0045_kit_art.sql` (applied). If anything goes wrong, `v0.59.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, My club → Kits → Style → Design it yourself:** download the kit template (2048 × 1388, the whole shirt laid flat with the front, back, sides, seam, shoulders and the crest, number and back-print spots marked), paint over it in Photoshop or any drawing app, and upload it. It becomes a new "Your own design" style, wrapped round the 3D player and worn in every match view. The crest, logo and print still go on top. "Download this kit as a start" gives your current kit at the same size to edit.
- **Added:** uploaded designs are checked by the office like logos (the approval list now shows them, full size on a tap). Until then other clubs see a plain shirt in the design's main colour, picked from the chest automatically, so the away-kit clash check still works.
- **Changed:** the kits upload limit is 1.5 MB (was 250 KB) and takes JPG as well as PNG and WebP.

## 0.59.0 (2026-10-10)

Headlines: the kit editor, rebuilt (S-23)

No database change. If anything goes wrong, `v0.58.0` is the version to go back to (`docs/RELEASING.md`).

- **Changed, My club → Kits:** a new design, built for phones first. The player stands on a spotlit stage in your club colour with the kit's name huge behind it, like a kit launch. On a phone the player and the four tabs (Style, Colours, Text, Logo) stay pinned at the top while you scroll, so you never lose sight of the shirt or have to scroll back up to switch. On a computer they sit side by side.
- **Fixed, logos looked squashed:** the shirt drawing now has the same detail across and down, so a round logo is round on the player, in the kit pictures and in matches. Uploaded logos are fitted into a square, never stretched.
- **Added, drag the logo on the shirt** to place it, plus a size slider and quick places (left chest, centre, right chest, belly). The crest can go left, centre or right.
- **Added:** pattern tiles drawn in your own colours; 13 patterns (new: diagonals, fade, centre bar; halves now split down the middle); a colour palette with your club colours first, any colour or a hex code, and ready-made colour schemes; Swap Main and Second; Surprise me; Copy my Home kit (or with the colours swapped) for a new kit; Start over; Undo and Redo (also Ctrl+Z); unsaved-changes warnings; and the player turns once all the way round when you save.
- **Added, a first-time tour** (like the Draft's) that shows every part of the page; "How it works" runs it again.
- **Added, the office banner:** the league office can design any club's kits and approve logos, and the page now says so. Managers can only change their own club's kits (the database refuses anything else).
- **Fixed:** the office's Approve button switched kits instead of approving; the editor now works without 3D (an older phone shows the front and back side by side); the save bar no longer covers the menu on phones.
- **Changed, matches:** kits in the match views are drawn from the same front view as the editor, so patterns and logos look the same everywhere.

## 0.58.0 (2026-10-10)

Headlines: kits. Design a club's shirts on a 3D player (S-23), and they show in the matches (S-20)

Database change: migrations `0043_club_kits.sql` (the `club_kits` table and the `kits` logo bucket) and `0044_sheet_kit.sql` (the kit a team sheet picks). Apply both before releasing, or the Kits page and the kit picker can't save. If anything goes wrong, `v0.57.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, My club → Kits (S-23):** a kit editor. Four kits per club (home, away, goalkeeper, special): ten patterns (plain, hoops, stripes, pinstripes, halves, quarters, sash, chevron, checks, chest band), three colours, a name and number, the club crest on the chest, and an uploaded logo you can size and move. A 3D player shows the shirt live; drag to turn it, scroll or pinch to zoom, Front and Back buttons.
- **Added, logos need the office's approval:** a new logo is seen only by its club and the office until the office approves it (a list at the bottom of the Kits page, which the office reaches by picking any club). Changing the logo sends it back for approval.
- **Added, kit names:** every kit can be given a name ("Classic reds", "Third strip"). It shows on the Kits tabs and in the picker below.
- **Added, My club → team sheet → Kit:** choose which kit the team wears: Automatic, or any of the club's home, away or special kits by name, with a small picture of each. The pick is saved with the line-up and locks with it at the deadline, so everyone sees it with the revealed line-ups.
- **Added, kits in matches (S-20):** the Full match, Highlights and Tactical views and the line-up pitch use each side's kit. A team that picked a kit wears it. Otherwise the home side wears its home kit, and the away side its away kit when it has one and the colours clash with the home side (else its home kit). Goalkeepers wear the club's goalkeeper kit if there is one. A club with no kits looks exactly as before. Nothing is made up for a club that hasn't designed an away kit.

## 0.57.0 (2026-10-10)

Headlines: a "Live now" filter on Matches (S-19) and live reactions on the Game centre (S-20A)

No database change. If anything goes wrong, `v0.56.2` is the version to go back to (`docs/RELEASING.md`).

- **Added, Matches (S-19):** a "Live now" button beside "My club only". It only appears while a game is live, and shows every live game across all rounds. It switches itself off when nothing is live.
- **Added, Game centre (S-20A):** while a match is live, a small bar (heart, fire, clap, goal, wow) sits bottom right. Tapping one floats it up the screen for everyone watching that match, guests included. Nothing is stored and there is no chat. Each person is limited to about four taps a second, and the reactions are hidden for anyone with reduced motion on.

## 0.56.2 (2026-10-10)

Headlines: predicted money works the way you described (S-10)

No database change. If anything goes wrong, `v0.56.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Draft → My queue (S-10):** the running total under every queued player is gone. The queue now shows one line with your full club value: players already picked plus players in the queue, against the weekly cap, with the cap left (or over by). For example "Club value with your queue: $98,500 of $125,000 ($61,000 picked + $37,500 queued). $26,500 left."
- **Added, Draft → player card (S-10):** tapping a player who is still available now shows what your squad would be worth if you added them, and the cap left, in the card.

## 0.56.1 (2026-10-10)

Headlines: the Draft page no longer shows code in its status bar (B-12)

No database change. If anything goes wrong, `v0.56.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, Draft (B-12):** in the small print of the status bar, the timer note showed the pause icon's code (`<svg class="ic" ...>`) in front of "the timer is paused until...". It shows the icon now. The cause was the whole line being escaped, icon included.

## 0.56.0 (2026-10-10)

Headlines: a complete examination of the draft: four database fixes, three page fixes, clearer emails, and a test suite

Database change: run `supabase/migrations/0041_draft_hardening.sql` and `0042_draft_email_fallback_data.sql` (both already applied to the live database; safe to re-run). The `send-reminders` function was redeployed. If anything goes wrong, `v0.55.0` is the version to go back to (`docs/RELEASING.md`).

What was examined: every draft function and permission in the live database, the clock in every auto-pick mode, taking picks back, queues, active times (including the daylight-saving changeovers), the emails, the pages, and the stored data. 215 checks, run inside a transaction that is rolled back. See `docs/DRAFT.md` ("Safety and testing") and `supabase/tests/draft/`.

- **Fixed, Draft clock (0041):** it now takes the same lock as a manager's pick and the office tools before it decides anything. Before, a manager picking in the same few milliseconds as the clock (or two clock runs overlapping) could leave the clock acting on stale information and give the next club a player chosen from the previous club's queue.
- **Fixed, Draft (0041):** a pick made by the office while the draft is paused no longer starts a pick clock; the draft stays paused with no deadline.
- **Fixed, Draft (0041):** starting a draft goes to the first pick in its order, whatever its number.
- **Fixed, emails (0041):** a "you're on the clock" email is sent again when a pick is taken back and re-picked, or its clock is restarted by Resume. Before, it was keyed by the pick number alone, so nothing was sent.
- **Changed, emails (0042):** the email now says what will really happen if the manager isn't around: "your queue picks for you 25 minutes into your turn" under the league-wide rule, their own auto-pick setting, or what happens when time runs out. Before it always said "when your timer runs out".
- **Fixed, Draft page:** a search or filter you had typed stopped the page from showing new picks and your turn. It no longer does.
- **Fixed, Draft page:** if a pick was taken back and made again, the board could keep showing the old player until something else changed. It now notices.
- **Fixed, Draft page:** the messages "It isn't your turn" and "That player has just been taken" never appeared (the database words differ); they do now. The paused-until time uses Melbourne time.
- **Fixed, Editor → Draft:** Duplicate dropped the league-wide auto-pick rule ("queue picks for everyone after N minutes"). It is copied now.
- **Added, tests:** `python supabase/tests/draft/run.py` re-runs all the checks against the live database safely, any time.

## 0.55.0 (2026-10-10)

Headlines: the draft queue shows predicted money (S-10)

No database change. If anything goes wrong, `v0.54.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, Draft → My queue (S-10):** under each queued player you now see what your squad would be worth, and how much of the weekly cap would be left, if your queue is picked in order up to that player. A line at the top of the queue gives the total for the whole queue. It turns red when a player would take you over the cap. It's a guide only, like the budget bar: other clubs take players, and the cap never blocks a pick.

## 0.54.0 (2026-10-10)

Headlines: the draft's times are now active times

Database change: run `supabase/migrations/0040_draft_times_are_active.sql` **once** (already applied to the live database). It changes what the saved times mean for every draft. If anything goes wrong, `v0.53.1` is the version to go back to (`docs/RELEASING.md`), and the migration's one function can be put back from `0039`'s predecessor, `0029`.

- **Changed, Draft:** the times the office saves under Editor → Draft → Active times are now when the pick timer **runs**. At any other time the timer is **paused**. With no times set, it runs all the time, as before. Before, the same list meant the opposite (quiet times when the timer paused), even though the panel was already called "Active times". The times already saved were kept as they are; they simply mean the other thing now.
- **Changed, wording:** the Editor panel, the managers' Draft page ("The pick timer runs …, and is paused at other times"), the page tour and the buttons now all talk about active times. The "Every night, 10 pm to 7 am" shortcut is now "Every day, 7 am to 10 pm".
- Nothing else changes: managers and the office can still pick at any time, and a pick that starts while paused gets its full time from when the next active time begins.

## 0.53.1 (2026-10-10)

Headlines: a full sweep of every page for things that wipe your work

No database change. If anything goes wrong, `v0.53.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, Editor (every tab):** saving, deleting or any other action redraws the tab so it shows the new data, and that cleared anything you had typed in other fields on the same tab. What you typed elsewhere is now kept; the form or row you just used is cleared as normal.
- **Fixed, Inbox:** pressing a reaction, deleting a post or a late load redrew the whole list and wiped a press answer you were typing. It's kept now.
- **Fixed, Draft (managers and Editor):** a pick by someone else redrew the page and cleared a filter or search you had typed. It's kept now.
- **Fixed, Game centre:** while a match was live the header and the stats under the viewer were swapped out every 5 seconds even when nothing had changed, which reset a text selection or your place. They're swapped only when they change, and not while you have text selected. Before kick-off, the preview redraws only when it changed.
- Checked and left alone (nothing on a timer rebuilds them): My club (team sheet), Settings, Sign in, Set password, club set-up, and the footer suggestion form.

## 0.53.0 (2026-10-10)

Headlines: pages no longer refresh themselves or wipe what you're working on

No database change. If anything goes wrong, `v0.52.0` is the version to go back to (`docs/RELEASING.md`).

Why it happened: several pages check for live changes on a timer (new picks, scores, countdowns) and did it by rebuilding their whole contents each time, whether or not anything had changed, and one page reloaded itself when a check failed. That threw away anything you were in the middle of.

- **Changed, every page that updates itself:** a timed update now never redraws a part of the page you are using: focus in a field, something typed and not saved, or text selected. It tries again on the next tick, so the page catches up as soon as you let go. (`js/paint.js`.)
- **Fixed, Draft:** the page reloaded itself whenever its background check couldn't reach the database for a moment (a weak connection, or the sign-in being renewed), because it mistook that for the draft being hidden. A queue being edited was lost. It now reloads only when the draft has truly been hidden, and never while a queue is saving. It also holds off redrawing while you have something typed or selected.
- **Fixed, Editor → Draft:** the page rebuilt itself every 15 seconds, even when nothing had changed, which cleared fields you had typed into but not saved and moved your place on the page. It now looks for changes quietly and only redraws when something really changed, and it leaves the page alone while anything is half-typed, a pick is selected for a swap, a preview is open or you're in a field. The countdown keeps ticking either way.
- **Fixed, Home, Matches, League and the public dashboard:** they redrew every 15 to 60 seconds whether or not anything changed. They now redraw only when what they show has changed, and never under your hands.

## 0.52.0 (2026-10-10)

Headlines: a club's draft queue can no longer be lost (B-13), and the Editor can take a pick back so that club picks again

Database change: run `supabase/migrations/0039_draft_repick_and_queue_save.sql` in the Supabase SQL editor **before** using this version (the draft page needs it to save a queue). It is safe to re-run. If anything goes wrong, `v0.51.2` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, Draft (B-13):** a club's queue is now saved in one step. Before, saving deleted the queue and then added it back as two steps, and a page refresh (which happens whenever anyone picks) landing between them left the queue empty on the server. The clock then had nothing to pick from, so a missed turn became a random player even with "From my queue: if I miss my turn" set. The page also saves one change at a time, in order, and a refresh no longer replaces a queue that is mid-save. If a save fails you now see the error and the queue the server really has.
- **Added, Editor → Draft order:** a small red × on every made pick. It puts the player back to free agents and gives that club the pick again with a fresh timer. Take back several and the clock goes to the lowest unmade pick, then the next, then carries on where the draft had reached (for example pick 5, then pick 23, then pick 31). A finished draft is paused when you take a pick back; press Resume.
- **Changed, Draft:** the pick on the clock is now always the lowest pick that hasn't been made, not "the next number". "Undo last pick" takes back the highest pick made, and "Undo auto-assign" takes back just the picks that auto-assign filled. Roster minimums count a club's unmade picks wherever they are in the order.

## 0.51.2 (2026-10-09)

Headlines: a "Skip to highlights" option on the Test page (S-21)

No database change. If anything goes wrong, `v0.51.1` is the version to go back to (`docs/RELEASING.md`).

- **Added, Editor → Test:** tick "Skip to highlights" and the test match is made already finished (it kicked off a few hours ago), so you can open the Game centre and watch the highlights straight away, with no live broadcast to wait for.

## 0.51.1 (2026-10-09)

Headlines: no limits on the number of goals or events on the Test page (S-21)

No database change. If anything goes wrong, `v0.51.0` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Editor → Test:** the limits are gone: any final score (it was 0 to 9 each), any number of events (it was 20 rows and 30 in all). A minute is still 1 to 90.

## 0.51.0 (2026-10-09)

Headlines: the Test page can script goals from open play, so a scoreline looks like a real match (S-21)

No database change. If anything goes wrong, `v0.50.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, Editor → Test:** a "Goal, from open play" event. Around that minute the team takes a shot as soon as one is on (from a little further out than usual), and it goes in: it is aimed in the corner away from the keeper, the keeper dives the other way and nobody can touch it. It comes with the usual assist and replays. If the team can't get a shot away within about six minutes they get a scored penalty instead, so the goal always happens.
- **Changed, Editor → Test:** setting a final score now adds open-play goals (it used to add scored penalties) and counts only the scripted goals. Several goals close together for one team are queued, none is lost.
- Checked on six simulated matches with five scripted goals each: every one ended exactly as scripted.

## 0.50.0 (2026-10-09)

Headlines: a new Test page in the Editor, with controls for the clubs, the final score and events at set minutes (S-21)

No database change. If anything goes wrong, `v0.49.3` is the version to go back to (`docs/RELEASING.md`).

- **Added, Editor → Test:** make a made-up test match with controls. Pick the home and away club (or leave either random), set the final score, and add events at set minutes: a penalty that is scored, saved or missed, a yellow card, a red card or a second yellow. It is played by the engine, goes live at once for anyone watching, and "Remove test matches" takes it away. No real player, club or table changes.
- **Final score:** setting it creates that many scored penalties at spread-out minutes and turns on "only the scripted penalties score", so the score is exactly what was asked. Anything else that would have gone in (a rebound, a deflection, an own goal) is claimed by the keeper on the line. Without a final score, matches play as before, plus the scripted events.
- **Added, match engine:** scripted events (`info.script`, `info.only_script_goals`). A penalty is awarded once the team has the ball near the box around that minute, after a foul by the nearest defender, and the scripted outcome is forced. A card goes to the player nearest the ball.
- The "Play a test match now" button on the Fixtures page is still there for a quick random match.

## 0.49.3 (2026-10-09)

Headlines: the referee gives a second yellow in two steps, yellow then red, and the two cards look the same everywhere (B-02)

No database change. If anything goes wrong, `v0.49.2` is the version to go back to (`docs/RELEASING.md`).

- **Changed, match footage:** for a second yellow the referee raises the yellow, lowers his hand, reaches into his pocket and raises the red, with the camera staying on him (the shot is about 2.6 seconds longer). The "second yellow" caption appears when the red goes up. A first yellow or a straight red is unchanged.
- **Changed, everywhere a second yellow is shown together:** the red card is in front at the upper left and the yellow behind it at the lower right, on the timeline, the line-up markers and the caption banner.

## 0.49.2 (2026-10-09)

Headlines: a second yellow shows the yellow and the red card together everywhere (B-02)

No database change. If anything goes wrong, `v0.49.1` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, timeline:** the two cards were being stacked in a narrow column on the match page's timeline, so you couldn't see both. They now sit together as one icon, the yellow with the red in front, on the timeline and on the line-up markers.
- **Changed, match footage:** the referee's raised card and the card icon over his head show a yellow and a red together for a second yellow, and so does the caption that appears after it. The scrub bar already did this.
- Card counts in the stats table are unchanged (a second yellow still counts as the red; the first yellow was already counted when it was shown).

## 0.49.1 (2026-10-09)

Headlines: the timeline names who hit the bar, and second yellows show a yellow and a red card (B-11, B-02)

No database change. If anything goes wrong, `v0.49.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, timeline (B-11):** when a player hit the post or the bar the timeline said "hits the bar" with no name and "To be decided" for the team, because the match engine saved the event with no player or team. It now saves the shooter, and matches already played are read the same way (the shot just before). It now reads, for example, "Smith hits the bar, Turtle".
- **Changed, timeline and line-ups (B-02):** a second yellow shows a yellow and a red card together, and reads "Second yellow, sent off". I checked everywhere cards are shown: the timeline, scrub bar, highlights, red-card counts and suspensions already treated a second yellow as a red.

## 0.49.0 (2026-10-09)

Headlines: the office can lock one auto-pick rule for the whole draft, which managers can't change

Database change: apply `supabase/migrations/0038_draft_auto_for_all.sql` in the Supabase SQL editor (it adds a column and replaces the draft clock; safe to re-run). Until it is applied, the new setting does nothing. If anything goes wrong, `v0.48.2` is the version to go back to (`docs/RELEASING.md`).

- **Added, Editor → Draft → Draft settings:** "Queue picks for everyone after (minutes)". Set it (for example 15) and every club's queue picks for them that many active minutes into their turn. Blank means managers choose for themselves, as before. Anyone with no queue still has the full pick time and then gets a player picked for them as before. A manager who chose an instant pick keeps it. Quiet times still pause the count.
- **Changed, managers' Auto-pick panel:** while the office has set a rule it shows a locked note instead of the settings. The rule is applied by the draft clock on the server, so a manager can't get round it by changing their own setting.

## 0.48.2 (2026-10-09)

Headlines: line-up markers restyled to match the reference (S-21)

No database change. If anything goes wrong, `v0.48.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, match line-ups:** assists and goals are each a plain white circle with a dark icon (boot at the bottom left, ball at the bottom right, with a small count if more than one). A card sits in its own white pill on the left, above the boot. The rating is a bold pill at the top right, green, amber or red with dark text (blue with a star for the man of the match). The shirt number before the name is grey, and the surname is white. The marker circle is a little larger.

## 0.48.1 (2026-10-09)

Headlines: shirt numbers show on every line-up marker, and only the man of the match gets the star (S-21)

No database change. If anything goes wrong, `v0.48.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, match line-ups:** test matches (made-up players) showed no shirt number next to the name; they now show theirs (1 to 16). On the player circles in the broadcast and highlights, real matches now show each player's real shirt number instead of the last two digits of their id.
- **Changed, match line-ups:** the star on the rating pill, and the blue, are for the man of the match only. Everyone else just has their rating number, in the usual green, amber or red.

## 0.48.0 (2026-10-09)

Headlines: new player markers on the match line-up pitch: position in the club colour, rating, goals and assists in set places (S-21)

No database change. If anything goes wrong, `v0.47.8` is the version to go back to (`docs/RELEASING.md`).

- **Changed, match line-ups:** every player marker is laid out the same way. The circle is the club's primary colour with the player's position in it. The shirt number and surname sit underneath ("10 Messi"). The match rating is a pill with a star at the top right (for example 9.3 ★), moved up from under the name. Assists are a white capsule with the boot at the bottom left, and goals are a dark circle with the ball at the bottom right, with a small count when a player has more than one. Cards sit on the left side of the circle, and the captain's C stays at the top left. Before kick-off the pill shows the player's season average, or N/A if they haven't played.

## 0.47.8 (2026-10-09)

Headlines: the shirt number goes before the surname on the match line-up pitch, like "10 Messi" (S-21)

No database change. If anything goes wrong, `v0.47.7` is the version to go back to (`docs/RELEASING.md`).

- **Changed, match line-ups:** under each player on the line-up pitch the name now reads "10 Messi" (number first, in blue). The circle shows the position (such as LW or ST) instead of repeating the number. Players with no number show just their surname.

## 0.47.7 (2026-10-09)

Headlines: each player's shirt number now shows next to their name on the line-up pitch (S-21)

No database change. If anything goes wrong, `v0.47.6` is the version to go back to (`docs/RELEASING.md`).

- **Added, line-ups:** on the pitch where a manager sets the line-up (My club, the locked line-up and the Home page), the shirt number now sits beside each player's surname, in the club colour. Players without a number show just the name. The match page's line-up pitch already showed numbers on the player circles.

## 0.47.6 (2026-10-09)

Headlines: nobody runs into the box before a penalty is taken (B-07)

No database change. If anything goes wrong, `v0.47.5` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, match engine:** at a penalty, play went live as soon as the taker reached the spot, and for the second or so of the run-up the other players charged into the box before the ball was kicked. Everyone now holds their place until the kick. They also wait further back, outside both the box and the arc round the penalty spot (they used to line up inside the arc). Checked on simulated penalties: 5 to 6 players were in the box before the kick, and now none are in the box or the arc. This applies to matches played from now on; matches already played keep their old footage.

## 0.47.5 (2026-10-09)

Headlines: the draft auto-pick no longer waits up to a minute after a timer runs out (B-09)

Database change: apply `supabase/migrations/0037_draft_tick_seconds.sql` in the Supabase SQL editor. If anything goes wrong, `v0.47.4` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, draft:** the draft clock only ran once a minute, so when a team's timer hit zero its auto-pick (or the timed-out pick) could wait up to 60 seconds. It now runs every 5 seconds. Nothing changes in the app itself; only the schedule in the database.

## 0.47.4 (2026-10-09)

Headlines: highlights glide smoothly when the camera zooms in on a player (B-05)

No database change. If anything goes wrong, `v0.47.3` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, highlights:** the camera followed its path in 30-a-second steps and jumped to the nearest step instead of blending between two, so on close-up shots (the low touchline camera, goal celebrations) the picture visibly stepped while the players moved smoothly. The camera and the referee now blend between steps, so motion is smooth at any screen speed. The full-match view already did this.

## 0.47.3 (2026-10-09)

Headlines: players no longer look tiny in the wide camera angles (B-06)

No database change. If anything goes wrong, `v0.47.2` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, match viewer:** the wide highlights camera sat 74 m from the action, so players were only about 70 pixels tall. It is now 54 m away (about 95 pixels). The full-match broadcast camera also stays closer: 40 to 50 m instead of 44 to 60 m, so players keep a steadier size. The ball is still always kept in shot.

## 0.47.2 (2026-10-09)

Headlines: the Win chance on the match page is just the bar and the percentages

No database change. If anything goes wrong, `v0.47.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, match page:** removed the explanatory paragraph under the Win chance (expected goals, games played, form, home advantage). Only the bar and the three percentages remain, before and during the match.

## 0.47.1 (2026-10-09)

Headlines: the live win chance now shows on the match page while a match is being played

No database change. If anything goes wrong, `v0.47.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, match page:** the win chance used to appear only before kick-off, so the live numbers from 0.47.0 only showed on the Matches cards. The Game centre now shows a Win chance section under the viewer while the match is live (with a jump link), refreshed every few seconds as goals and cards happen. It goes away at full time.

## 0.47.0 (2026-10-09)

Headlines: the win chance now updates during a live match (S-08)

No database change. If anything goes wrong, `v0.46.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, win chance:** while a match is live, the chance is worked out from the score shown, the time left and any red cards or second yellows, instead of staying at the pre-match numbers. A 1-0 lead at 80 minutes is now a clear favourite, a goal late on swings it, and it settles near certainty by full time. It follows the live broadcast clock, so it never gives away a goal ahead of the picture, and stays at the pre-match numbers when a match's score is hidden by spoiler-free results. Shown on the Matches cards (which say "updating live") and the Game centre.

## 0.46.1 (2026-10-09)

Headlines: Suggest changes numbers each submission (B-nn, S-nn) and lands it in the board's INBOX

Database change: apply `supabase/migrations/0036_suggestion_codes.sql` and redeploy the `suggest` function (`docs/BACKEND.md`). If anything goes wrong, `v0.46.0` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Suggest changes:** each submission gets a reference, B-nn for an issue and S-nn for a suggestion, counting on from the cards already on the board. The card is titled with it (for example "B-06: Highlights freeze") and lands in the board's INBOX list with the Bug or Suggestion label plus Form Response. The thank-you message shows the reference.

## 0.46.0 (2026-10-09)

Headlines: "Suggest changes" in the footer sends issues and suggestions to the league's Trello board

Database change and a new Edge Function: apply `supabase/migrations/0035_suggestions.sql`, set the `TRELLO_KEY` and `TRELLO_TOKEN` function secrets, and deploy `suggest` (`docs/BACKEND.md`). If anything goes wrong, `v0.45.1` is the version to go back to (`docs/RELEASING.md`).

- **Added, managers:** a SUGGEST CHANGES link in the footer of every signed-in page. It opens a small form: Issue or Suggestion, a title and optional details. It makes a card on the league's Trello board (an issue lands in Reported Issues with Bug and Player Reported; a suggestion in Suggestions with Feature and Player Reported). Managers and the office only; guests don't see it and the server refuses them. Up to 5 a hour each. Every submission is also kept in the new `suggestions` table.

## 0.45.1 (2026-10-09)

Headlines: Re-registering a club no longer says it "joined" again

Database change: apply `supabase/migrations/0034_setup_news_once.sql` in the Supabase SQL editor. If anything goes wrong, `v0.45.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, news (EU-02):** the "[club] join vLeague" news is posted only the first time the office approves a club's setup. After "Set up again", an approval with a new crest posts "reveal a new crest", and anything else posts nothing.

## 0.45.0 (2026-10-09)

Headlines: More replays: penalties, saves and fouls | Live matches no longer slow before a goal

Replays and live pace. No database change. If anything goes wrong, `v0.44.1` is the version to go back to (`docs/RELEASING.md`).

- **Added, match viewer:** more replays in the broadcast view, all played in stoppages. Every penalty that is not scored is replayed (the run-up and the kick). Every save is replayed. Fouls that lead to a card, a penalty or a free kick within 30 m of goal are replayed once the referee has finished with the card. When several replays want the same stoppage, the lower-priority one now moves to just after the first instead of being dropped.
- **Changed, match viewer:** replays now play at real time (1 second of replay = 1 second of play), not 0.7x slow motion.
- **Changed, live matches:** a live match now plays at one steady speed. Before, the quiet stretches were wound through quickly and play dropped to normal speed shortly before each goal or card, which gave away that something was coming.

## 0.44.1 (2026-10-09)

Headlines: Rewind a live match, then jump back to live | Fairer, steadier player ratings

A shorter "What's new" note on Home. No database change. If anything goes wrong, `v0.44.0` is the version to go back to (`docs/RELEASING.md`).

- **Changed, managers:** the Home "What's new" note now shows just the version, its date and two short headlines (from a new `Headlines:` line in each changelog entry), instead of a summary and three long bullets. The full list stays in the changelog. The headlines repeat the 0.44.0 ones, since that is what is new for managers.

## 0.44.0 (2026-10-09)

Headlines: Rewind a live match, then jump back to live | Fairer, steadier player ratings

Rewind a live match. No database change. If anything goes wrong, `v0.43.1` is the version to go back to (`docs/RELEASING.md`).

- **Added, live matches (EU-06):** the match viewer's seek bar, Pause / Play and timeline rows now work during a live match, so a manager can go back and watch a goal or a card again. You can only go back to what has already happened, never ahead of the live moment, and the dots on the bar show only events that have happened. There is still no speed control: the picture always runs at the live pace. When you are more than 5 seconds behind, the "● Live" button turns red and reads "Jump to live"; pressing it, or letting the picture catch up, locks back on to live. Works in the broadcast and tactical views.

## 0.43.1 (2026-10-09)

Headlines: Red cards show red on the highlights bar

Card colours in the match viewer. No database change. If anything goes wrong, `v0.43.0` is the version to go back to (`docs/RELEASING.md`).

- **Fixed, highlights (EU-03):** on the highlights scrub bar every card was a yellow marker; red cards are now red, and a second yellow shows red with the yellow behind it (as on the broadcast and tactical views). The lower caption for a second yellow says "SECOND YELLOW", and a player booked twice now gets the right caption timing on the second card. The card list in the tactical view says "Second yellow" instead of "Red card".

## 0.43.0 (2026-10-08)

Live match ratings on the line-up pitch. No database change. If anything goes wrong, `v0.42.2` is the version to go back to (`docs/RELEASING.md`).

- **Added, Game centre (FU-05):** while a match is live, every player's rating on the pitch is updated as the match goes, instead of appearing only at full time. Everyone starts on 6.6 at kick-off, and the rating moves with what the player does (goals, assists, key passes, shots on target, passes, tackles, interceptions, clearances, blocks, take-ons, saves, and cards, fouls, misplaced passes, own goals and goals conceded on the other side). A win or a loss at that moment moves it by 0.2. It uses the engine's own rating formula on the events so far, so at full time it gives exactly the same ratings as the match file (checked against 132 players across six simulated matches), and a live match never shows anything that hasn't happened on the broadcast yet. The man of the match is still picked at full time.
- **Changed, player ratings (T-05):** the rating formula was recalibrated, so ratings of new matches differ from older ones (stored ratings are not changed). Passing, tackling and similar volume now counts against what a typical player in that position does by that point of the match, so ratings no longer creep upward as the match goes and defenders are no longer rated below midfielders and forwards for the same game. The top end is tighter: the best player of a match is typically 8.3 to 8.8 rather than almost 9. On simulated matches the average is about 6.7 (was 6.9).
## 0.42.2 (2026-10-08)

Better football and boot icons, a tidier player badge on the line-up pitch, averages and captains before kick-off, and the line-ups shown as the pitch alone. No database change. If anything goes wrong, `v0.42.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, goal and assist icons:** the goal icon is now a proper football and the assist icon a football boot (Material Design Icons), in place of the hand-drawn ball and blue boot. They show in the line-up lists, the timeline and, drawn on the video, beside the scorers at half-time and full-time.
- **Changed, line-up pitch badges:** the captain's gold C is at the top left of the name circle; cards are at the top right and goals and assists at the bottom right.
- **Changed, Game centre line-ups:** the text lists under the pitch are gone; the pitch is the line-up. (Hover or long-press a player for their full name. Before a club's line-up is locked, the plain list still shows what is known.)
- **Added, Game centre before kick-off:** each player in the locked line-ups shows their average match rating this season (the games they have played, not counting this one), or N/A if they haven't played yet, both on the pitch and in the list. The captain the club chose is marked with the gold C on the pitch and (c) in the list. Results hidden by spoiler-free settings are left out of the averages.
## 0.42.1 (2026-10-08)

Emoji and symbol characters are replaced by drawn icons. No database change. If anything goes wrong, `v0.42.0` is the version to go back to (`docs/RELEASING.md`).

Emoji and symbols such as the thumbs up or the pause sign are drawn by each phone's or computer's own font, so they changed shape from one device to the next. They are now small drawn icons (from the free Lucide and Tabler Icons sets, in `js/icons.js`) that look the same everywhere and take the colour of the text around them.

- **Changed, Inbox reactions:** the five reactions (thumbs up, fire, laughing, cheers, surprised) are icons, with names for screen readers. The database still stores the same five choices, so everyone's earlier reactions are kept. The old clap is now a party popper ("Cheers").
- **Changed, match video:** the big play button, replay, full screen and exit full screen buttons are icons. The ball beside each scorer on the half-time and full-time screens is a drawn football. A card in the tactical view's caption now reads "Yellow card" or "Red card" in words.
- **Changed, Draft and Editor:** the move up, move down, remove, move club left and right and pause signs, and the pencil beside editable details, are icons.
- **Changed, ticks, crosses and warnings:** the tick on Settings and a player already queued, the tick and cross on the club-code check, and the warning on a video error are icons.
- **Changed, Game centre:** the "Back" arrow is an icon.
- **Left as they are:** plain arrows in sentences, the small ▾ ▴ arrows that open a section, the ★ on a named round, and the five reaction characters the database stores.
## 0.42.0 (2026-10-08)

The line-ups are drawn on a pitch, and a fix to the line-up order. No database change. If anything goes wrong, `v0.41.2` is the version to go back to (`docs/RELEASING.md`).

- **Added, Game centre line-ups (FU-08):** both elevens on one pitch, in the style of the old s2 site. The home side is on the left attacking right (on a phone: home at the top, attacking down) and the away side on the right. Each player is a badge in their club's colour with the shirt number (or their position when they have none) and their surname beneath. Each line runs from the player's own left to right. Goals, assists and cards show on the badge, the captain has a gold C, and after full time each player's rating shows under their name with the man of the match ringed in gold. It shows before kick-off too, as soon as both line-ups are locked. The list underneath stays, for the full names and ratings.
- **Fixed, Game centre line-ups (VU-03):** 0.41.2 put some players out of order within a line (for example centre-backs before full-backs, or the holding midfielder first). Each line now reads left to right: a 4-3-3 is GK, LB LCB RCB RB, LCM CDM RCM, LW ST RW.

## 0.41.2 (2026-10-08)

Line-ups, the League's round buttons and the possession panel. No database change. If anything goes wrong, `v0.41.1` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Game centre line-ups (VU-03):** each side's eleven now reads goalkeeper first, then defence, midfield and attack, left to right across the pitch, both before the match (the locked line-up) and after it.
- **Added, Game centre line-ups (VU-04):** the shirt number beside each player's name. A test match's made-up players have no number, so none shows for them.
- **Fixed, League and Matches (EU-01):** the row of round buttons couldn't be moved along with a mouse because its scrollbar is hidden. There are now ‹ › arrows (shown when there are more rounds than fit, and only with a mouse), and the mouse wheel over the row moves it too. Swiping on a phone is unchanged.
- **Changed, broadcast (VU-02):** the possession panel no longer stays on all match. It shows for 24 seconds every 10 minutes of each half, fading in and out, and stays away during replays, in added time (it covered the "+N" board) and after full time.

## 0.41.1 (2026-10-08)

The Game centre uses drawn icons, and the man of the match is clearer. No database change.

- **Changed, Game centre:** the ball, yellow and red cards, assists, shots and woodwork are drawn icons, not emoji, so they look the same on every phone and computer. Assists show a boot icon, in the line-ups and in the timeline.
- **Changed, man of the match:** the highest-rated player of the match (either team) is picked from the match file, and their rating is blue, in the Man of the match box and in the line-ups.

## 0.41.0 (2026-10-08)

Tidies the 0.40.0 clean-up and makes the pages easier to use. No database change.

If anything goes wrong, `v0.40.0` is the version to go back to (`docs/RELEASING.md`).

- **Added, Matches:** a **My club only** switch beside the title (remembered on the device).
- **Added, Game centre:** a Stats, Line-ups and Timeline bar that stays at the top while you scroll.
- **Added, Home:** a **Match preview** button on the next-match card, and each "Coming up" row opens its match.
- **Fixed, test matches:** the yellow TEST MATCH banner above the Game centre's scoreboard is back. The 0.40.0 clean-up had removed its styles, so it showed as loose text.
- **Fixed, League and Matches:** a test match played today no longer makes them open on the test round, and that round no longer lists every other club as on a bye.
- **Fixed, League on a phone:** the kick-off time was cut off ("11:50 a…").
- **Changed, team colours:** in the Game centre and Matches, the win-chance bar, stats bars, timeline and line-up headings use the home and away clubs' own colours (the home side used your club's colour and the away side a fixed blue). The League table shows each club's colour down its left edge.
- **Changed, every page:** one page width, so the title starts in the same place on Home, My club, Inbox, Matches, League, Settings and Draft.
- **Changed, Matches and the scoreboard:** a card no longer repeats the day shown above it, and the kick-off time on the scoreboard is smaller so it clears the "Upcoming" label.
- **Changed, empty pages:** Inbox and Draft say what goes there and give a button on.
- **Changed, Editor:** the club and time pickers in Fixtures and the number boxes in Draft are styled like the other inputs, not the browser's grey boxes.

## 0.40.0 (2026-10-07)

The clean-up. Less on every screen, and nothing new. No database change. If anything goes wrong, `v0.39.2` is the version to go back to (`docs/RELEASING.md`).

- **Changed, Game centre:** one scrolling page, like a match page in a football app. The scoreboard, then the viewer, then Stats, Line-ups and a Timeline of the key moments. The tab row is gone, and so is the "Latest moments" box.
  Before kick-off it shows the win chance, how the two clubs compare, and the line-ups. While a match is live, the scoreboard and everything under the viewer keep up and the viewer is never redrawn. The scoreboard designs and the round name above them stay.
- **Removed, viewer:** the download menu (the MP4 videos and the match file) and the code that made them, the spinning ball, the crowd flashes and the stat panels that dropped from the scoreboard. The possession bar stays.
- **Changed, Editor → Fixtures:** rebuilt around three jobs. **Make a season** (pick the start date, the format and the kick-off pattern and it creates every round); **look after a round** (one row per match: change the teams or the kick-off time
  right there, then Simulate, Postpone or Remove; the round's name, look and line-up lock are under Round settings; move or delete the whole round); and **Add the next round**. The Test match stays. Copying and importing matches as CSV is under More.
  About 70 buttons are gone: undo and redo, selecting and bulk edits, dragging, the week mover, shifting, reversing and renumbering weeks, blank weeks, byes by hand (a club that isn't playing is simply listed as not playing), the Planner's pattern editor,
  the Clubs-by-week and Meetings tables and the separate Checks view (a round now warns on its own when a club plays twice or a match has no time).
- **Fixed:** the dark theme had six colours that were defined in terms of themselves, so they were never set: error and warning messages in the Editor were not red or amber in dark mode, and a few hover and autofill colours were missing. They have real values now.
- **Fixed:** a test match (week 99) counted as the "last week", so "Add the next round" would have failed after one. Test matches are now left out of the season when working out what comes next.
- **Changed, Editor → Clubs, Players and News:** each tab keeps what you actually do and loses what repeated it.
  - **Clubs:** one "Copy phone numbers" (the separate Phones CSV did the same), no Registrations CSV (every registration is still readable per club), and the repeated status rows and hint paragraphs are gone.
  - **Players:** Generate now takes just a number of players (typical quality, mostly Australian names); the Options block, per-row re-roll and leave-out in the preview, the ID column and ID search, and the long hints are gone.
  - **News:** one Pin (the button in the list; a new post is pinned after it is published), and the "Also email managers" checkbox is the only email control (an email that failed is retried by editing the post and ticking it again). The B / I / List / Link toolbar is gone (Markdown still works if typed),
    and "Send me a test email" only shows when editing a saved post.
- **Tidied:** about 60 style rules and some code that nothing used any more. In all, the clean-up removes about 1,150 lines net.

## 0.39.2 (2026-10-07)

Fixes to the broadcast. No database change.

- **Reverted:** the players are the original pill-shaped figures again. The running figures with legs and arms from 0.38.0 are gone (the ball and player smoothing stays).
- **Fixed, the possession panel:** the numbers were white over the club colours, unreadable when a club's colour is light. They now sit on a dark panel with the bar underneath, so they read on any colours.
  The stat panels drop below it.
- **Fixed, the squashed vLeague logo:** 0.38.0 fixed it in the highlights but missed two places in the broadcast (the corner logo and the replay transition). They keep their shape now.
- **Fixed, other readability problems found while checking:** the Derby scoreboard (on the page and in the video) mixed club colours into a board that could turn light under white text, so it is darker now; and a
  look with a light accent colour (yellow, say) now gets dark text on its plate, not white.

## 0.39.1 (2026-10-07)

No database change.

- **Changed:** the weekly budget is now **$125,000** (was $100,000). The Draft page's budget bar, the "of $125,000 used" line, the pick confirmation, the orange and red warnings (at 90% and over the cap) and the Team values
  page all use it. Player prices are unchanged, so every club simply has more room. The cap is a guide the Draft page shows; it doesn't block a pick.

## 0.39.0 (2026-10-07)

A Test match button. No database change.

- **Added, Editor → Fixtures:** **Play a test match now**. It picks two random active clubs, gives each a random made-up squad of 16 (names and ratings generated on the spot, never saved
  as players), plays the match with the engine, and sets it to kick off right now so it runs live for anyone watching. Pick a scoreboard look for it, or leave it on Random. When it is done,
  the Editor shows a link to its Game centre; it is also in Matches. **Remove test matches** takes every test match away (its result, its match file, its fixture and its round).
- **Nothing real changes.** The squads exist only inside the simulation, so no real player or club is touched and there is nothing to put back. A test match lives in week 99, a "Test match" round
  that doesn't count for the table or the top players, never shows on a manager's Home or Inbox (no press conference for it), and has no line-up deadline, so no reminder or lock ever fires for it.
- **A test match says so:** a yellow **TEST MATCH** banner above the Game centre's scoreboard, a TEST MATCH tag on its card in Matches, and a TEST MATCH tag at the top of the broadcast
  and the highlights video.

## 0.38.0 (2026-10-07)

A livelier broadcast. No database change. Applies to the broadcast view and the highlights video, for matches already played as well as new ones.

- **Added, stats panels:** every 8 minutes of match time (from minute 5) a panel drops down out of the scoreboard for 9 seconds and lists both teams side by side with
  animated bars: **Possession & shots** (possession, shots, on target, expected goals), **Passing** (passes, accuracy, corners, offsides), **Duels & discipline** (tackles won,
  interceptions, fouls, cards) and **Goalkeeping & defence** (saves, clearances, blocks, shots faced). Everything is counted up to that moment, so a live match never gives
  anything away, and a panel never opens over a goal banner, a card, a replay, a kick-off tag or the half-time and full-time scorelines. It uses the round's look.
- **Added:** a **possession bar** under the scoreboard that shows each side's share so far.
- **Fixed, the ball teleporting:** when play stopped the ball stayed where it stopped and then jumped to the restart spot (up to 54 m) the moment the restart was taken. Now it waits
  where it stopped, is put back out of sight, and fades in at the spot before the restart. The camera glides there instead of cutting. A throw-in no longer pops the ball up 2 m,
  and a ball in the net settles instead of dropping. Measured over a whole match, the ball's largest visible step is now 37 m/s, a hard shot (before: jumps of 90 m/s and more).
- **Changed, smoother movement:** players and the ball now follow smooth curves between the engine's five frames a second, not straight lines, wherever the movement really is smooth (kicks,
  bounces and deflections still change direction sharply).
- **Added, players run:** legs and arms swing with the player's speed and direction, with a little bounce, so a sprinter pumps and a standing player stands. Before they slid along in one pose.
- **Added:** the ball's panels turn as it travels, and the crowd flashes: now and then, and in a burst after a goal.
- **Fixed, squashed logo:** the vLeague crest (bottom-right corner, title cards, scoreboard) and team crests were stretched into a square. They keep their shape now.

## 0.37.1 (2026-10-07)

No database change.

- **Fixed:** the match picture went blurry after a stutter and stayed blurry. After one slow stretch the viewer dropped its drawing resolution to half or a third and never raised it again. It also rebuilt the whole broadcast (camera and director plans) each time it dropped, which was a stutter of its own. Now:
  - the quality starts at what your screen can actually show (phones no longer start at half size);
  - a single hiccup, a jump along the seek bar, a switch of view or a hidden tab doesn't count;
  - it takes two slow seconds in a row to step down, and three fast seconds to step back up (never above the starting quality);
  - changing quality just resizes the picture, so there is no rebuild and no second stutter.

## 0.37.0 (2026-10-07)

Match engine 0.2.0: less waiting. No database change. Matches simulated from now on use it; matches already played are unchanged.

- **Changed:** restarts take less time. Throw-ins 4 to 9 s (was 8 to 17), goal kicks 8 to 16 (14 to 28), corners 14 to 24 (24 to 40), free kicks 12 to 26
  (18 to 40), offside free kicks 8 to 15 (12 to 24), penalties 30 to 50 (60 to 100), the kick-off after a goal 35 to 55 (50 to 80). The ball is now in play
  about 74% of the time (61% before), so a watched or live match has fewer dull stretches.
- **Fixed:** a player could keep the ball for 15 to 20 seconds, dribbling around instead of passing or shooting. After 2 seconds on the ball, holding or
  dribbling now loses appeal every extra second. Spells of more than 8 seconds fell from about 27 a match to about 2.
- **Fixed:** too many offsides (about 9 a match, mostly the intended receiver of a long or through ball). A passer who sees his receiver is already offside
  now holds the ball and looks again, and players misjudge the line less often. About 5 a match now.
- **Changed:** tackles are attempted a little less often, so the busier match doesn't pile them up.
- Engine tests (16) and the physics checks all pass. Before and after numbers are in `js/sim/docs/CALIBRATION.md`.

## 0.36.0 (2026-10-07)

The real match viewer is in vLeague. No database change, and nothing loads from the s3 site any more.

- **Added, Game centre → Watch:** the broadcast view of the whole match (multi-angle cameras, referee, goal banners, half-time and full-time panels), the
  **Tactical** top-down view, and after full time a **Highlights** video. Each can go full screen. After full time there is also a **Download** menu: the
  highlights as an MP4, the whole match sped up as an MP4, or the raw match file. The code was moved over from the s3 site into `js/viewer/`; crests,
  names and the stadium photo are vLeague's own.
- **Added:** **no video controls while a match is live.** A live match is a broadcast held to the live clock (the quiet stretches wound through, the goals and
  cards at normal speed). Only the Broadcast and Tactical views and full screen are offered. Controls and the seek bar appear at full time.
- **Added:** the in-video **score bug** (broadcast and highlights) is drawn in the round's look: Classic, Finals, Grand Final (gold double frame and glow),
  Christmas (candy-stripe frame) and Derby (split in the two clubs' colours), with the round's own name ("Opening Week") on a plate above it. The highlights
  title card names the round too. Looks added later get an accent-coloured design.
- **Changed:** a live match's clock and score now follow the same live-broadcast timing the picture uses, so the page never shows a goal before the video does.
- **Changed:** a timeline row opens that moment in the viewer (not while live).
- **Removed:** the simpler viewer and highlights list from 0.35, which this replaces.

## 0.35.0 (2026-10-07)

Match viewer, highlights and scoreboard designs. No database change.

- **Added, scoreboards:** the Game centre's scoreboard now has a design for each round look: **Classic** (a stripe of each club's colour), **Finals**
  (gold trim and plate), **Grand Final** (a double gold frame, a trophy plate and a slow shine), **Christmas** (candy-stripe edge, snow and a red
  plate) and **Derby** (the board splits in the two clubs' colours under an orange plate). A look the office adds later gets an accent-coloured design
  automatically. The round's own name ("Opening Week") sits on a plate above the board, with "Round 1" under it and the look's banner (FINALS, DERBY...)
  beside it.
- **Added, Watch:** a much better picture: mown-stripe pitch with markings and nets, kit-coloured players (two near-identical kits are told apart), a pulsing
  ring and a name on whoever has the ball, a ball with a shadow and a trail, a **score bug** in the corner in the round's look, a **goal banner** in the
  scoring club's colour and the look's style, and a **camera** button to follow the ball.
- **Added, Highlights:** a new tab. It finds the goals (with their build-up), penalties, red cards and the best chances, lists them, and **Play highlights**
  runs them as a reel with a title card, a cut between clips and a caption for each, all in the round's look and the clubs' colours. Pick any clip to start
  from it. A live match only shows what has already happened.
- **Fixed:** the Game centre's tabs had no styling.

## 0.34.2 (2026-10-07)

No database change.

- **Added, Draft:** the status bar now says **when the current pick ends** (for example "Wed 7:02 pm"), not counting quiet times, and that the clock runs
  even when nobody has the page open. The Editor's Draft page shows the same line, with the time left, while a draft is live, and a short note while
  it is paused.

## 0.34.1 (2026-10-07)

No database change in the app (one data fix, below).

- **Fixed:** three clubs (NEE, PRF, SSF) showed coloured initials instead of their crest everywhere. Their saved crest paths pointed at old
  folder names, but the pictures were stored under the new club codes. The paths now point at the real files.
- **Fixed:** a crest that failed to load once (easy on a weak phone connection, the pictures are 250 to 400 KB) stayed as initials until the
  page was reloaded. It is now tried a second time before the initials stand in.

## 0.34.0 (2026-10-07)

Matches and the Game centre. No database change.

- **Added, managers:** a **Matches** tab: a card for every game of the round (Home, **Matches**, League, ...). Each card shows both clubs with league
  position and form, the score or kick-off time, the **win chance**, the stadium, and each club's home or away record. Tap a card to open the
  Game centre. Scores follow the same spoiler-free rules as League.
- **Added:** the **Game centre** (`game.html`), the page for one match. Open to guests too. Before kick-off: a preview (win chance, side-by-side
  comparison, this season's meetings, line-ups once locked). From kick-off: **Watch** (a top-down replay of the match; live games follow the
  broadcast and can be scrubbed back but never ahead), **Timeline**, **Stats** (possession, xG, shots, passes and more, counted only up to now
  while live) and **Line-ups** with ratings and Man of the Match at full time. The 3D view is still to come.
- **Changed:** every match link (League, Home, the guest dashboard) now opens the Game centre. Before this they went nowhere.
- **Win chance:** worked out from the starting XI's attack and defence ratings (the locked line-ups, else each club's best 4-3-3), goals scored
  and conceded so far (counting for more as the season goes on), recent form, the league's home advantage and this season's meetings. Each side
  gets an expected number of goals and the win, draw and loss chances come from every possible scoreline. League keeps its plain match rows with
  no win chance on them.

## 0.33.2 (2026-10-07)

- **Fixed:** every page failed to load after 0.33.1, because the version file had been emptied by mistake. The version file is back.

## 0.33.1 (2026-10-07)

No database change.

- **Changed, managers:** the Home "What's new" note is always open (no tap needed).
- **Removed, Editor → Draft:** the draft status label and clock from the top of the page. The Start, Pause and Resume buttons stay.

## 0.33.0 (2026-10-07)

No database change.

- **Added, managers:** a small **What's new** note on Home, just under the club name: the latest version, its one-line summary and, when you tap it,
  the main changes (Editor-only changes are left out). It reads `CHANGELOG.md` itself, so there is nothing extra to write at release time.

## 0.32.0 (2026-10-07)

Draft: a visibility switch, a big status bar, and a simpler page. Needs `0033_draft_visible.sql` (run it once).

- **Added, Editor → Draft:** a big **MAKE PAGE VISIBLE: NO / YES** switch at the very top. It is separate from starting the draft, so you can
  open the page to managers early. A draft that is already live, paused or finished stays visible. Only one draft is shown to managers, so
  switching one on turns the others off. New drafts start hidden.
- **Added, managers:** once the page is visible, managers can read everything about the upcoming draft and **build their queues and
  auto-pick settings before it starts**, or while its open time is still later. Picking waits until the draft is live and open.
- **Added, managers:** a big **status bar** at the top: Not started yet, Opens soon (with a countdown), Live (whose pick it is, and the clock),
  Paused, Closed or Finished. It is tinted when it is your pick. Roster rules and quiet times are its small print.
- **Removed, managers:** the Picked players table (and its filters) under the draft grid on the Board. The grid is the board now; Download
  CSV sits next to it. The tour is updated to match.
- **Changed, Editor → Draft:** a bigger status bar with the main button (Start, Pause or Resume) and the rarer actions under **More
  actions**. Pick for a club, Auto-assign, Recent picks, Clubs' queues and Start another draft now fold away until you open them.

## 0.31.1 (2026-10-07)

- **Fixed:** typing in the Draft page's **Search** and **Max value** boxes. The boxes were being rebuilt after every keystroke, which dropped
  the cursor (and closed a phone's keyboard) so you could only type one character at a time. The page now updates the table around the
  box and leaves the box itself alone. The **Max value** box was also being written into the search text by mistake; it now filters by
  value as intended.

## 0.31.0 (2026-10-07)

Draft as a grid, and drag-and-drop draft order. No database change.

- **Added, managers:** the Draft **Board** now starts with the draft as a grid: a row for each round, a column for each club, and in each
  cell the pick number and who was taken (the pick on the clock is outlined, your club's column is tinted). It updates live like the rest
  of the page.
- **Added, Editor → Draft → Draft order:** the same grid, where you **drag an unmade pick onto another to swap them**. Before any pick is
  made you can also **drag a club's column heading** to change its draft position in every round (snake order carries over). On a phone
  or with a keyboard: press a pick, then press the pick to swap it with, and use the ◀ ▶ buttons on the headings. Made picks stay fixed.
  The earlier tools (swap, move, add, reverse, shuffle, rotate) are all still there.

## 0.30.0 (2026-10-07)

Inbox: delete buttons, press conferences and reactions. Needs `0032_press_reactions.sql` (run it once).

- **Added, Inbox:** every post has a small **✕ delete** button, and **Clear all** removes the lot. It only clears *your* Inbox (everyone else
  still has the post), it follows your account across devices, and an **Undo** link brings the posts back right away. The phone-number
  post can't be deleted until a number is saved, and an open press conference can't be deleted.
- **Added, press conferences:** from 24 hours before kick-off, a pinned Inbox item asks three questions with a few preset answers each
  (confident, humble, deflecting). Pick one per question and change it any time until kick-off. Answers move four meters (fans, happiness,
  team, opposition), each capped at 3%. After kick-off, both clubs' answers show as quotes. The match uses the **Team** and **Opposition**
  meters: a club's players play at up to 3% better or worse, and so do its opponent's. Both clubs are asked the same three questions
  (picked from a bank of eight by the match).
- **Added, reactions:** 👍 🔥 😂 👏 😮 on news posts and on press quotes, one per person, press again to take it back.
- **Changed:** a week's line-ups now always lock **at or before its first kick-off**. A lock time typed by hand that is later than the
  first game is pulled back to the first kick-off, and the Editor says so.
- **Database:** `0032_press_reactions.sql` adds `press_questions`, `press_answers` (written only through `save_press_answer()`, which
  checks the window and the club) and `reactions`, and fixes the lock rule. Checked in `supabase/tests/rls_check.py`.

## 0.29.2 (2026-10-07)

- **Fixed:** on the Draft page, the **Max value** box lost its cursor after every digit, so you had to click back in to type each number. It now keeps the cursor.

## 0.29.1 (2026-10-07)

- **Changed:** the **Draft** tab is always there for managers. When no draft is open it shows a small preview: the draft's name, when it opens and closes, and the pick order.

## 0.29.0 (2026-10-07)

Draft: emails, instant updates, a better phone page. Needs `0031_draft_notifications.sql` (run it once) and the two email functions
redeployed (`send-reminders`, `email-unsubscribe`).

- **Added, emails:** managers now get **"You're on the clock"** when their pick starts and **"Your pick time is nearly up"** (about two
  hours of timer left, for drafts with picks of three hours or more). They explain what happens if the manager isn't around (their queue,
  else a random player who fits). They never go out in the draft's quiet times or between 10 pm and 8 am, a pick is emailed once, and a
  club on "auto-pick the moment it's my turn" isn't emailed. New Settings choice **Draft: your pick** (On the clock + warning, On the
  clock, Off), and every email has its one-click turn-off.
- **Added, instant updates:** the Draft page updates the moment anyone picks or the clock changes (it still checks every 15 seconds as a
  backup). It also no longer jumps back to the top of a long table on each refresh, and doesn't redraw when nothing changed.
- **Added, phones:** the page now fits a phone's screen (a wide table was stretching the whole page sideways). Available players has
  **Players / My queue / Auto-pick** buttons instead of one long scroll, and its table fits without sideways scrolling: one button per row
  (Pick on your turn, otherwise +), and ratings OFF and DEF.
- **Added:** **tap a player's name** for their card (ratings, value, who has them, Queue and Pick buttons); **Max value** and **Fits my
  squad** filters on Available players; a proper **Pick dialog** (instead of the browser's plain popup) showing the player's ratings and
  what the pick does to your budget and position count; **Download CSV** of the board.
- **Fixed:** the Editor's email link for the clubs-without-a-team digest pointed at the removed Deadlines tab; it now opens Fixtures.
- **Database:** `0031_draft_notifications.sql` adds the draft emails to `due_emails()` and turns on live updates for the draft tables.
  Checked with a dry run of 10 email cases (timing, settings, quiet times, once-only, auto-pick clubs).

## 0.28.1 (2026-10-07)

Draft: a missed pick is no longer lost. Needs `0030_draft_random_instead_of_skip.sql`.

- **Changed:** where the draft used to **skip** a pick (time ran out with nothing in the queue), it now picks a **random free
  player who fits one of the club's open spots**, using the same roster rules as manager picks (position maximums, and keeping each
  position's minimum reachable). It only skips if nobody left fits. "When time runs out" options now read: *a random player who
  fits*, *the next player in their queue, else a random player who fits*, and *the best-value player who fits* (random if none
  is allowed). Existing drafts keep working with no edit.
- **Changed, Editor:** "Skip this pick" is now **Random pick for them**, and does the same.
- Checked with a dry run of 8 cases (never picks a full position, each timeout rule, nobody fits, office and guest access).

## 0.28.0 (2026-10-07)

Draft active times. Needs `0029_draft_active_times.sql` (run it once).

- **Added:** **Active times** in Editor → Draft. Add quiet times (for example 10 pm to 7 am every night, or a weekday lunch break)
  when the **pick timer doesn't run**. Nobody is locked out: managers and the office can still pick in them, and the draft keeps
  working. Only the countdown stops, so a pick that starts at 3 am gets its full time counted from 7 am. Pick days, a start and
  an end, add as many as you like, or use "Every night, 10 pm to 7 am". Times are Melbourne time.
- **Changed, managers' Draft page:** the clock shows **active time left** and freezes with "Timer paused" during a quiet time, with
  a note saying when it resumes ("You can still pick"). When quiet times are set, a line under the roster rules lists them, and the
  tour has a step for it. The Editor's clock does the same.
- **Changed:** the pick timer, "Extend by", the "after N minutes" auto-pick and "if I miss my turn" all count active time only.
  Changing the quiet times mid-draft keeps the active time the current pick had left. Auto-pick set to "the moment it's my
  turn" is unchanged. Drafts with no quiet times behave exactly as before.
- **Database:** `drafts.quiet` (the schedule) and `drafts.pick_started`, and functions that work out deadlines skipping quiet time
  (`0029_draft_active_times.sql`). Checked with a dry run of 26 cases (overnight, daytime, weekend-crossing, invalid input).

## 0.27.1 (2026-10-07)

- **Fixed, Draft:** the Available players table was drawn wrongly: its heading row didn't line up with the players and shared
  space with the first one, and there was a wide empty gap. The table was accidentally picking up the page's two-column layout.
  The headings are now a solid row above the players, the columns line up under them, and the Player column no longer stretches.

## 0.27.0 (2026-10-07)

Byes, and one less Editor tab. Needs `0028_byes.sql` (run it once).

- **Added, byes:** a week can now name the clubs that are **on a bye**. In Editor → Fixtures, under each week, clubs with no match
  are split into **No match or bye yet** (with a **Bye** button each, and **All on a bye**) and **On a bye** (✕ to undo). The
  Checks list no longer mentions a club on a bye; it still flags a club that has neither a match nor a bye, so an unfinished
  roster still shows up. "Clubs by week" shows **Bye** for a bye and "–" for not placed yet. Weeks made by Quick create, the
  planner or Fill the rest record their byes automatically, and the bye counts and fair rotation use the byes you set.
- **Removed:** the **Deadlines** tab. Line-up locks are set per round in Fixtures (a lock rule, or an exact time), and have been
  worked out from kick-offs since 0.13. A locked week there now also shows how many team sheets were saved ("14 of 16 team
  sheets"). The **Email me about clubs without a team** checkbox moved to the top of **Clubs**. Old `#deadlines` links open Clubs.
- The public Fixtures page is unchanged: it still shows a "Bye" for any club without a match.

## 0.26.0 (2026-10-07)

A guided tour of the Draft page.

- **Added:** a **How it works** tour on the Draft page. The screen darkens, a glowing spotlight moves from one part of the page to
  the next (clock, budget, tabs, board, sorting, available players, queue, auto-pick, making a pick, team values) and a card
  explains each in plain words. Next/Back buttons or arrow keys, Esc to leave. It opens by itself the first time a manager visits
  the Draft page, and the **? How it works** button beside the tabs starts it again any time. It follows reduced-motion settings.
- **Changed, Draft tables:** headings now line up with their columns (numbers centred, value on the right). OFF, DEF and OVR use the
  same red-to-green rating chips as the club page, and the tables are lighter: smaller headings, muted club/value/how columns.

## 0.25.0 (2026-10-07)

The managers' Draft page, reorganised.

- **Added:** a **weekly budget bar** under the roster rules: how much of the $100,000 cap your squad uses, how much is left, and a
  warning colour near and over the cap. It's a guide, not a block: a pick over the cap still goes through.
- **Changed, Board:** the full spreadsheet of every **picked** player: pick number, club, position, name, number, offensive,
  defensive and overall rating, value, and how it was picked (picked, queue, auto, office, skipped). Filter by club, position or
  name, and sort by several levels.
- **Changed, Available players:** a new tab with **My queue** and **Auto-pick** down the left side and the full sortable table of
  free players beside it. Auto-pick is now two dropdowns (what to pick, when) and saves as you change them.
- **Changed:** the page now uses the full width of the screen (it was squeezed into a narrow column). Team values shows each club's
  total against the cap.
- **Removed:** the separate My queue and Auto-pick tabs (old links to them open Available players).

## 0.24.0 (2026-10-07)

Draft: smarter auto-pick and a sortable board. Needs `0027_draft_pick_how.sql` (run).

- **Added, auto-pick:** two questions now. **What** to pick: from my queue (the first player still free who fits the roster
  rules), or a **random** player who fits. **When**: the moment it's my turn, after a few minutes, if I miss my turn, or never.
  Managers set it on the Auto-pick tab; the office can see and change it per club in the Editor.
- **Changed, the board:** the Available players are now a full table: position, name, number, offensive rating, defensive rating,
  overall rating and value. Tap a heading to sort by it, tap again to flip it. Add more levels with Shift-tap or "Then by…" (for
  example Position, then Defensive rating high to low, to find a strong defender). The chips above the table show the order and
  flip or remove each level.

## 0.23.0 (2026-10-07)

More draft tools (Editor → Draft). Needs `0026_draft_tools.sql` (run).

- **Added, roster rules:** the fewest and most players a club may hold in each position (for example at most 5 defenders). Set when
  creating a draft or later under **Draft settings**. Managers' picks and every automatic pick (queue, timeout, auto-assign) follow
  them, and the database refuses a pick that breaks them. A minimum also has to stay reachable: a club can't use up the picks it needs
  to fill a position. Your own picks from the Editor are overrides and ignore the rules. Managers see the rules on the Draft board,
  and the Pick button is greyed out for a player their club can't take.
- **Added, order tools:** swap two picks, move a pick, add an extra pick, remove a pick, reverse, shuffle or rotate the unmade picks,
  and ▲ ▼ ✕ on each pick. Rebuild the order with the first round shuffled, lowest or highest team value first, or A to Z.
- **Added, draft tools:** **Delete draft** at any stage (choose whether its drafted players return to free agents), **Reset to set-up**,
  **Finish now**, **Duplicate**, and editing a draft's name, window, pick time and timeout rule after it is created.
- **Changed:** the auto-assign preview skips players a club isn't allowed to take.

## 0.22.1 (2026-10-07)

- **Fixed:** the Editor's News and Draft tabs were squeezed into a narrow column. They now use the full width, like Players and Fixtures.

## 0.22.0 (2026-10-07)

Draft, office side. Needs `0023_draft.sql`, `0024_draft_tick.sql` and `0025_week_ladder.sql` (all run).

- **Added:** an **Editor → Draft** tab. Create a draft (window, time per pick, rounds, what happens when time runs out), build or
  shuffle the order (snake or the same every round) and change any single pick. Start, pause, resume and extend the clock, skip
  a pick, or make/override the pick on the clock. **Auto-assign the rest** shows a preview first and can be undone; **Undo last
  pick** takes back a pick. See every club's queue and auto-pick rule, change the rule, or remove a queued player.
- **Added:** the draft clock runs in the database (every minute): a club's auto-pick rule and the timeout rule are applied
  without anyone watching.
- **Fixed:** the Draft tab flashed up for everyone, then vanished. It now stays hidden until a draft is open.
- **Not yet:** "you're on the clock" emails.

## 0.21.1 (2026-10-06)

- **Added:** each week has a **Counts for the ladder** setting (Editor → Fixtures → Week tools → Name and numbering). Untick it for a
  showcase or pre-season week: its matches are still played, shown and simulated, but add nothing to the table (finals already work
  this way). Such weeks show a "Not on the ladder" tag. Needs `0025_week_ladder.sql`; until it's run the box is greyed out.

## 0.21.0 (2026-10-06)

Draft, manager side (the Editor → Draft tab and the database, `0023_draft.sql`, come from the office side of the same version).

- **Added:** a **Draft** tab, shown only while a draft is live or paused and inside its opening window. **Board**: whose pick it is, a
  countdown, recent picks, and the available players (search and position filter) with **+ Queue** and, on your turn, **Pick**.
- **Added:** **My queue**: drag (or use the arrows) to rank players, remove them, and **Pick now** on your turn.
- **Added:** **Auto-pick** per club: always, if I miss my turn, after a number of minutes, or never (reference only).
- **Added:** **Team values**: every club's roster with each player's value and the club total, your club first and highlighted.

## 0.20.1 (2026-10-06)

- **Added:** a **Quick create week** button above and below the list of weeks (Editor → Fixtures → Weeks). One press makes the next
  week: paired from the weeks so far, timed like the last week a week later. If those dates have already passed, the kick-off
  times are left blank so the week isn't locked before you've set its dates.
- **Added:** **Unlock line-ups** on a locked week (next to its lock time). A locked week used to be stuck for good, even after its
  matches were removed. Unlocking drops that week's saved line-up copies and works the deadline out again; it refuses a week with
  played matches (`0022_unlock_week.sql`, **run it before using the button**).
- **Fixed:** weeks locking by themselves. A week's line-up deadline is its first kick-off minus the lock rule, and a deadline in the
  past locks within a minute and can't be unlocked, so a kick-off time set in the past locked the week for good and changing the
  lock time later did nothing. The Editor now asks before setting kick-offs (by hand, shift, move or re-time) that would lock the
  week straight away.

## 0.20.0 (2026-10-06)

Roster tools: full control over weeks and matches in Editor → Fixtures.

- **Added, weeks:** **reorder** (▲ ▼, or drag a week by its ⠿ handle), **renumber** (to a free number, swap with a taken one, push
  later weeks up, or move to a position), **insert a blank week** before or after, **delete** a week (optionally closing the
  gap), **copy** a week to another number (dates shifted, home and away optionally swapped), and **whole-season** tools: close
  gaps in the numbers, put weeks in date order, reverse the order, shift every date. Every move keeps each week's matches,
  results, name, look and line-up lock together. A week whose line-ups have locked stays put.
- **Added, numbers and names:** a week can be **named** (shown next to its number, "Round 5 · Opening Week"; `round_name` is kept on each fixture for the live scoreboard later), **numbered automatically** (it follows the week when weeks move),
  given **a round number you choose**, or have **no number at all** (a Christmas Cup, a break week). Dashboard, League, Home,
  News starters and Deadlines show these names. A private **note** per week.
- **Added, matches:** change **home, away** or both; **swap home and away**; **swap any two teams** by tapping one then another
  (across weeks, or with a club that isn't playing); **move or copy** a match to another week; **swap kick-offs**; set a
  semi-final or grand final; **drag a match onto another week**; tick several matches to **move, shift, set a date or time,
  swap home/away, postpone or remove** them together.
- **Added, building weeks:** **Next week, built from the weeks so far**: pairs the clubs with opponents they haven't met,
  keeps byes and home games fair, avoids recent repeats, looks ahead so the last weeks of a round robin still work, and can
  make several weeks at once. It shows a **preview** with a **re-roll** before anything is saved, and "Same as the last week"
  copies the last week's kick-off pattern. Also per week: **Re-pair** (new opponents), **Fill the rest** (pair whoever isn't
  playing), **Re-time** with the pattern, **Clear times**, **Postpone all**. **Add a custom week** makes an empty week to fill
  by hand.
- **Added, checks and views:** **Checks** finds a club playing twice in a week, matches with no time, early rematches, runs of
  home or away games, uneven byes, clubs inactive but scheduled, and weeks that overlap. **Clubs by week** is a grid of every
  club's opponent each week. **Meetings** counts how often each pair plays.
- **Added, safety:** **Undo and Redo** for everything above (up to 40 steps; a result removed on the way stays removed), a
  question before anything removes a saved result, and a failed step puts back whatever it had already changed.
- **Added, import and export:** copy the roster as CSV or plain text, or paste matches in (`week, home, away, date, time`).
- **Changed:** weeks are no longer given a typed-in name like "Round 5"; the round number is worked out, so it stays right when
  weeks move. Round names older than this are cleared by the migration and show as the same "Round N".
- **Database:** `rounds` gains `numbered`, `number_override` and `note`; `office_move_weeks()` moves any set of weeks in one safe
  step (`0021_roster_tools.sql`). **Run that migration before using the new week tools.** Until then the site keeps working and
  the Editor says what to run.

## 0.19.1 (2026-10-06)

- **Fixed:** emails showed stray `=20` (and similar) through the text. They're now sent in a plainer encoding that every mail app reads
  correctly. This covers news emails and the reminder emails (`send-news`, `send-reminders`).

## 0.19.0 (2026-10-06)

News you can email, with pictures, and a tidier Editor News tab.

- **Added:** **email a post to managers**. Tick "Also email managers" when you publish (it says how many will get it), or press
  **Email** on a post later. A post goes out once, only to managers in its audience, and each email has a one-click turn-off.
  **Send me a test email** shows you exactly how it looks first. Managers can switch **League news** emails off in Settings.
- **Added:** posts can carry a **picture** (shrunk in your browser before it uploads), an **accent colour** and a **button** with a
  link. They show in the Inbox, on the guest dashboard and in the email.
- **Changed:** the News tab is rebuilt as four cards (Message, Look, Who is it for, Send) beside a **live preview** of the post as
  a manager sees it, with formatting buttons (bold, italic, list, link). The posted list shows each post's picture, audience and
  whether it has been emailed.
- **Database:** a public `news` picture bucket only the office can write to; `news.emailed_at` and `emailed_count`; the new
  `send-news` function (`0020_news_email_images.sql`).

## 0.18.0 (2026-10-06)

League news, written in the Editor.

- **Added:** an Editor **News** tab. Write a title and a message (bold, italic, lists and links), choose who it's for (**Everyone**
  including guests, **Every manager**, or **chosen clubs**), pin it, and see it as a manager will before it goes out. `{team}` and
  `{manager}` fill in for each manager. One-click **starters** write a Week preview (that week's fixtures and kick-offs) or a
  Deadline reminder (the next line-up lock) for you. Posted news can be edited, pinned or deleted.
- **Changed:** managers read posts in their Inbox as before (pinned first); guests see public posts in the dashboard's News.
- **Database:** `news` gains `audience`, `public` and `pinned`. The database decides who can read a post, so a post for two clubs
  can't be read by anyone else (`0019_news_posts.sql`).

## 0.17.0 (2026-10-06)

A club's primary colour now runs its whole page, and the accent colour is gone.

- **Changed:** on a manager's pages (Home, My club, Inbox, League, Settings and the set-up wizard) the club's **primary colour** is
  used as picked: the page background and cards take a tint of it, and the band, buttons, selected tabs and pills, switches, links and
  the club's row in the table use the colour itself. Text on top of it is white or dark, whichever reads better, and coloured text
  is lightened (or darkened on the light theme) so a navy or black club still reads.
- **Removed:** the **accent** (the club colour lifted until it read on navy) is gone everywhere: the Editor's Accent pen and
  "Work it out", the wizard's "Shown lighter" note, and the **Accent** setting in Settings (Club colour / vLeague blue).
- **Database:** the `clubs.accent` column is dropped (`0018_remove_accent.sql`). The Editor and signed-out pages stay vLeague navy and blue.

## 0.16.1 (2026-10-06)

- **Added:** the League matches list names any club that has a bye that week, under a Bye heading.

## 0.16.0 (2026-10-06)

Edit anything in a club from the Editor.

- **Added:** a little pen (✎) next to everything in a club's panel: **name, short name, code, primary and secondary colour,
  accent, manager name, stadium, motto, crest, status and phone number**, plus each manager account's **name and email**.
  Press it, change it, Save (or Cancel). It saves straight away, with no approval step. Changing a colour works the accent
  out again; **Work it out** does that for the accent by itself.
- **Safety:** a club's code can be changed until it has results (they record the code); then it says why it can't.
  Changing it updates fixtures, players and line-ups too. Changing an email takes effect at once (no confirmation email).
- **Database:** `office_set_phone` lets the office set or clear a club's phone (`0017_office_set_phone.sql`), and a new
  `change-email` function changes an account's sign-in email (office only).

## 0.15.1 (2026-10-06)

- **Changed:** matches on the League page show club codes (initials) instead of short names.

## 0.15.0 (2026-10-06)

A simpler Editor: Requests, Clubs, Managers and Phones are now one **Clubs** tab.

- **Changed:** each club is a row that opens into its own panel: **approve or send back** what's waiting, its **manager
  account** (send a password link, take them off the club, or invite one if it has none), its **phone number**, its
  **details** (colours, stadium, motto, set-up status, **Set up again**) and **every registration it has sent**. Clubs
  waiting on you come first and start open; panels stay open after you act. There's a search box, and the Clubs tab
  shows how many are waiting.
- **Added:** each registration keeps a **full copy** of what was sent: the form as typed, plus the club's colours, manager,
  stadium, motto and account email at that moment. Earlier registrations show what they have and say so.
- **Added:** downloads for **Phones CSV**, **Copy phone numbers** and **Registrations CSV** (every submission, every field).
- **Changed:** accounts with no club (such as the office's own) are under **Accounts without a club**, where they can be
  given one. Old `#requests`, `#managers` and `#phones` links open Clubs.
- **Database:** registrations gain a `snapshot` column (`0016_request_snapshot.sql`).

## 0.14.1 (2026-10-06)

- **Changed:** the full ladder on the League page shows each club's full name; matches keep the short names.

## 0.14.0 (2026-10-06)

Simulate.

- **Added:** Editor → Fixtures can play matches. **Simulate** on a match, **Simulate week** on a week, or **Simulate all
  unplayed**, with a progress bar and Cancel. Each club plays its week's locked team sheet; a club with no locked sheet
  gets the engine's own picks; players sent off in an earlier game miss the next one. The first run loads the engine
  (about 10 MB, then cached by the browser).
- **Added:** each played match shows its score in the Editor. **Play again** replaces it with a new match; **Remove
  result** takes the result and its match file away.
- **Added:** the match engine now lives in this app (`js/sim/`), so vLeague no longer depends on the s3 test site for it.
- **Changed:** the reminder emails read fixtures and results from the database instead of the s3 site (needs the
  `send-reminders` function redeployed).
- **Database:** full match files (about 2 MB each) are kept in a private `matches` bucket and can't be read by anyone but
  the office until the match kicks off (`0015_match_files.sql`). This replaces the plan to publish them on this site.
- Match pages (the "Match" link) come later, with the match centre.

## 0.13.1 (2026-10-06)

- **Added:** Editor → Fixtures can clear a whole week (**Clear week**) or every fixture (**Clear everything**), each with a
  confirmation. Their results and rounds go with them.

## 0.13.0 (2026-10-05)

The season planner.

- **Added:** Editor → Fixtures → Plan a season. Pick a pattern (Saturday night, Saturday and Sunday, Friday night + Saturday,
  Midweek, or your own) made of **blocks**: each block has a weekday, a first game, how many games and the gap between them.
  A week can have several blocks, so it can be split across different settings. Games are spread over the blocks in order.
- **Added:** rounds. Each week can be named ("Christmas Round"), given a scoreboard **look** (Classic, Finals, Grand Final,
  Christmas, Derby), and a line-up lock rule.
- **Added:** line-up deadlines are worked out. Each week locks a chosen time (1 hour to 2 days) before its first
  kick-off, and the lock moves by itself when you move a kick-off. The Editor shows the exact lock time on every week.
- **Added:** the dashboard's matchday board uses the round's look: its banner and accent colour.
- **Database:** `looks`, `rounds` and `match_windows` tables, and the week deadline is kept up to date by the database
  (`0014_season_planner.sql`). Looks are stored as data, so new ones are added without a release.
- Finals brackets are not in yet, by choice. A custom look editor comes later.

## 0.12.2 (2026-10-05)

- **Changed:** in Editor → Fixtures each team's name is in its club colour (lifted so dark colours stay readable, and
  darkened on the light theme).

## 0.12.1 (2026-10-05)

- **Fixed:** the screen no longer jumps sideways when you open Editor → Players. Every Editor tab is now the same width, and
  pages keep room for the scrollbar, so nothing shifts when a list gets long enough to scroll.

## 0.12.0 (2026-10-05)

vLeague's fixtures and results are its own. The app no longer reads the s3 test site.

- **Added:** Editor → Fixtures. Generate a whole season in one press (everyone plays everyone once, or home and away;
  an odd number of clubs rests one each week), add a single match, change a kick-off time (Melbourne time), postpone
  or restore a match, remove one.
- **Changed:** the dashboard, Home, League, club pages and the table read clubs, players, fixtures and results from
  Supabase (`0013_fixtures_results.sql`). Club logos come from the crests uploaded in club set-up.
- **Private until kick-off:** a result can't be read before its match kicks off. The database enforces it, so even
  calling the API directly shows nothing early. Only the league office sees results early.
- **Reset:** the 4 s3 test results are no longer shown. vLeague starts with no matches until you generate a season.
- **Not yet:** results come with Simulate in 0.13, and so do match pages (the Match link is empty until then). The
  reminder emails still read s3 for kick-off times, so they stay quiet until that is switched over (next patch).

## 0.11.5 (2026-10-05)

- **Fixed:** "Add players" failed for anyone whose browser still had the previous Editor page cached (it didn't send the
  new singlet number, which the database then refused). The database now gives a usual number for the position when none
  is sent (`0012_default_player_number.sql`), so a cached page can't break it.
- **Changed:** when adding players fails, the message now includes the real reason in brackets, not just "That didn't work".

## 0.11.4 (2026-10-05)

- **Changed:** generated names are now mostly Australian (about 85%), with a sprinkling of Irish, Italian, Greek, Pacific
  and other backgrounds, instead of an even mix of 18 cultures. Editor → Players → Generate → Options → Names switches to
  "Mixed cultures" if you want the old spread. Still no repeated first or last name, and never the same word twice
  (no "Ryan Ryan").
- **Added:** every player has a **singlet number** (1 to 99), given by position (keepers 1, 12, 13..., strikers 7, 9, 11...).
  Free agents can share a number. At a club each number is used once: if a player joins a club that already has his
  number, he gets the next free one automatically, and typing a clashing number by hand is refused (`0011_player_numbers.sql`).
- **Added:** the player's database **ID** (like 0042, never reused) is shown in Editor → Players, and you can search by name,
  ID or number. The line-up picker shows the number too.
- **Changed:** the Players page is wider so the nine columns fit.

## 0.11.3 (2026-10-05)

- **Reset:** the locked test Week 1 (its deadline and the one saved line-up) was removed at the league office's request,
  so no old player names are left anywhere. No code changed. Line-up deadlines start again from Week 1 in the Editor.

## 0.11.2 (2026-10-05)

- **Changed:** the weekly cap is $100,000 per team, so prices are scaled to fit. The weakest player is $700, an average
  midfielder about $4,100, a 9/10 forward $15,400 and a 10/9 forward $16,900. A typical 16-man squad costs about
  $90,000; stronger ones go over, so the draft means choices (`0010_cap_100k_prices.sql`).
- **Changed:** goalkeepers have a real offense rating (passing out from the back), typically 2 to 8, and it counts for
  a quarter of a keeper's price (defense is three quarters).

## 0.11.1 (2026-10-05)

- **Changed:** nobody is a perfect 10. A player's offense and defense add up to at most 19, so the very best is a
  10/9 or 9/10. The generator makes stars rare (about 1 in 80 has a 9, none a 10) and the database refuses anything higher.
- **Changed:** prices are steeper at the top: $500 for the weakest, about $2,750 for an average midfielder, $10,300 for
  a 9/10 forward and $11,250 for a 10/9. A typical 16-man squad costs about $55k to $60k. Still worked out from the
  ratings, never typed in (`0009_player_ratings.sql`).
- **Added:** ratings are colour coded, red for weak through amber and yellow to green for outstanding, in Editor →
  Players (the table and the preview) and in the line-up picker.

## 0.11.0 (2026-10-05)

vLeague has its own players. It no longer reads them from the s3 test site.

- **Added:** Editor → Players. **Generate** makes a pool in one press (a preview first: re-roll or leave out anyone,
  then add). Names come from 18 cultures, and no first or last name is repeated anywhere in the league. Ratings
  (offense and defense, 1 to 10) suit the position. Generated players are **free agents**: no club, ready for a draft.
- **Added:** every player has a **value** ($500 to $8,000) worked out from their ratings and position. It can't be
  typed in, so it always matches.
- **Added:** paste a list (`Name, FWD, 8, 3`, anything left out is filled in), edit a name, position, rating or club
  right in the table, filter by club, position or free agents, remove one player or all.
- **Changed:** My club, the line-up picker, the dashboard board and Home read players from vLeague. The 80 test
  players from s3 are gone, so clubs have no squads until the draft.
- **Reset:** every club's saved team sheet (it pointed at the old players) was cleared. The locked test Week 1 is left
  as it was; its line-up names won't show.
- **Database:** `players` table, readable by everyone and changed only by the league office (`0008_players.sql`).

## 0.10.0 (2026-10-05)

- **Added:** every club's manager gets a pinned post in their Inbox, "Add your phone number", with a small form.
  They can change the number there any time.
- **Added:** Editor → Phones: who has added a number and who hasn't, with Copy all and Download CSV.
- **Private:** a number can only be read by that club's manager and the league office, and only saved through the
  app's check (8 to 15 digits). Guests and other clubs can't see or change it (`0007_manager_phones.sql`).

## 0.9.0 (2026-10-05)

Light mode.

- **Added:** Settings → Appearance → Theme: Dark, Light or System. It's per device, so your phone and laptop can
  differ. System follows the device and switches with it. Dark stays the default, so nothing changes until you pick.
- **Changed:** colours are named once and shared by every page (`css/site.css`), instead of being typed into each
  stylesheet. The dark look is unchanged.
- **Kept dark on purpose:** the matchday board on the guest dashboard and the pitch (team sheets), in both themes.
- **Changed:** club-coloured text (like "Next match" and your position on Home) is darkened on light backgrounds so
  pale club colours, such as cyan, stay readable. Club colours themselves are untouched.

## 0.8.6 (2026-10-05)

- **Fixed:** the league table lists exactly the clubs in Editor → Clubs. Old placeholder teams (Reserved Team 1 and 2)
  and withdrawn clubs no longer show.

## 0.8.5 (2026-10-05)

- **Fixed:** clubs added in Editor → Clubs now show in the league table (and the other places that list clubs). They
  start on 0 points; they get matches once fixtures include them.

## 0.8.4 (2026-10-05)

- **Fixed:** the footer showed v0.8.0 after 0.8.2 and 0.8.3; it shows the real version again.

## 0.8.3 (2026-10-05)

- **Added:** Editor → Clubs has an "Add clubs" box: one club per line (`Name`, `CODE, Name` or `CODE, Name, Manager`).
  Codes and colours are picked for you if left out, and the whole list is checked before any club is added.
  (Second go: 0.8.1 had a typo that stopped the Editor loading, so it was reverted in 0.8.2.)

## 0.8.2 (2026-10-05)

- **Fixed:** reverted 0.8.1 (bulk "Add clubs" in the Editor), which didn't work. The Editor is back as it was in 0.8.0.

## 0.8.0 (2026-10-02)

Clearer and simpler all round, after a look at everything a new manager would trip over.

- **Changed:** Settings is its own tab next to League (in the bottom bar on phones), instead of hiding behind the club
  crest at the top right. Settings is for managers only.
- **Removed:** the Start page setting. Everyone lands on Home.
- **Moved:** the office's "clubs without a team" email is a checkbox in Editor → Deadlines.
- **Fixed:** a new team sheet now saves itself as soon as you open it. Before, it showed a full XI but said "Not
  saved", so a manager who didn't press Save got the engine's team.
- **Changed:** on phones, tapping a position on the pitch opens the player list from the bottom of the screen, with
  that position's players first. Tapping a player first scrolls you to the pitch.
- **Changed:** tactics show the presets; the five sliders are under Custom.
- **Changed:** Inbox posts you've read stay read on all your devices.
- **Changed:** matches open in the same tab from Home, like they do from League.
- **Fixed:** opening the dashboard while signed in no longer signs you out; the corner button says Home instead.
- **Changed:** dashboard "Leaders" is "Top players". The empty board shows "Season 1" with the first kick-off.
- **Changed:** sign-in always shows the form ("View as guest" isn't remembered). `index.html?reset` opens Forgot
  password.
- **Changed:** invite links say "Welcome to vLeague" with your club's name. An expired link goes straight to "Get a
  new link".
- **Changed:** club setup is 3 steps (Club, Colours, Details) with no Review step, and one preview instead of five.
  A crest is optional (the code badge stands in). The code stays as it is unless you tap Change. Colours start from
  a default instead of an error.
- **Changed:** Edit club has a button per card. Club (name, code, crest): "Send to the office". Colours and Details:
  "Save". Changing only the note to the office no longer sends a request.
- **Changed:** Editor: one state per club (No manager, Invited, Setting up, Waiting for approval, Active). Changing an
  account's club asks first, and a club can't get a second manager. Deadlines has "Set all empty weeks to 1 h before
  kick-off". Database errors are in plain words. The header link says Home.
- **Removed:** hint lines, intro paragraphs and developer messages ("docs/BACKEND.md", "isn't switched on yet",
  "Result soon").
- **Changed:** the roadmap: light mode is 0.9 now, and everything after moves back one.

## 0.7.0 (2026-10-01)

Settings, and email reminders that only arrive when they're useful.

- **Added:** Settings, behind your club crest at the top right (it replaces the Sign out button; Sign out is in
  Settings now). Account: name, email, password, sign out, sign out on all devices. Appearance: accent (club colour
  or vLeague blue) and text size (four steps, with a preview). Matches: spoiler-free results, 12 or 24-hour clock,
  start page. Accessibility: reduce motion. Text size and motion are kept on this device; the rest follows your
  account.
- **Added:** spoiler-free results. Scores you haven't seen show as "Show score" on Home and League, and your place,
  points and form leave those results out until you show them ("N results hidden · Show all"). Opening a match
  counts as seeing it.
- **Added:** email reminders. A deadline reminder only if your club hasn't picked a team since the last week locked
  (24 hours before, 3 hours before, both, or off). Also: club changes sent back (on), line-ups out with your
  opponent's XI (off), a Monday round-up of the week's results (off), and for the league office, clubs without a team
  (on). Never twice, never between 10 pm and 8 am, and every email has a one-click "Turn these off". "Send me a test
  email" in Settings.
- **Changed:** every page follows the text size setting, including body text.
- **Added:** database tables `user_settings` and `email_log`, the reminder rules, and Edge Functions `send-reminders`
  and `email-unsubscribe` (migration `0006_settings_and_reminders.sql`). 16 more security checks (69 in all).
- **Changed:** the roadmap: 0.8 is light mode (a Theme setting), and everything after moves back one.

## 0.6.0 (2026-10-01)

Pick your team, with a line-up deadline each week.

- **Added:** My club → Team sheet: your XI on a pitch. Pick one of the engine's four formations, tap a slot then a
  player (or two players to swap), choose the captain, penalty, free-kick and corner takers, and set tactics with
  presets or five sliders. It saves itself as you go. Squad (ratings and stats) is its own tab.
- **Added:** a line-up deadline for each week, set by the league office (Editor → Deadlines). At the deadline every
  club's team sheet is locked for that week; managers can keep editing and changes count for the next week.
- **Added:** the reveal. Once a week locks, both clubs' XIs show on pitches on each club's Home, and the line-ups
  show on the dashboard's matchday board.
- **Changed:** Home's match card shows when your line-up locks and has "Pick your XI" again.
- **Changed:** line-ups now come out at the week's deadline instead of 10 minutes before kick-off.
- **Added:** database tables `deadlines`, `team_sheet_versions` and `week_sheets`, and a job that locks each week on
  time, to the second (migration `0005_lineup_deadlines.sql`). 12 more security checks (53 in all).
- **Changed (s3 site):** the Editor's Simulate plays each match with its week's locked team sheets and waits until
  the week is locked. The old Manager Hub's Lineup and Tactics tabs point to My club; press stays there for now.

## 0.5.1 (2026-10-01)

Home is about your club; League is about everyone.

- **Changed:** Home no longer repeats League. It shows the match card (full width), then **Your season** (position,
  points, W-D-L, goal difference, form and your last match) and **Coming up** (your next matches). The mini table
  and "Around the league" are gone: the full table and every match are on League, news is in Inbox.
- **Changed:** the To do card is gone. Unread news shows as the count on the Inbox tab; club changes with the league
  office show as a notice at the top of Home (with "Fix and resend" when they come back).
- **Removed:** the "Pick your XI" button on the match card until the XI picker arrives in 0.6.

## 0.5.0 (2026-10-01)

Home, and the four places a manager moves between.

- **Added:** Home, My club, Inbox and League, with a nav in the top bar (a bar along the bottom on phones) and an
  unread count on Inbox.
- **Added:** Home: the next match with a countdown and when the line-up locks (a live score and minute during the
  match), what needs doing (pick your XI, unread inbox, club changes sent back), the last result, your place in the
  table and what's happening around the league.
- **Added:** League: the full table with your club's row marked and form, matches by week with live and full-time
  scores, top scorers and assists.
- **Added:** My club: crest, motto, manager and code, Edit club, and the squad with appearances, goals, assists and
  average rating.
- **Added:** Inbox: league news for your club and crest reveals, newest first, with read and unread.
- **Changed:** win, draw and loss colours are shared by every page (`css/site.css`).

## 0.4.2 (2026-10-01)

- **Fixed:** on long signed-in pages (like Edit club), the club-colour glow repeated down the page every screen
  height and the footer sat in the middle of the page. The glow now shows once at the top, and the footer sits at the
  bottom.

## 0.4.1 (2026-10-01)

Tidier "Set up your club".

- **Changed:** much less text in the wizard and on Edit club: no intro paragraph or step counter, fewer hints,
  "Optional" next to optional fields, and the colour step only speaks up when it changes your colour.
- **Changed:** on Edit club, each section shows a small "Needs approval" or "Saves instantly" tag. The review step
  has tighter rows with Edit links.
- **Fixed:** an empty blue box under the title on every step.

## 0.4.0 (2026-10-01)

Set up your club.

- **Added:** "Set up your club" (setup.html), a wizard every manager goes through once at sign-in, the league
  office's own club included: name, short name and 3-letter code (checked live); primary and secondary colour with a
  contrast check and an exact preview of the club's accent; crest upload (fitted to 512 px, with previews on the
  band, the Home card and a table row); manager name, stadium, motto and notes for the office. It isn't shown again
  once sent, until the office switches it back on for that club.
- **Added:** colours, accent, motto, manager name and stadium change straight away. Name, short name, code and crest
  go to the league office for approval; Home shows "Waiting for the league office", or the office's note with
  "Fix and resend". "Edit club" on Home for later changes.
- **Added:** Editor tabs. **Requests**: each request against the club as it is, with the crest, colours and a
  preview; Approve (applies it, a new code carries through everywhere, and a crest reveal is posted to the new
  news table) or Send back with a note. **Clubs**: status, manager account, and "Set up again". **Managers**:
  invite a manager by email (the new `invite-manager` Edge Function), link or unlink an account, send a password link.
- **Changed:** managers can only add crest files, never replace or delete them, so a new crest goes live only when
  the office approves it.
- **Added:** database tables `club_requests` and `news`, the functions behind all of this, and 26 more security
  checks (41 in all, `supabase/tests/rls_check.py`). Migrations `0003_club_setup.sql` and `0004_crest_storage.sql`.

## 0.3.1 (2026-09-30)

- **Changed:** anyone with a club now signs in to their club's Home, including the league office account, which
  also manages FC Turtle. Office accounts get a quiet "Editor" link in Home's footer, and the Editor has a
  "My club" link back. Only an office account with no club goes straight to the Editor.

## 0.3.0 (2026-09-30)

Foundation: accounts, clubs and roles in the database.

- **Added:** Supabase tables for clubs, profiles (manager or league office, and their club) and team sheets, each
  with row-level security, so the database decides who can read and change what. A public `crests` storage bucket
  with the six club crests. The 8 Season 1 clubs imported. Security checks for guest, manager and office
  (`supabase/tests/rls_check.py`, 15 checks).
- **Added:** "Set your password" page for invite and reset emails, and "Forgot password?" on the sign-in page.
  Emails come from vLeague (vleague.admin@gmail.com).
- **Added:** Home (for managers; shows their club for now) and Editor (for the league office; lists the clubs and
  which have a manager account). Signing in takes you to the right one.
- **Changed:** sign-ups are off in Supabase (they had been left on), the site address is set for email links, and
  passwords need at least 8 characters.
- **Removed:** the placeholder Hello page, its photo slideshow and the two photos only it used.
- **Changed:** `docs/PLAN.md` is now the agreed roadmap to 1.0; `docs/BACKEND.md` describes the new setup;
  `docs/RELEASING.md` explains how to restart a GitHub Pages build that doesn't start.

## 0.2.5 (2026-09-30)

- **Changed:** the dashboard is the guest profile. Anyone who reaches it while signed in (for example with the
  browser's Back button) is signed out and treated as a guest from then on, and the top bar always shows
  "Sign in".
- **Removed:** the "My club" button that signed-in visitors saw on the dashboard (it only led to the
  placeholder Hello page).

## 0.2.4 (2026-09-30)

- **Fixed:** on the sign-in page, when the browser (e.g. Google autofill) fills in the email and password, the
  "Email" and "Password" labels now move up out of the way instead of sitting on top of the text, and the fields
  stay dark instead of taking Chrome's light autofill colour.

## 0.2.3 (2026-09-30)

- **Removed:** explanatory text on the dashboard: the "fixtures appear here…" line under "Season 1 kicks off
  soon", the empty-table note, the footer tagline and "League data updated…", and the long empty-state and poll
  wording. The Leaders section stays hidden until there are results.
- **Changed:** shorter wording: line-ups "Out at 7:50 pm", "No fixtures yet.", "No news yet.", "Result soon",
  "Club poll: …". The footer is just the version number.

## 0.2.2 (2026-09-30)

- **Removed:** the Matches / Table / News links in the dashboard's top bar. They only scrolled down the same
  page; the bar is now just the vLeague crest and Sign in.

## 0.2.1 (2026-09-30)

- **Changed:** a new sign-in page: one centred column (crest, email, password, Sign in, View as guest) on the
  pitch's centre circle and halfway line, which draw in once on load. Labels sit inside the fields.
- **Removed:** the photos and the extra text on the sign-in page (the subtitle, the "or" divider, the guest
  explanation and the note about accounts).
- **Added:** the version number at the bottom of the sign-in page.

## 0.2.0 (2026-09-30)

Guest access.

- **Added:** "View as guest" on the sign-in page. Guests need no account; a returning guest goes straight to the
  dashboard, and `index.html?signin` always shows the form.
- **Added:** the dashboard (`dashboard.html`): matchday board (live score and scorers, or the next kick-off with
  a countdown), line-ups from 10 minutes before kick-off, matches by week, the table, league news for guests
  (no poll results) and the leaders. It reads the s3 site's public data until the league moves to Supabase.
- **Added:** `docs/PLAN.md` (roadmap, what guests and members see, news audiences), this changelog,
  `docs/RELEASING.md`, and the version number in the dashboard footer.

## 0.1.1 (2026-09-30)

- **Changed:** the sign-in page no longer has a headline over the photos.
- **Added:** the connection to the vLeague Supabase project (project URL and anon public key in `js/config.js`),
  so signing in works.

## 0.1.0 (2026-09-30)

First version.

- **Added:** the sign-in page (email and password, "Keep me signed in") and the first signed-in page (`hello.html`).
