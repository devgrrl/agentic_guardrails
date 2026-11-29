/**
 * What a spin would cost at a given line count and multiplier.
 *
 * The engine owns this rule and enforces it — `setBet` and `setLines` both
 * reject a stake the balance cannot cover, and `GameState.bet` is always the
 * authoritative price of the next spin. This exists only so the two
 * selectors can price the options they are *offering*, which is the one
 * figure the engine has no reason to publish: what a bet would cost if the
 * player chose it.
 *
 * It lives here rather than inside either selector so the formula appears
 * once. Both of them previously priced a spin at spinCost x multiplier,
 * which is right on a single-line machine and wrong by a factor of five on
 * the extended one.
 */
export const stakeFor = (spinCost: number, linesPlayed: number, multiplier: number): number =>
  spinCost * linesPlayed * multiplier
