import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { RULES } from '../src/engine/rules.ts';
import { type Aim, aimThrow, cancelAim, fullPullPx, keyThrow, moveAim, ownsAim, powerKeyAim, startAim, startKeyAim, throwOf, turnKeyAim } from '../src/tumble-aim.ts';

const AIM = CONFIG.tumble.aim;
const MAX = RULES.tumble.throwMaxSpeed;
const FULL = fullPullPx(360);

/** An aim stretched from (0, 0) to (dx, dy). */
const stretched = (dx: number, dy: number): Aim => ({ pointerId: 1, press: { x: 0, y: -AIM.armPx }, pointer: { x: dx, y: dy }, anchor: { x: 0, y: 0 }, x: 10 });
const degreesOf = (vx: number, vy: number): number => (Math.atan2(vy, vx) * 180) / Math.PI;

describe('the full pull', () => {
  it('is a share of the screen width, kept between a floor and a ceiling', () => {
    expect(fullPullPx(360)).toBeCloseTo(216, 6);
    expect(fullPullPx(412)).toBeCloseTo(247.2, 6);
    expect(fullPullPx(200)).toBe(AIM.fullPullMinPx);
    expect(fullPullPx(1600)).toBe(AIM.fullPullMaxPx);
  });

  it('gives a thumb at least 12 pixels of room to a band of 4 degrees or of 20 speed units, on the narrowest phones we draw for', () => {
    for (const width of [360, 412]) {
      const pull = fullPullPx(width);
      const pixelsPerDegreeAt300 = (pull * (300 / MAX) * Math.PI) / 180;
      expect(4 * pixelsPerDegreeAt300, `${width} wide, 4 degrees`).toBeGreaterThanOrEqual(12);
      expect((20 / MAX) * pull, `${width} wide, 20 speed units`).toBeGreaterThanOrEqual(12);
    }
  });
});

describe('the pointer gesture', () => {
  it('places the disc under the pointer until it has slid far enough up or down to arm a throw', () => {
    let aim = startAim(null, 1, 100, 200, 30);
    expect([aim.x, aim.anchor]).toEqual([30, null]);
    aim = moveAim(aim, 1, 140, 200 + AIM.armPx - 1, 55);
    expect([aim.x, aim.anchor]).toEqual([55, null]);
    expect(aimThrow(aim, FULL)).toBeNull();
  });

  it('arms at the armPx slide, up or down, and holds the disc where the pointer was and the line from where the press was level', () => {
    for (const sign of [1, -1]) {
      let aim = startAim(null, 1, 100, 200, 30);
      aim = moveAim(aim, 1, 110, 200, 35);
      aim = moveAim(aim, 1, 112, 200 + sign * AIM.armPx, 36);
      expect(aim.anchor).toEqual({ x: 110, y: 200 });
      expect(aim.x).toBe(35);
      aim = moveAim(aim, 1, 300, 400, 90);
      expect(aim.x).toBe(35);
      expect(aim.anchor).toEqual({ x: 110, y: 200 });
    }
  });

  it('cancels when the pointer comes back within cancelPx of where the stretch began, and places again from there', () => {
    let aim = moveAim(startAim(null, 1, 100, 200, 30), 1, 100, 200 + AIM.armPx, 30);
    aim = moveAim(aim, 1, 160, 300, 60);
    expect(aim.anchor).not.toBeNull();
    aim = moveAim(aim, 1, 100 + AIM.cancelPx - 1, 200, 31);
    expect([aim.anchor, aim.x]).toEqual([null, 31]);
    expect(aimThrow(aim, FULL)).toBeNull();
    expect(moveAim(moveAim(startAim(null, 1, 100, 200, 30), 1, 100, 200 + AIM.armPx, 30), 1, 100 + AIM.cancelPx + 1, 200, 31).anchor).not.toBeNull();
  });

  it('throws toward the pointer, a longer pull being a harder throw up to the full pull', () => {
    const a = aimThrow(stretched(0, FULL / 2), FULL);
    expect([a?.power, a?.vx, a?.vy]).toEqual([0.5, 0, MAX / 2]);
    const b = aimThrow(stretched(-FULL, 0), FULL);
    expect(b?.vx).toBeCloseTo(-MAX, 6);
    expect(Math.abs(b?.vy ?? 1)).toBeCloseTo(0, 6);
    const c = aimThrow(stretched(3 * FULL, 4 * FULL), FULL);
    expect(c?.power).toBe(1);
    expect(Math.hypot(c?.vx ?? 0, c?.vy ?? 0)).toBeCloseTo(MAX, 6);
    expect(degreesOf(c?.vx ?? 0, c?.vy ?? 0)).toBeCloseTo((Math.atan2(4, 3) * 180) / Math.PI, 6);
  });

  it('takes the longer pull of a wider screen for the same throw', () => {
    const wide = fullPullPx(412);
    expect(aimThrow(stretched(0, FULL), wide)?.power).toBeCloseTo(FULL / wide, 6);
  });
});

describe('the pointer that owns an aim', () => {
  const FIRST = 7;
  const SECOND = 8;
  const MAX_PULL = fullPullPx(360);

  it('keeps a second finger that presses meanwhile from taking the aim over, so lifting the first throws from the first finger', () => {
    let aim = startAim(null, FIRST, 150, 300, 40);
    expect(startAim(aim, SECOND, 250, 600, 80)).toBe(aim);
    aim = moveAim(aim, FIRST, 150, 300 + AIM.armPx, 40);
    aim = moveAim(aim, SECOND, 250, 600, 80);
    aim = moveAim(aim, FIRST, 150 - 60, 300 + 90, 40);
    const thrown = aimThrow(aim, MAX_PULL);
    expect([aim.pointerId, aim.x]).toEqual([FIRST, 40]);
    expect(thrown?.vx).toBeLessThan(0);
    expect(Math.abs((thrown?.vx ?? 0) / (thrown?.vy ?? 1))).toBeCloseTo(60 / 90, 6);
  });

  it('is moved only by its own pointer, and a foreign move changes nothing', () => {
    const aim = startAim(null, FIRST, 100, 200, 30);
    const foreign = moveAim(aim, SECOND, 300, 500, 90);
    expect(foreign).toBe(aim);
    expect(foreign.anchor).toBeNull();
    expect(moveAim(aim, FIRST, 120, 200, 35).x).toBe(35);
  });

  it('is lifted, cancelled or lost only by its own pointer', () => {
    const aim = startAim(null, FIRST, 100, 200, 30);
    expect([ownsAim(aim, FIRST), ownsAim(aim, SECOND), ownsAim(null, FIRST)]).toEqual([true, false, false]);
    expect(cancelAim(aim, SECOND)).toBe(aim);
    expect(cancelAim(aim, FIRST)).toBeNull();
    expect(cancelAim(null, FIRST)).toBeNull();
  });

  it('is free for the next press once cancelled, as when the pointer loses its capture', () => {
    const aim = cancelAim(startAim(null, FIRST, 100, 200, 30), FIRST);
    const next = startAim(aim, SECOND, 250, 600, 80);
    expect([next.pointerId, next.x]).toEqual([SECOND, 80]);
  });
});

describe('the keys', () => {
  it('start straight down at a middle power, and turn a step at a time toward the left (more degrees) or the right', () => {
    const start = startKeyAim();
    expect([start.degrees, start.power]).toEqual([90, AIM.keyStartPower]);
    expect(turnKeyAim(start, 1, false).degrees).toBe(90 + AIM.keyTurnDegrees);
    expect(turnKeyAim(start, -1, false).degrees).toBe(90 - AIM.keyTurnDegrees);
    expect(turnKeyAim(start, 1, true).degrees).toBe(90 + AIM.keyFineDegrees);
    expect(turnKeyAim(turnKeyAim(start, 3, false), -3, false)).toEqual(start);
  });

  it('stop turning at straight right and straight left, and at the least and the most power', () => {
    let aim = startKeyAim();
    for (let i = 0; i < 200; i++) aim = turnKeyAim(aim, 1, false);
    expect(aim.degrees).toBe(180);
    for (let i = 0; i < 400; i++) aim = turnKeyAim(aim, -1, false);
    expect(aim.degrees).toBe(0);
    for (let i = 0; i < 100; i++) aim = powerKeyAim(aim, 1, false);
    expect(aim.power).toBe(1);
    for (let i = 0; i < 200; i++) aim = powerKeyAim(aim, -1, false);
    expect(aim.power).toBe(0.1);
    expect(RULES.tumble.throwMaxSpeed * aim.power).toBeGreaterThan(RULES.tumble.throwMinSpeed);
  });

  it('change power in coarse and fine steps', () => {
    const start = startKeyAim();
    expect(powerKeyAim(start, 1, false).power).toBeCloseTo(AIM.keyStartPower + AIM.keyPowerStep, 9);
    expect(powerKeyAim(start, -1, true).power).toBeCloseTo(AIM.keyStartPower - AIM.keyFinePowerStep, 9);
  });

  it('make the same throw as a pointer pull of the same direction and power', () => {
    for (let degrees = 0; degrees <= 180; degrees += 7.5) {
      for (const power of [0.1, 0.35, 0.6, 0.85, 1]) {
        const key = keyThrow({ degrees, power });
        const radians = (degrees * Math.PI) / 180;
        const pull = aimThrow(stretched(Math.cos(radians) * power * FULL, Math.sin(radians) * power * FULL), FULL);
        expect(pull?.vx, `${degrees} at ${power}`).toBeCloseTo(key.vx, 6);
        expect(pull?.vy, `${degrees} at ${power}`).toBeCloseTo(key.vy, 6);
        expect(pull?.power).toBeCloseTo(power, 9);
      }
    }
    expect(throwOf(90, 1)).toEqual({ vx: expect.closeTo(0, 9), vy: MAX, power: 1 });
  });

  it('reach every direction a trick shot asks for, in steps no wider than the band it allows', () => {
    expect(AIM.keyTurnDegrees).toBeLessThanOrEqual(4);
    expect(AIM.keyPowerStep * MAX).toBeLessThanOrEqual(20);
  });
});
