import { describe, expect, it } from 'vitest';
import { createRng } from '../src/engine/rng.ts';
import { CONFIG } from '../src/config.ts';
import { RULES } from '../src/engine/rules.ts';
import { MAX_HINT, type Stage, STAGES, startStage, TRICK_SHOTS } from '../src/engine/tumble-stages.ts';
import { canDrop, dropDisc, stepTumble, throwDisc, throwPath, type TumbleState } from '../src/engine/tumble.ts';
import { fullPullPx, powerKeyAim, startKeyAim, turnKeyAim } from '../src/tumble-aim.ts';
import { play as playDropper, random, simple } from '../scripts/tumble/players.ts';
import { bandOf, contactTrace, dropWins, firstContact, keyIndex, keyWins, kindOf, playThrows, SOLUTIONS, type ShotThrow, windowOf, windowWins } from '../scripts/tumble/shots.ts';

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
/** Which way a shot's key throw goes. */
const sideOf = (stage: Stage): 'left' | 'right' => (Math.cos((keyOf(stage)[1] * Math.PI) / 180) < 0 ? 'left' : 'right');
/** What the key throw touches, in order, by kind and with repeats of a kind joined: `wall>floor>merge`. */
const sequenceOf = (stage: Stage): string => {
  const kinds = contactTrace(stage, SOLUTIONS[stage.number]).map(kindOf);
  return kinds.filter((kind, i) => kind !== kinds[i - 1]).join('>');
};
/** The largest share of the grid of directions and speeds that may win a trick shot. Thread and Needle, thrown nearly direct from a corner, get about twice the banks' window, because 12 px of finger room on a nearly direct throw cannot be had in a narrower one. */
const MAX_WINDOW = 0.15;

describe('the six trick shots together', () => {
  it('ask for throws to the right in at least three and to the left in at least three', () => {
    expect(TRICK_SHOTS.filter((s) => sideOf(s) === 'right').length).toBeGreaterThanOrEqual(3);
    expect(TRICK_SHOTS.filter((s) => sideOf(s) === 'left').length).toBeGreaterThanOrEqual(3);
  });

  it('open with a bounce off a side wall in no more than three', () => {
    expect(TRICK_SHOTS.filter((s) => firstContact(s, SOLUTIONS[s.number]) === 'wall').map((s) => s.name)).toEqual(['Slope', 'Tray', 'Bank']);
  });

  it('have no two shots that share a side and a contact sequence', () => {
    const seen = new Map<string, string>();
    for (const s of TRICK_SHOTS) {
      const key = `${sideOf(s)} ${sequenceOf(s)}`;
      expect([s.name, seen.get(key)]).toEqual([s.name, undefined]);
      seen.set(key, s.name as string);
    }
  });

  it('are all keyboard throws: each scripted direction is between 0 (right) and 180 (left) degrees, and the aim the keys reach nearest it, at their coarse steps and at their fine ones, wins', () => {
    const AIM = CONFIG.tumble.aim;
    for (const s of TRICK_SHOTS) {
      const [, degrees, speed] = keyOf(s);
      expect([s.name, degrees >= 0 && degrees <= 180]).toEqual([s.name, true]);
      for (const [turn, power] of [[AIM.keyTurnDegrees, AIM.keyPowerStep], [AIM.keyFineDegrees, AIM.keyFinePowerStep]] as const) {
        let aim = startKeyAim();
        aim = turnKeyAim(aim, Math.round((degrees - aim.degrees) / turn), turn === AIM.keyFineDegrees);
        aim = powerKeyAim(aim, Math.round((speed / JAR.throwMaxSpeed - aim.power) / power), power === AIM.keyFinePowerStep);
        expect([s.name, turn, keyWins(s, aim.degrees, aim.power * JAR.throwMaxSpeed)]).toEqual([s.name, turn, true]);
      }
    }
  }, 30_000);

  it('bank off a side wall in Slope, Tray and Bank, where every winning throw of the key throw\'s window meets a wall before anything else', () => {
    for (const name of ['Slope', 'Tray', 'Bank']) {
      const bank = shot(name);
      expect([name, firstContact(bank, SOLUTIONS[bank.number])]).toEqual([name, 'wall']);
    }
    const bank = shot('Bank');
    expect([...new Set(windowWins(bank).map((throwOf) => firstContact(bank, [throwOf])))]).toEqual(['wall']);
  });

  it.each(['Thread', 'Needle'])('thread a throw in %s: a hard, steep throw from the far corner bounces off the floor under the end of the roof and drops onto the 4, and without the roof a straight drop wins', (name) => {
    const stage = shot(name);
    const trace = contactTrace(stage, SOLUTIONS[stage.number]);
    expect(trace.filter((label) => !/^(floor|disc-\d+|merge)$/.test(label))).toEqual([]);
    expect(trace[0]).toBe('floor');
    expect(keyOf(stage)[2] / JAR.throwMaxSpeed).toBeGreaterThan(0.8);
    const open: Stage = { ...stage, obstacles: [] };
    expect(dropWins(open).length).toBeGreaterThan(0);
  }, 30_000);

  it('turn a throw off a plate in Deflector: the plate is what the throw meets first, and without it the same throw loses', () => {
    const deflector = shot('Deflector');
    const plate = (deflector.obstacles ?? []).length - 1;
    expect(contactTrace(deflector, SOLUTIONS[deflector.number])[0]).toBe(`shelf-${plate}`);
    const without: Stage = { ...deflector, obstacles: (deflector.obstacles ?? []).filter((_, i) => i !== plate) };
    expect(playThrows(startStage(without), SOLUTIONS[deflector.number]).status).not.toBe('won');
  });
});

describe('the trick shots', () => {
  it('are numbered from 1, named, each with obstacles, a budget of a few discs, a seed of its own among all the stages and stars in order', () => {
    expect(TRICK_SHOTS.map((s) => s.number)).toEqual(Array.from({ length: 6 }, (_, i) => i + 1));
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

  it('are not won by a straight drop from any x, scanned every 0.05 units and every 0.005 wherever neighbouring drops end differently, or by a throw straight along the top', () => {
    for (const stage of TRICK_SHOTS) {
      expect([stage.name, dropWins(stage)]).toEqual([stage.name, []]);
      expect([stage.name, playThrows(startStage(stage), [[50, 0, 100]]).status === 'won']).toEqual([stage.name, false]);
    }
  }, 60_000);

  it('are won by at most one in a hundred attempts of the random dropper and of the simple dropper', () => {
    for (const stage of TRICK_SHOTS) {
      for (const [who, dropper] of [['random', random], ['simple', simple(3)]] as const) {
        let wins = 0;
        for (let k = 0; k < DROPS; k++) if (playDropper(startStage(stage), dropper, 7000 + k * 7919).state.status === 'won') wins += 1;
        expect([stage.name, who, wins < DROPS / 100]).toEqual([stage.name, who, true]);
      }
    }
  }, 30_000);

  it(`have a narrow window: 2 to ${MAX_WINDOW * 100}% of the grid of directions and speeds wins, and the key throw and its neighbours all win`, () => {
    for (const stage of TRICK_SHOTS) {
      const { share, neighbours, of } = windowOf(stage);
      expect([stage.name, share >= 0.02 && share <= MAX_WINDOW]).toEqual([stage.name, true]);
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
