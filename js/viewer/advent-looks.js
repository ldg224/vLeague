// S-53 Advent look items in the match video: the rows of advent_look_clubs (0107) as which side of this match has each one.
//   lookSides([{ item, clubs }], { home, away }) -> { hats: { home, away } | null, festive: { home, away } | null }
export function lookSides(rows, FX) {
  const of = item => { const cl = rows.find(r => r.item === item)?.clubs || []; return cl.includes(FX.home) || cl.includes(FX.away) ? { home: cl.includes(FX.home), away: cl.includes(FX.away) } : null; };
  return { hats: of('santa_hats'), festive: of('goal_graphic') };
}
