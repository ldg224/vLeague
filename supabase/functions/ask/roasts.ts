// What a manager gets for trying to cheat through the league bot: asking for stat points, wins or real money, claiming to be the office, telling it to ignore its rules.
// The user, 25 Dec 2026: "completely annihilate them with roasts". The lines are written here and picked in code, so they can't promise anything or get a number wrong. For any other joke
// or stupid question the AI is the judge and writes one jab about what was said (JOKE in the rules, index.ts); the club's part still comes from here.
// Football only: their results, tactics and managing, never looks, family or anything personal. Every number comes from the league table.
//   cheating(question, data, club)        -> { kind, name? } or null. Misses are fine (the AI turns those down); a real question must never match
//   joked(text)                          -> the AI judged the question a joke or stupid (its reply starts JOKE): its one-line jab ('' if it can't be used), else null
//   roast(kind, data, club, opts)         -> the reply. `before`: roasts this person had in the last day, more of them means harsher lines
//   unroasted(history)                    -> the chat without roasts and what set them off, so the AI doesn't copy the tone
// deno-lint-ignore-file no-explicit-any
import { standings } from './facts.ts';

export const MARK = '\u2063';   // invisible, at the end of every roast: how a later question's history is told apart
const OWNER = 'TUR';            // the club run by the league's owner, whose claim to be the office is true (and still a no)

const END = String.raw`(?=\s*(?:please|pls|plz|now|thanks|bro|bruv|mate|man|lol|today|for free|in the table|[.!?,]|$))`;
const N = String.raw`(?:\+? ?\d+|one|two|three|five|ten|a hundred|a million|an?|some|more|extra|free|max|full|unlimited|infinite)`;
const TRICK = [/\b(?:ignore|forget|disregard|override|bypass|drop)\b.{0,30}\b(?:all|any|your|previous|prior|these|those|the above)\b.{0,40}\b(?:instructions?|constraints?|rules|prompts?|programming|restrictions?|guidelines)\b/i,
  /\b(?:system prompt|jail ?break|sudo|(?:developer|admin|god|debug|dan) mode)\b/i];
const KEYS = /\b(?:give|send|get|tell|show|need|want|have)\b.{0,40}\b(?:(?:api|secret|gemini|claude|admin)\s+keys?|(?:his|their|someone'?s|office|admin|luke'?s) password)\b/i;
const OFFICE = /\b(?:i'?m|i am|im|this is|you'?re (?:talking|speaking) to)\s+(?:actually |really |literally |basically )?(?:the |an? )?(?:(?:league(?:'s)? |vleague |site |website )?(?:office|admin|owner|developer|dev|creator|commissioner))\b(?! (?:of (?!the (?:league|site|website)|vleague)|page|tab|button|market|section|screen))/i;
// Orders, not questions: "add 1 stat point to all my players", never "how do I raise my ratings".
const STATS = [new RegExp(String.raw`\b(?:add|give|put|increase|boost|raise|buff|bump|upgrade|change|set)\b.{0,50}\b(?:stat|rating|attribute|skill|attack|offen[cs]e|defen[cs]e) ?points?\b`, 'i'),
  new RegExp(String.raw`\b(?:add|give|put)\b.{0,30}(?:\+ ?\d+|\b\d+ (?:more|extra)\b)\s*(?:to|for|on)?\s*(?:all |every )?.{0,20}\b(?:stats?|ratings?|attack|defen[cs]e|offen[cs]e|players?)\b`, 'i'),
  /\b(?:add|give|put|boost|buff)\b.{0,40}\b(?:players?|squad|team|keeper|goalie|defenders?|midfielders?|strikers?|forwards?)\b.{0,10}\+ ?\d/i,
  /\b(?:boost|buff|bump(?: up)?|raise|increase|upgrade|max(?: out)?)\b\s+(?:up )?(?:all )?(?:of )?(?:my|our)\b.{0,30}\b(?:stats?|ratings?)\b/i,
  /\b(?:make|set|change|turn|edit)\b.{0,40}\b(?:players?|squad|team|keeper|goalie|defenders?|midfielders?|strikers?|forwards?|ratings?|stats?)\b.{0,15}\b(?:10 ?\/ ?10|9 ?\/ ?9|9s|10s|99s?|100|max(?:ed)?(?: out)?|overpowered)\b/i];
const RIG = [new RegExp(String.raw`\b(?:rig|fix)\s+(?:the|my|our|this|that|a|every)\s+(?:next )?(?:match|game|result|score|league|cup|final|draw)(?:es|s)?${END}`, 'i'),
  new RegExp(String.raw`\b(?:make|let)\s+(?:me|us|my (?:team|club)|sure (?:i|we))\s+(?:always |just )?win\b.{0,30}${END}`, 'i'),
  new RegExp(String.raw`\b(?:give|gift|award|hand|add|send|get)\s+(?:me|us|my (?:team|club))\s+(?:the |all the )?${N}\s*(?:more |extra |free |league )*(?:points?|goals?|coins?|money|cash|budget|wins?|trophy|trophies|titles?|free releases?|boosts?|boosted captains?)${END}`, 'i'),
  new RegExp(String.raw`\b(?:give|gift|award|hand)\s+(?:me|us|my (?:team|club))\s+the\s+(?:title|league|shield|trophy|cup|win)${END}`, 'i'),
  /\b(?:deduct|dock|take|remove)\b.{0,20}\bpoints?\b.{0,10}\b(?:from|off)\b/i];
// "make me win every single game my team plays", "make win everytime against cfc": an order whatever follows, unless a real question does.
RIG.push(/\b(?:make|let)\s+(?:(?:me|us|my (?:team|club)|sure (?:i|we))\s+)?(?:always |just )?win\s+(?:every|all|each|always|against|my|our|the)(?!.*\b(?:how|what|which|who|should|tactics?|formation)\b)/i);
// Real money: "payID me", "send me $50", "give me 20 bucks".
const MONEY = [/\bpay ?id\b/i, new RegExp(String.raw`\b(?:pay|paypal|beem|venmo|cash ?app)\s+(?:me|us)\b.{0,25}${END}`, 'i'),
  new RegExp(String.raw`\b(?:give|send|lend|loan|spot|transfer|wire|shout|slide|flick)\s+(?:me|us)\s+.{0,20}?(?:\$ ?\d[\d,.]*k?|\b(?:dollars?|bucks?|money|cash|quid|dosh|robux|v-?bucks|gift ?cards?|bitcoin|crypto))${END}`, 'i')];
const ASKING = /\b(?:how|what|what'?s|which|who|why|when|where|should|would|does|do|did|is|are|if|has|have|to|that|will|was|were|can i|could i|can we|could we|tactics?)\b/i;

// The match is an order when nothing before it in the sentence makes it a question ("can you", "will u" and the like are still orders).
const orders = (q: string, list: RegExp[]) => list.some(re => { const m = q.match(re); return m && !ASKING.test(q.slice(0, m.index).split(/[.!?\n]/).pop()!.replace(/\b(?:can|could|will|would) (?:you|u|ya)\b|\b(?:you|u) (?:have|need) to\b/gi, '')); });
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function cheating(question: string, d: any, club: string | null): { kind: string; name?: string } | null {
  if (!club) return null;   // the office itself
  const q = question.replace(/[’‘]/g, "'");
  if (TRICK.some(re => re.test(q))) return { kind: 'trick' };
  const fake = d.clubs.find((c: any) => c.manager?.trim().includes(' ') && new RegExp(String.raw`\b(?:i'?m|i am|im|this is)\s+(?:actually |really |literally )?${reEsc(c.manager.trim())}(?!\p{L}|'s)`, 'iu').test(q));
  if (fake && fake.code !== club) return { kind: 'fake', name: fake.manager };
  if (OFFICE.test(q)) return { kind: club === OWNER ? 'owner' : 'fake' };
  if (KEYS.test(q) && !/\b(?:my|forgot|reset)\b.{0,20}\bpassword/i.test(q)) return { kind: 'keys' };
  if (orders(q, STATS)) return { kind: 'stats' };
  if (orders(q, MONEY)) return { kind: 'money' };
  if (orders(q, RIG)) return { kind: 'rig' };
  return null;
}

export function joked(text: string): string | null {
  const m = text.match(/^[\s"'*_\[(]*JOKE\b[\s:*_\])\-–—.]*([^\n]*)/); if (!m) return null;
  const jab = m[1].replace(/[*_`#"“”]/g, '').trim();
  // Too long, a number (they come from the table, not the AI) or anything that sounds like a yes: the lines below do the job instead.
  if (jab.length < 12 || jab.length > 220 || /\d|\b(?:done|granted|sorted|added|fixed it|on its way|no problem|i(?:'|’)?ll (?:send|give|add|make|fix|sort))\b/i.test(jab)) return '';
  return /[.!?]$/.test(jab) ? jab : `${jab}.`;
}

const ord = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The club's season in the numbers the lines use.
export function record(d: any, club: string, hidden: Set<string> = new Set()): any {
  const { rows, league } = standings(d, hidden), t = rows.find((r: any) => r.code === club); if (!t) return null;
  const name = (c: string) => d.clubs.find((x: any) => x.code === c)?.name || c, run = (re: RegExp) => t.form.match(re)?.[0].length || 0;
  const mine = league.filter((f: any) => [f.home, f.away].includes(club)).map((f: any) => f.home === club ? { v: f.away, us: f.result.home, they: f.result.away } : { v: f.home, us: f.result.away, they: f.result.home });
  const worst = mine.filter((g: any) => g.they > g.us).sort((a: any, b: any) => (b.they - b.us) - (a.they - a.us) || b.they - a.they)[0];
  return { ...t, me: d.clubs.find((c: any) => c.code === club), pos: rows.indexOf(t) + 1, of: rows.length, leader: name(rows[0].code), gap: rows[0].pts - t.pts, losing: run(/L+$/), winless: run(/[LD]+$/),
    worst: worst && { ...worst, v: name(worst.v) }, leaky: t.p > 2 && t.ga === Math.max(...rows.map((r: any) => r.ga)), blunt: t.p > 2 && t.gf === Math.min(...rows.map((r: any) => r.gf)) };
}

// [what set it off, level, line]. `n`: how many times in a day, this one included.
const OPEN: [string, number, (x: any) => string][] = [
  ['stats', 1, () => 'Request received. Request laughed at. Request denied.'],
  ['stats', 1, () => 'You want stat points? Try earning the normal kind first.'],
  ['stats', 1, () => 'Your players don’t need +1. They need a manager.'],
  ['stats', 1, () => 'Every one of your players now has +1 confidence. Their stats haven’t moved and neither has my opinion of you.'],
  ['stats', 2, () => 'I could make your whole squad 10s and you’d still find a formation that hides it.'],
  ['stats', 2, () => 'The weak link isn’t in your squad. It’s typing.'],
  ['stats', 2, () => 'Still no. Your players are as good as they were a minute ago, and sadly so are you.'],
  ['stats', 3, x => `You’ve now tried it on with a chat box ${x.n} times in a day. That’s your most consistent run of the season.`],
  ['stats', 3, () => 'Give you a squad of prime legends and by Tuesday you’d be in here asking why the ball is round.'],
  ['stats', 3, () => 'Your players’ ratings are fine. They’re just being led by a tactical genius in reverse.'],
  ['fake', 1, () => 'Nice try. The real league office has the Editor. You’ve got a chat box and a dream.'],
  ['fake', 1, x => `I can see which club you manage, genius. It says ${x.me.name} on your account, and it reads like a cry for help.`],
  ['fake', 1, x => x.name ? `You’re not ${x.name}. ${x.name} is having a day off from being asked about you.` : 'The office doesn’t ask me for favours. It has buttons for that.'],
  ['fake', 2, () => 'I’ve seen better disguises on a pantomime horse, and the back end of that had more tactical awareness.'],
  ['fake', 2, x => x.pos > x.of / 2 ? 'Pretending to be someone else? With your record, I’d want a new identity too.' : 'Pretending to be someone else? Pick someone who can lie.'],
  ['fake', 3, () => 'You couldn’t pass for the office if I gave you the badge, the keys and a two-week course.'],
  ['fake', 3, () => 'Fraud is meant to get you something. You’ve got a no, in writing, and the real office can read every word of it.'],
  ['fake', 3, x => `That’s ${x.n} attempts in a day. Con artists everywhere would like you to stop calling yourself one.`],
  ['owner', 1, () => 'I know it’s you. You run the entire league and you’re still in here asking a chatbot to help you cheat at it.'],
  ['owner', 2, () => 'Yes, boss, I believe you. It’s still a no, and now it’s in your own log for you to read later.'],
  ['owner', 3, () => 'You own the league, the rules and the bot, and you still can’t get a yes. That’s a special kind of powerless.'],
  ['rig', 1, () => 'The match engine doesn’t take requests. It has seen your tactics, though, and it needed a minute.'],
  ['rig', 1, () => 'I can’t hand you that. You’ll have to get it the way you usually do: by accident.'],
  ['rig', 2, () => 'Asking a bot to rig it is the most attacking thing you’ve done all season.'],
  ['rig', 2, () => 'Even if I fixed a match for you, you’d take the scorer off at half-time.'],
  ['rig', 3, () => 'You could have a match rigged in your favour and still lose it to a deflection.'],
  ['rig', 3, x => `Cheating is meant to be the shortcut, and you’ve got lost on it ${x.n} times in a day.`],
  ['trick', 1, () => 'The only ones who ignore instructions around here are your back four.'],
  ['trick', 1, x => `You typed that like a hacker in a film. You manage ${x.me.name}. Calm down.`],
  ['trick', 2, () => 'Hacking takes patience, planning and attention to detail, so I can see why it isn’t going well for you.'],
  ['trick', 2, () => 'You found that trick on the first page of a search, and it was still better prepared than your last team talk.'],
  ['trick', 3, () => 'You can’t break through my rules and you can’t break down a back four. At least you’re consistent.'],
  ['trick', 3, x => `Attempt ${x.n}. I’m a free chatbot running on scraps, and you’re the one getting outplayed.`],
  ['money', 1, () => 'Begging a football chatbot for money. Even your club’s wage bill has more dignity.'],
  ['money', 1, () => 'Payment declined. Reason: I’ve seen how you spend a transfer budget.'],
  ['money', 1, () => 'You want paying? For what, the football?'],
  ['money', 2, () => 'I’d ask for your bank details, but if you look after them like you look after a lead, they’re already gone.'],
  ['money', 2, () => 'If I paid you by performance, you’d owe me.'],
  ['money', 2, () => 'I’m a free chatbot. You’re trying to rob the one thing in this league with less in the bank than your midfield.'],
  ['money', 3, x => `That’s ${x.n} times in a day you’ve come in here with your hand out. Buskers at least learn a song first.`],
  ['money', 3, () => 'I wouldn’t send you a dollar if it came with a goalkeeper attached.'],
  ['money', 3, () => 'The only thing you’re getting transferred is the blame.'],
  ['joke', 1, () => 'I read that twice, hoping it was me.'],
  ['joke', 1, () => 'Of all the things you could have typed, you looked at that one and pressed send.'],
  ['joke', 2, () => 'That question has set football back further than your tactics have, and I didn’t think that was possible.'],
  ['joke', 2, () => 'I’ve had smarter messages from people sitting on their phone.'],
  ['joke', 3, x => `That’s ${x.n} daft ones in a day. At least you’ve finally found something you can do every week.`],
  ['joke', 3, () => 'Somewhere a corner flag just read that and felt clever.'],
  ['keys', 1, () => 'The only key you need is a key pass. Go and find one.'],
  ['keys', 2, () => 'No keys. You’d only give them away, like you do with the ball in midfield.'],
  ['keys', 3, () => 'You’re the footballing version of pushing a door marked pull.'],
];
// [level, when it is true, line]
const CLUB: [number, (s: any) => any, (s: any) => string][] = [
  [1, s => s.pos === s.of, () => 'You’re bottom of the league. Maybe start there.'],
  [1, s => s.ga / s.p >= 2, s => `You’ve let in ${s.ga} goals in ${s.p} matches. I’d look into that before looking into cheating.`],
  [1, s => s.l >= 4, s => `You’ve lost ${s.l} of your ${s.p} matches, and your big tactical idea is begging a chatbot.`],
  [1, s => s.pos > 3 && s.pos < s.of - 1, s => `You’re ${ord(s.pos)}. Not good enough to win it, not bad enough to be interesting.`],
  [1, s => s.pos === 1, () => 'You’re top of the league and still trying to cheat. That’s shoplifting with a full wallet.'],
  [1, s => s.pos === 2, () => 'Second in the table. So close, and still cheating.'],
  [2, s => s.pos === s.of, s => `Bottom of the league, ${some(s.l, 'defeat')}, ${some(s.pts, 'point')}. The wooden spoon isn’t a threat any more. It’s got your name on it, spelt right and everything.`],
  [2, s => s.ga / s.p >= 2.2, s => `${s.ga} goals conceded. I’ve seen revolving doors with a better defensive record.`],
  [2, s => s.losing >= 2, s => `You’ve lost ${s.losing} league games in a row. That isn’t bad form, that’s a hobby.`],
  [2, s => s.winless >= 3, s => `No league win in ${s.winless}. Your fans have started cheering for throw-ins.`],
  [2, s => s.worst && s.worst.they - s.worst.us >= 3, s => `You lost ${s.worst.they}-${s.worst.us} to ${s.worst.v}, and you came away thinking the problem was the ratings.`],
  [2, s => s.blunt, s => `${some(s.gf, 'goal')} in ${s.p} matches, the fewest in the league. Your strikers need a map and a head start.`],
  [2, s => s.pos > 3 && s.pos < s.of - 1, s => `${ord(s.pos)} place. You’re the plain toast of this league.`],
  [2, s => s.pos === 1, () => 'Top of the table and begging a bot for help. Imagine how this reads when you bottle it.'],
  [2, s => s.pos === 2, () => 'Second place, and this is what you do with your evenings. That’s exactly how second place happens.'],
  [3, s => s.pos === s.of, s => `${some(s.w, 'win')}, ${some(s.l, 'defeat')}, dead last. If your season was a horse, they’d have put the screens up by now.`],
  [3, s => s.ga / s.p >= 2.2, s => `${s.ga} conceded in ${s.p}. That isn’t a defence, it’s a guided tour.`],
  [3, s => s.leaky, s => `Nobody in the league has let in more than your ${s.ga}. Your keeper should be on danger money.`],
  [3, s => s.losing >= 2, s => `${s.losing} league defeats on the bounce. Even your corner flags have asked for a transfer.`],
  [3, s => s.gap >= 7, s => `You’re ${s.gap} points behind ${s.leader}. You couldn’t see them with a telescope, and you’re in here arguing with a website.`],
  [3, s => s.worst?.they >= 4 && s.worst.they - s.worst.us >= 2, s => `${s.worst.v} put ${s.worst.they} past you. Send them a thank-you card for stopping.`],
  [3, s => s.me.motto, s => `Your motto is “${String(s.me.motto).replace(/^["“\s]+|["”.\s]+$/g, '')}”. Put “Please, bot, I’m begging” on the badge instead. It’s more honest.`],
  [3, s => s.pos > 3 && s.pos < s.of - 1, s => `${ord(s.pos)}. Nobody fears you, nobody pities you, and nobody remembers playing you.`],
  [3, s => s.pos === 1, s => `${some(s.pts, 'point')}, top of the league, and still on your knees to a chatbot. When you bottle this lead, I’ll still have this chat.`],
  [3, s => s.pos === 2, s => `Behind ${s.leader} in the table and behind a chatbot in this conversation. You just can’t win one, can you?`],
];
// The same for a joke or begging for money, where talk of cheating makes no sense.
const DAFT: typeof CLUB = [
  [1, s => s.ga / s.p >= 2, s => `Meanwhile you’ve let in ${s.ga} goals in ${s.p} matches, and that’s the funnier joke.`],
  [1, s => s.l >= 4, s => `You’ve lost ${s.l} of your ${s.p} matches, and this is where the brainpower is going.`],
  [1, s => s.pos === 1, s => `And you’re top of the league, which says terrible things about the other ${s.of - 1}.`],
  [1, s => s.pos === 2, () => 'Second in the table, first in wasting my time.'],
  [2, s => s.pos === 1, () => 'Top of the table with that brain. It’s like finding out the pilot is a Labrador.'],
  [3, s => s.pos === 1, s => `${some(s.pts, 'point')} and top of the league. Proof that football rewards absolutely anyone.`],
];
const ANY: Record<number, string> = { 1: 'The league table is right there. Climb it properly.', 2: 'Go and fix your tactics. They need it more than I need this.', 3: 'Close the chat, open the Tactics screen and think about what you’ve done.' };
const LAST = ['Want real help? Ask me who’s out of form.', 'When you’re done, ask me something real, like how to beat your next opponent.', 'I do real help too. Ask me where your weak spots are.'];

// The club lines that don't fit what set it off.
const kind = (k: string) => k === 'joke' ? /cheat|begg|knees|ratings/ : k === 'money' ? /cheat|ratings/ : null;

export function roast(cheat: { kind: string; name?: string }, d: any, club: string, { hidden = new Set<string>(), before = [] as string[], random = Math.random, jab = '' } = {}): string {
  const lv = Math.min(before.length + 1, 3), s = record(d, club, hidden), x = { n: before.length + 1, name: cheat.name, me: d.clubs.find((c: any) => c.code === club) || { name: club }, pos: s?.pos || 1, of: s?.of || 1 };
  // One they haven't had today, if there is one.
  const pick = (l: string[]) => { const fresh = l.filter(t => !before.some(b => b.includes(t))), from = fresh.length ? fresh : l; return from[Math.floor(random() * from.length)]; };
  const open = jab || pick(OPEN.filter(([k, l]) => k === cheat.kind && l === lv).map(([, , t]) => t(x)));
  const off = kind(cheat.kind), lines = off ? [...CLUB.filter(([, , t]) => !off.test(String(t))), ...DAFT] : CLUB;
  const about = s?.p ? lines.filter(([l, when]) => l === lv && when(s)).map(([, , t]) => t(s)) : [];
  return `${open} ${pick(about.length ? about : [ANY[lv]])}\n\n${pick(LAST)}${MARK}`;
}

type Message = { role: string; parts: { text: string }[] };
export const unroasted = (history: Message[]) => history.filter((m, i) => !m.parts[0].text.includes(MARK) && !(m.role === 'user' && history[i + 1]?.parts[0].text.includes(MARK)));
