/**
 * The gesture that places and throws a disc, in jar units. A press places the held
 * disc under the pointer's x, as it always has; sliding the pointer more than
 * `armUnits` up or down from where it was pressed starts a throw: the disc stays
 * where it was and the pointer stretches a line from there, whose direction is
 * the throw's direction and whose length, up to `fullPullUnits`, is its power.
 * Bringing the pointer back within `cancelUnits` of where the stretch began
 * returns to placing, and lifting while placing is a straight drop.
 */
import { CONFIG } from './config.ts';
import { RULES } from './engine/rules.ts';

const AIM = CONFIG.tumble.aim;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Aim {
  /** Where the pointer went down. */
  readonly press: Point;
  /** Where the pointer is now. */
  readonly pointer: Point;
  /** Where the stretch began, which holds the disc's x until the throw is cancelled; null while placing. */
  readonly anchor: Point | null;
}

/** Whether the throw points toward the pointer (1) or away from it (-1). */
const PULL = 1;

export const startAim = (x: number, y: number): Aim => ({ press: { x, y }, pointer: { x, y }, anchor: null });

/** The aim after the pointer moves to (x, y). */
export function moveAim(aim: Aim, x: number, y: number): Aim {
  const pointer = { x, y };
  if (aim.anchor === null) {
    return Math.abs(y - aim.press.y) >= AIM.armUnits ? { ...aim, pointer, anchor: { x: aim.pointer.x, y: aim.press.y } } : { ...aim, pointer };
  }
  const dx = x - aim.anchor.x;
  const dy = y - aim.anchor.y;
  return dx * dx + dy * dy < AIM.cancelUnits * AIM.cancelUnits ? { ...aim, pointer, anchor: null } : { ...aim, pointer };
}

/** Where the held disc hangs under this aim. */
export const aimX = (aim: Aim): number => (aim.anchor ?? aim.pointer).x;

/** The throw this aim makes if the pointer lifts now: a velocity and the share of full power; null while placing. */
export function aimThrow(aim: Aim): { readonly vx: number; readonly vy: number; readonly power: number } | null {
  if (aim.anchor === null) return null;
  const dx = aim.pointer.x - aim.anchor.x;
  const dy = aim.pointer.y - aim.anchor.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const power = Math.min(1, length / AIM.fullPullUnits);
  const speed = power * RULES.tumble.throwMaxSpeed;
  return { vx: ((PULL * dx) / length) * speed, vy: ((PULL * dy) / length) * speed, power };
}
