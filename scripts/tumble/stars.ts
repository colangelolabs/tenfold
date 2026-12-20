/**
 * What a stage's deals allow, to keep its star thresholds reachable. A development
 * script's helper: never imported by `src/`.
 */
import { type Stage, stageConfig } from '../../src/engine/tumble-stages.ts';
import { dealtNumbers } from '../../src/engine/tumble.ts';

/**
 * The fewest discs that can make a stage's goal. A merge keeps the total worth of discs (a number n is worth 2^n),
 * so the discs in the jar and the ones dealt must be worth `count` times 2^n before the goal can be made.
 */
export function fewestDrops(stage: Stage): number {
  const need = stage.goal.count * 2 ** stage.goal.n;
  let worth = stage.start.reduce((total, d) => total + 2 ** d.n, 0);
  const dealt = dealtNumbers(stage.seed, stageConfig(stage), stage.budget);
  for (const [i, n] of dealt.entries()) {
    worth += 2 ** n;
    if (worth >= need) return i + 1;
  }
  return stage.budget + 1;
}
