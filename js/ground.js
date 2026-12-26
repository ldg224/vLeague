// Where a match is played (S-55). A Summer Cup semi-final or Final is at a neutral ground; every other match is at the home club's.
//   isNeutral(fx)            -> true for a cup knockout (a fixture with a cup and a stage)
//   groundOf(fx, stadiumOf)  -> the ground's name, or '' when the home club has none on file; stadiumOf(code) -> that club's ground
export const NEUTRAL_GROUND = 'vLeague Stadium';
export const isNeutral = fx => Boolean(fx?.cup && fx?.stage);
export const groundOf = (fx, stadiumOf) => (isNeutral(fx) ? NEUTRAL_GROUND : (fx?.home && stadiumOf(fx.home)) || '');
