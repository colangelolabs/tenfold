import { describe, expect, it } from 'vitest';
import { createRng } from '../src/engine/rng.ts';
import { CONFIG } from '../src/config.ts';
import { RULES } from '../src/engine/rules.ts';
import { MAX_HINT, type Stage, STAGES, startStage, TRICK_SHOTS } from '../src/engine/tumble-stages.ts';
import { canDrop, dropDisc, stepTumble, throwDisc, throwPath, type TumbleState } from '../src/engine/tumble.ts';
import { fullPullPx } from '../src/tumble-aim.ts';
import { play as playDropper, random, simple } from '../scripts/tumble/players.ts';
import { bandOf, firstContact, keyIndex, playThrows, SOLUTIONS, type ShotThrow, windowOf, windowWins } from '../scripts/tumble/shots.ts';

const JAR = RULES.tumble;
/** The widest phone the finger room is promised on, and the narrowest. */
const PHONE = 360;
/** The least a finger may stray, in px, from the key throw's direction or speed and still win. */
const MIN_FINGER_PX = 12;
/** The phone's height. */
const PHONE_HEIGHT = 740;
/**
 * Where a stage's jar sits on a 360 by 740 phone, as the view draws it: the jar's box is as tall as the screen less 290 px (350 with a hint line under the
 * rules) and 100 by 176 in proportion (`.jar` in `style.css`), the view keeps 6 px around the jar and 30 jar units of room above it (`resize` in
 * `src/tumble-view.ts`), and the jar is centred. Returns the jar's left edge in px and px per jar unit.
 */
function phoneJar(stage: Stage): { readonly left: number; readonly unit: number } {
  const height = PHONE_HEIGHT - (stage.hint === undefined ? 290 : 350);
  const width = (height * 100) / 176;
  const unit = Math.min((width - 12) / stage.width, (height - 12) / (JAR.jarHeight + CONFIG.tumble.zoneHeight));
  return { left: (PHONE - stage.width * unit) / 2, unit };
}
/** How close to the screen's edge a finger may end. */
const MIN_EDGE_PX = 20;
/** Attempts a dropper gets at each trick shot. */
const DROPS = 200;

const shot = (name: string): Stage => TRICK_SHOTS.find((s) => s.name === name) as Stage;
/** The throw of a trick shot's solution that decides it. */
const keyOf = (stage: Stage): ShotThrow => SOLUTIONS[stage.number][keyIndex(stage)];
/** How far a throw leans from level, in degrees, whichever way it goes. */
const slant = (degrees: number): number => Math.min(degrees, 180 - degrees);
/** A throw's band: nearly level, slanted or steep. */
const bandOfThrow = (degrees: number): 'flat' | 'slanted' | 'steep' => (slant(degrees) < 25 ? 'flat' : slant(degrees) <= 45 ? 'slanted' : 'steep');

describe('the nine trick shots together', () => {
  it('ask for throws to the right in at least three and to the left in at least three', () => {
    const rightward = TRICK_SHOTS.filter((s) => Math.cos((keyOf(s)[1] * Math.PI) / 180) > 0);
    const leftward = TRICK_SHOTS.filter((s) => Math.cos((keyOf(s)[1] * Math.PI) / 180) < 0);
    expect(rightward.length).toBeGreaterThanOrEqual(3);
    expect(leftward.length).toBeGreaterThanOrEqual(3);
    expect(rightward.length + leftward.length).toBe(TRICK_SHOTS.length);
  });

  it('spread their key throws over nearly level, slanted and steep, no more than three to a band', () => {
    const bands = new Map<string, string[]>();
    for (const s of TRICK_SHOTS) bands.set(bandOfThrow(keyOf(s)[1]), [...(bands.get(bandOfThrow(keyOf(s)[1])) ?? []), s.name as string]);
    expect([...bands.keys()].sort()).toEqual(['flat', 'slanted', 'steep']);
    for (const [band, names] of bands) expect([band, names.length <= 3]).toEqual([band, true]);
  });

  it('are all keyboard throws: each scripted direction is between 0 (right) and 180 (left) degrees, since the keys cannot aim upward', () => {
    for (const s of TRICK_SHOTS) for (const [, degrees] of SOLUTIONS[s.number]) expect([s.name, degrees >= 0 && degrees <= 180]).toEqual([s.name, true]);
  });

  it('bank off a side wall in Bank, where every winning throw of its window meets a wall before anything else', () => {
    const bank = shot('Bank');
    expect(firstContact(bank, SOLUTIONS[bank.number])).toBe('wall');
    const contacts = new Set(windowWins(bank).map((throwOf) => firstContact(bank, [throwOf])));
    expect([...contacts]).toEqual(['wall']);
  });

  it('knock a resting disc into its match in Knock: the thrown disc is still in the jar when the 5s have merged', () => {
    const knock = shot('Knock');
    const end = playThrows(startStage(knock), SOLUTIONS[knock.number]);
    expect(end.status).toBe('won');
    expect(end.discs.map((d) => d.n).sort()).toEqual([3, 6]);
    expect(knock.start.map((d) => d.n)).toEqual([5, 5]);
  });

  it('set off a chain of three merges in Chain with one throw', () => {
    const chain = shot('Chain');
    expect(SOLUTIONS[chain.number]).toHaveLength(1);
    expect(playThrows(startStage(chain), SOLUTIONS[chain.number]).longestChain).toBeGreaterThanOrEqual(3);
  });

  it('take two throws in Build, one more than any other shot', () => {
    expect(TRICK_SHOTS.filter((s) => SOLUTIONS[s.number].length > 1).map((s) => s.name)).toEqual(['Build']);
  });
});

describe('the trick shots', () => {
  it('are numbered from 1, named, each with obstacles, a budget of a few discs, a seed of its own among all the stages and stars in order', () => {
    expect(TRICK_SHOTS.map((s) => s.number)).toEqual(Array.from({ length: 9 }, (_, i) => i + 1));
    for (const stage of TRICK_SHOTS) {
      expect([stage.name, typeof stage.name === 'string' && stage.name.length > 0, (stage.obstacles?.length ?? 0) > 0, stage.budget >= SOLUTIONS[stage.number].length + 1 && stage.budget <= 5]).toEqual([stage.name, true, true, true]);
      expect([stage.name, 1 <= stage.stars[0] && stage.stars[0] < stage.stars[1] && stage.stars[1] === stage.budget - SOLUTIONS[stage.number].length]).toEqual([stage.name, true]);
    }
    expect(new Set(TRICK_SHOTS.map((s) => s.name)).size).toBe(TRICK_SHOTS.length);
    expect(new Set([...STAGES, ...TRICK_SHOTS].map((s) => s.seed)).size).toBe(STAGES.length + TRICK_SHOTS.length);
  });

  it('start with the first two open, a rules value', () => {
    expect(RULES.tumble.openTrickShots).toBe(2);
  });

  it('keep their hints to a line, on the first trick shot at least', () => {
    expect(TRICK_SHOTS[0].hint).toBeDefined();
    for (const stage of [...STAGES, ...TRICK_SHOTS]) expect([stage.number, (stage.hint ?? '').length <= MAX_HINT]).toEqual([stage.number, true]);
  });

  it('each have a scripted solution that wins with every throw as written and leaves the discs for three stars', () => {
    for (const stage of TRICK_SHOTS) {
      const state = playThrows(startStage(stage), SOLUTIONS[stage.number]);
      expect([stage.name, state.status]).toEqual([stage.name, 'won']);
      expect([stage.name, stage.budget - state.drops >= stage.stars[1]]).toEqual([stage.name, true]);
    }
  });

  it('are not won by a straight drop from any spot of a coarse grid, or by a throw straight along the top', () => {
    for (const stage of TRICK_SHOTS) {
      const wins: number[] = [];
      for (let x = 6; x <= 94; x += 4) if (playThrows(startStage(stage), [[x, 90, 0]]).status === 'won') wins.push(x);
      expect([stage.name, wins]).toEqual([stage.name, []]);
      expect([stage.name, playThrows(startStage(stage), [[50, 0, 100]]).status === 'won']).toEqual([stage.name, false]);
    }
  });

  it('are won by at most one in a hundred attempts of the random dropper and of the simple dropper', () => {
    for (const stage of TRICK_SHOTS) {
      for (const [who, dropper] of [['random', random], ['simple', simple(3)]] as const) {
        let wins = 0;
        for (let k = 0; k < DROPS; k++) if (playDropper(startStage(stage), dropper, 7000 + k * 7919).state.status === 'won') wins += 1;
        expect([stage.name, who, wins <= DROPS / 100]).toEqual([stage.name, who, true]);
      }
    }
  }, 30_000);

  it('have a narrow window: 2 to 8% of the grid of directions and speeds wins, and the key throw and its neighbours all win', () => {
    for (const stage of TRICK_SHOTS) {
      const { share, neighbours, of } = windowOf(stage);
      expect([stage.name, share >= 0.02 && share <= 0.08]).toEqual([stage.name, true]);
      expect([stage.name, neighbours]).toEqual([stage.name, of]);
    }
  }, 30_000);

  it(`leave a finger ${MIN_FINGER_PX} px either way of the key throw's direction and of its speed on a ${PHONE} px screen`, () => {
    const short: string[] = [];
    for (const stage of TRICK_SHOTS) {
      const band = bandOf(stage, fullPullPx(PHONE));
      if (band.fingerDegrees < MIN_FINGER_PX || band.fingerSpeed < MIN_FINGER_PX) short.push(`${stage.name}: ${band.fingerDegrees.toFixed(1)} px of direction, ${band.fingerSpeed.toFixed(1)} px of speed`);
    }
    expect(short).toEqual([]);
  }, 30_000);

  it('let go of every throw inside the jar, at a power a pull can make, with the finger ending on a 360 px screen', () => {
    for (const stage of TRICK_SHOTS) {
      for (const [x, degrees, speed] of SOLUTIONS[stage.number]) {
        expect([stage.name, x >= 0 && x <= stage.width, speed > 0 && speed <= JAR.throwMaxSpeed]).toEqual([stage.name, true, true]);
        const { left, unit } = phoneJar(stage);
        const pointerX = left + x * unit + Math.cos((degrees * Math.PI) / 180) * (speed / JAR.throwMaxSpeed) * fullPullPx(PHONE);
        expect([stage.name, pointerX >= MIN_EDGE_PX && pointerX <= PHONE - MIN_EDGE_PX]).toEqual([stage.name, true]);
      }
    }
  });

  it('follow the preview: the disc of the key throw goes where the dotted line says until it first meets another disc', () => {
    for (const stage of TRICK_SHOTS) {
      const throws = SOLUTIONS[stage.number];
      const key = throws[throws.length - 1];
      const before: TumbleState = playThrows(startStage(stage), throws.slice(0, -1));
      const [x, degrees, speed] = key as ShotThrow;
      const radians = (degrees * Math.PI) / 180;
      const marks = throwPath(before, x, Math.cos(radians) * speed, Math.sin(radians) * speed);
      let run = throwDisc(before, x, Math.cos(radians) * speed, Math.sin(radians) * speed);
      let compared = 0;
      for (let i = 1; i < marks.length; i++) {
        let met = false;
        for (let k = 0; k < JAR.previewEvery; k++) {
          run = stepTumble(run).state;
          const flying = run.discs[run.discs.length - 1];
          if (run.discs.slice(0, -1).some((d) => Math.hypot(d.x - flying.x, d.y - flying.y) < d.r + flying.r + 1.5)) met = true;
        }
        if (met) break;
        const flying = run.discs[run.discs.length - 1];
        expect([stage.name, i, Math.round(flying.x * 1e6), Math.round(flying.y * 1e6)]).toEqual([stage.name, i, Math.round(marks[i].x * 1e6), Math.round(marks[i].y * 1e6)]);
        compared += 1;
      }
      expect([stage.name, compared > 2]).toEqual([stage.name, true]);
    }
  });

  it('give the same run for the same throws', () => {
    for (const stage of TRICK_SHOTS) expect(playThrows(startStage(stage), SOLUTIONS[stage.number])).toEqual(playThrows(startStage(stage), SOLUTIONS[stage.number]));
  });

  it('keep every disc inside the jar and under the speed limit whatever is thrown', () => {
    const faults: string[] = [];
    for (const stage of TRICK_SHOTS) {
      const rng = createRng(stage.seed);
      let state = startStage(stage);
      for (let i = 0; i < 40_000 && state.status === 'playing'; i++) {
        if (canDrop(state)) state = rng.next() < 0.2 ? dropDisc(state, rng.next() * stage.width) : throwDisc(state, rng.next() * stage.width, (rng.next() - 0.5) * 2 * JAR.throwMaxSpeed, (rng.next() - 0.5) * 2 * JAR.throwMaxSpeed);
        state = stepTumble(state).state;
        for (const d of state.discs) {
          const inside = d.x >= d.r - 1e-6 && d.x <= stage.width - d.r + 1e-6 && d.y <= JAR.jarHeight - d.r + 1e-6 && d.y >= JAR.ceilingY + d.r - 1e-6;
          if (!inside || ![d.x, d.y, d.vx, d.vy, d.angle].every(Number.isFinite) || Math.hypot(d.vx, d.vy) > JAR.maxSpeed + 1e-6) faults.push(`${stage.name} step ${state.steps}: disc ${d.id} at ${d.x}, ${d.y}`);
        }
        if (faults.length > 3) break;
      }
      if (state.status === 'playing') faults.push(`${stage.name}: no verdict`);
    }
    expect(faults).toEqual([]);
  });
});
