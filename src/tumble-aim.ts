/**
 * The gestures that place and throw a disc. A press places the held disc under the
 * pointer's x; sliding the pointer more than `armPx` up or down from where it was
 * pressed starts a throw: the disc stays where it was and the pointer stretches a
 * line from there, whose direction is the throw's direction and whose length, up to
 * the full pull, is its power. Bringing the pointer back within `cancelPx` of where
 * the stretch began returns to placing, and lifting while placing is a straight drop.
 * The keyboard sets the same two things, a direction and a power, by key presses.
 * Pointer positions are CSS pixels, so a thumb has the same room on every jar size.
 * An aim belongs to the pointer that pressed: a second finger or a palm that touches meanwhile is ignored, and so is the lift of a pointer that does not own the aim.
 */
import { CONFIG } from './config.ts';
import { RULES } from './engine/rules.ts';

const AIM = CONFIG.tumble.aim;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Aim {
  /** The pointer that owns this aim; events of any other pointer change nothing. */
  readonly pointerId: number;
  /** Where the pointer went down. */
  readonly press: Point;
  /** Where the pointer is now. */
  readonly pointer: Point;
  /** Where the stretch began, which holds the disc's x until the throw is cancelled; null while placing. */
  readonly anchor: Point | null;
  /** The jar x, in jar units, the disc hangs at: it follows the pointer while placing and holds from where the stretch began. */
  readonly x: number;
}

/** What a throw is: a velocity in jar units a second and the share of full power. */
export interface Throw {
  readonly vx: number;
  readonly vy: number;
  readonly power: number;
}

/** Whether the throw points toward the pointer (1) or away from it (-1). */
const PULL = 1;

/** The pull, in CSS pixels, that is full power on a screen `screenWidth` pixels wide. */
export const fullPullPx = (screenWidth: number): number => Math.min(AIM.fullPullMaxPx, Math.max(AIM.fullPullMinPx, AIM.fullPullShare * screenWidth));

/** Whether `aim` is live and belongs to `pointerId`. */
export const ownsAim = (aim: Aim | null, pointerId: number): aim is Aim => aim !== null && aim.pointerId === pointerId;

/** The aim after pointer `pointerId` goes down at (px, py), which is `jarX` in jar units across: a live aim stays as it is, whoever presses. */
export const startAim = (aim: Aim | null, pointerId: number, px: number, py: number, jarX: number): Aim =>
  aim ?? { pointerId, press: { x: px, y: py }, pointer: { x: px, y: py }, anchor: null, x: jarX };

/** The aim after pointer `pointerId` moves to (px, py), which is `jarX` in jar units across; a pointer that does not own the aim changes nothing. */
export function moveAim(aim: Aim, pointerId: number, px: number, py: number, jarX: number): Aim {
  if (aim.pointerId !== pointerId) return aim;
  const pointer = { x: px, y: py };
  if (aim.anchor === null) {
    const armed = Math.abs(py - aim.press.y) >= AIM.armPx;
    return armed ? { ...aim, pointer, anchor: { x: aim.pointer.x, y: aim.press.y } } : { ...aim, pointer, x: jarX };
  }
  const dx = px - aim.anchor.x;
  const dy = py - aim.anchor.y;
  return dx * dx + dy * dy < AIM.cancelPx * AIM.cancelPx ? { ...aim, pointer, anchor: null, x: jarX } : { ...aim, pointer };
}

/** The velocity of a throw `degrees` clockwise from straight right (90 is straight down) at `power` of full. */
export function throwOf(degrees: number, power: number): Throw {
  const radians = (degrees * Math.PI) / 180;
  const speed = power * RULES.tumble.throwMaxSpeed;
  return { vx: PULL * Math.cos(radians) * speed, vy: PULL * Math.sin(radians) * speed, power };
}

/** The aim after pointer `pointerId` is cancelled or loses its capture: gone when it owns the aim, else untouched. */
export const cancelAim = (aim: Aim | null, pointerId: number): Aim | null => (ownsAim(aim, pointerId) ? null : aim);

/** The throw this aim makes if the pointer lifts now, for a screen whose full pull is `fullPull` pixels; null while placing. */
export function aimThrow(aim: Aim, fullPull: number): Throw | null {
  if (aim.anchor === null) return null;
  const dx = aim.pointer.x - aim.anchor.x;
  const dy = aim.pointer.y - aim.anchor.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const power = Math.min(1, length / fullPull);
  const speed = power * RULES.tumble.throwMaxSpeed;
  return { vx: ((PULL * dx) / length) * speed, vy: ((PULL * dy) / length) * speed, power };
}

/** A throw set by keys: a direction in degrees clockwise from straight right, from 0 (right) through 90 (down) to 180 (left), and a power of full. */
export interface KeyAim {
  readonly degrees: number;
  readonly power: number;
}

export const startKeyAim = (): KeyAim => ({ degrees: 90, power: AIM.keyStartPower });

const round = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places;

/** The aim after `steps` key presses toward the left (positive) or the right (negative), finely when `fine`. */
export const turnKeyAim = (aim: KeyAim, steps: number, fine: boolean): KeyAim => ({
  ...aim,
  degrees: round(Math.min(180, Math.max(0, aim.degrees + steps * (fine ? AIM.keyFineDegrees : AIM.keyTurnDegrees))), 2),
});

/** The aim after `steps` key presses of more (positive) or less (negative) power, finely when `fine`. */
export const powerKeyAim = (aim: KeyAim, steps: number, fine: boolean): KeyAim => ({
  ...aim,
  power: round(Math.min(1, Math.max(AIM.keyMinPower, aim.power + steps * (fine ? AIM.keyFinePowerStep : AIM.keyPowerStep))), 4),
});

/** The throw a key aim makes: the one a pointer pull of the same direction and power makes. */
export const keyThrow = (aim: KeyAim): Throw => throwOf(aim.degrees, aim.power);
