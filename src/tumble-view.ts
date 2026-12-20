/**
 * Tumble's jar on a canvas: discs, the held disc and its aim, the danger line,
 * and the effects the engine's events call for. It holds no rule: it draws the
 * state it is given and `Math.random` here only scatters sparks. A disc's
 * number is always drawn upright; marks on its rim turn with the disc.
 */
import { CONFIG } from './config.ts';
import { clampDropX, discRadius, dropAngle, dropLanding, type Obstacle, type TumbleEvent, type TumbleState } from './engine/tumble.ts';
import { RULES } from './engine/rules.ts';

const JAR = RULES.tumble;
const FX = CONFIG.tumble;
const HUE_STEP = 47;
const INK = '#0b1226';

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hue: number;
  born: number;
  size: number;
}

interface Squash {
  born: number;
  /** Strength from 0 to 1 and the direction of the impact. */
  force: number;
  nx: number;
  ny: number;
}

interface Float {
  text: string;
  x: number;
  y: number;
  born: number;
  big: boolean;
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  born: number;
  strong: boolean;
}

const hueOf = (n: number): number => (n * HUE_STEP) % 360;

/** What the player is aiming now: where the held disc hangs and, while a throw is stretched, the engine's preview of its path and the pull that makes it, which ends at the finger (`finger`) or, from the keyboard, where the line stops. */
export interface AimView {
  readonly x: number;
  readonly path: readonly { readonly x: number; readonly y: number }[] | null;
  readonly pull: { readonly from: { readonly x: number; readonly y: number }; readonly to: { readonly x: number; readonly y: number }; readonly power: number; readonly finger: boolean } | null;
}

export class TumbleView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reduced: () => boolean;
  private jarWidth: number = JAR.jarWidth;
  private width = 1;
  private height = 1;
  private ratio = 1;
  private scale = 1;
  private left = 0;
  private top = 0;
  private sparks: Spark[] = [];
  private floats: Float[] = [];
  private rings: Ring[] = [];
  private flashes = new Map<number, number>();
  private squashes = new Map<number, Squash>();
  private shakeStart = -1e9;
  private colors = { panel: '#1d2e52', slot: '#16223f', accent: '#fca311', danger: '#ff6b6b', text: '#f4f6fb', muted: '#c3cde3' };

  constructor(canvas: HTMLCanvasElement, reduced: () => boolean) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2d canvas');
    this.canvas = canvas;
    this.ctx = ctx;
    this.reduced = reduced;
  }

  /** Fits the canvas to its box at the screen's pixel density and places the jar in it. */
  resize(): void {
    const box = this.canvas.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const style = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
    this.colors = {
      panel: read('--panel', this.colors.panel),
      slot: read('--slot', this.colors.slot),
      accent: read('--accent', this.colors.accent),
      danger: read('--danger', this.colors.danger),
      text: read('--text', this.colors.text),
      muted: read('--muted', this.colors.muted),
    };
    this.ratio = window.devicePixelRatio || 1;
    this.width = box.width;
    this.height = box.height;
    this.canvas.width = Math.round(box.width * this.ratio);
    this.canvas.height = Math.round(box.height * this.ratio);
    const pad = 6;
    const rows = JAR.jarHeight + FX.zoneHeight;
    this.scale = Math.min((box.width - 2 * pad) / this.jarWidth, (box.height - 2 * pad) / rows);
    this.left = (box.width - this.jarWidth * this.scale) / 2;
    this.top = (box.height - rows * this.scale) / 2 + FX.zoneHeight * this.scale;
  }

  /** Forgets every effect and sizes the jar to the run's, for a new run. */
  reset(jarWidth: number): void {
    this.jarWidth = jarWidth;
    this.resize();
    this.sparks = [];
    this.floats = [];
    this.rings = [];
    this.flashes.clear();
    this.squashes.clear();
    this.shakeStart = -1e9;
  }

  /** A pointer's place on the page as a place in the jar, in jar units. */
  worldPoint(clientX: number, clientY: number): { readonly x: number; readonly y: number } {
    const box = this.canvas.getBoundingClientRect();
    return { x: (clientX - box.left - this.left) / this.scale, y: (clientY - box.top - this.top) / this.scale };
  }

  private px(x: number): number {
    return this.left + x * this.scale;
  }

  private py(y: number): number {
    return this.top + y * this.scale;
  }

  private spray(x: number, y: number, hue: number, count: number, speed: number, now: number, size = 3): void {
    if (this.reduced()) return;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.6);
      this.sparks.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - speed * 0.3, hue, born: now, size: size * (0.6 + Math.random() * 0.8) });
    }
  }

  /** Starts the effects the engine's events call for. */
  addEvents(events: readonly TumbleEvent[], now: number): void {
    for (const event of events) {
      if (event.kind === 'merge') {
        this.flashes.set(event.id, now);
        this.rings.push({ x: event.x, y: event.y, radius: discRadius(event.n) * 1.6, born: now, strong: false });
        this.spray(event.x, event.y, hueOf(event.n), FX.mergeParticles, 70, now);
        if (event.chain >= 2) this.floats = this.floats.filter((f) => f.big);
        if (event.chain >= 2) this.floats.push({ text: `Chain ×${event.chain}`, x: event.x, y: event.y - discRadius(event.n) - 4, born: now, big: false });
      } else if (event.kind === 'hit') {
        if (this.reduced()) continue;
        const force = Math.min(1, event.speed / FX.squashSpeed);
        for (const id of event.other === null ? [event.id] : [event.id, event.other]) {
          const last = this.squashes.get(id);
          if (!last || force >= last.force * Math.max(0, 1 - (now - last.born) / FX.squashMs)) this.squashes.set(id, { born: now, force, nx: event.nx, ny: event.ny });
        }
      } else if (event.kind === 'burst') {
        this.rings.push({ x: event.x, y: event.y, radius: JAR.blastRadius * 1.15, born: now, strong: true });
        for (const gone of event.cleared) this.spray(gone.x, gone.y, hueOf(gone.n), FX.burstParticlesPerDisc, 150, now, 3.6);
        this.floats.push({ text: `+${event.points}`, x: event.x, y: event.y, born: now, big: true });
        if (!this.reduced()) this.shakeStart = now;
      }
    }
  }

  /** A fixed obstacle as a thick rounded line (a peg, which has no length, as a disc), in a slate that no disc's hue shares. */
  private obstacle(o: Obstacle): void {
    const { ctx } = this;
    if (o.x1 === o.x2 && o.y1 === o.y2) {
      const r = o.r * this.scale;
      const dot = (radius: number, color: string, dy = 0): void => {
        ctx.beginPath();
        ctx.arc(this.px(o.x1), this.py(o.y1) + dy, radius, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
      };
      dot(r + 1.5, '#2a3552');
      dot(r - 0.5, '#7d8aa8');
      dot(Math.max(1, r * 0.3), '#a6b1ca', -r * 0.3);
      return;
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.px(o.x1), this.py(o.y1));
    ctx.lineTo(this.px(o.x2), this.py(o.y2));
    ctx.strokeStyle = '#2a3552';
    ctx.lineWidth = 2 * o.r * this.scale + 3;
    ctx.stroke();
    ctx.strokeStyle = '#7d8aa8';
    ctx.lineWidth = 2 * o.r * this.scale - 1;
    ctx.stroke();
    ctx.strokeStyle = '#a6b1ca';
    ctx.lineWidth = Math.max(1, o.r * this.scale * 0.5);
    ctx.translate(0, -o.r * this.scale * 0.35);
    ctx.beginPath();
    ctx.moveTo(this.px(o.x1), this.py(o.y1));
    ctx.lineTo(this.px(o.x2), this.py(o.y2));
    ctx.stroke();
    ctx.restore();
  }

  /** A disc of radius `r` (jar units) at (x, y) turned by `angle`, squashed by `squash` (from 0) along (nx, ny). Its number stays upright. */
  private disc(x: number, y: number, n: number, r: number, angle: number, alpha = 1, grey = false, squash?: { amount: number; nx: number; ny: number }): void {
    const { ctx } = this;
    const radius = r * this.scale;
    const hue = hueOf(n);
    const sat = grey ? 8 : 75;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(this.px(x), this.py(y));
    ctx.save();
    if (squash) {
      ctx.rotate(Math.atan2(squash.ny, squash.nx));
      ctx.scale(1 - squash.amount, 1 + squash.amount * 0.7);
      ctx.rotate(-Math.atan2(squash.ny, squash.nx));
    }
    const fill = ctx.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.1, 0, 0, radius);
    fill.addColorStop(0, `hsl(${hue} ${sat}% 86%)`);
    fill.addColorStop(0.55, `hsl(${hue} ${sat}% 72%)`);
    fill.addColorStop(1, `hsl(${hue} ${grey ? 8 : 68}% 56%)`);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, radius * 0.09);
    ctx.strokeStyle = `hsl(${hue} ${grey ? 6 : 55}% 38%)`;
    ctx.stroke();
    // The spin: a pale arc on the rim and a dark dot opposite it, which turn with the disc.
    ctx.save();
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, radius * 0.16);
    ctx.strokeStyle = '#fff';
    ctx.globalAlpha = alpha * 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.76, -0.55, 0.55);
    ctx.stroke();
    ctx.fillStyle = `hsl(${hue} ${grey ? 6 : 55}% 34%)`;
    ctx.globalAlpha = alpha * 0.8;
    ctx.beginPath();
    ctx.arc(-radius * 0.76, 0, Math.max(1.4, radius * 0.1), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.fillStyle = INK;
    ctx.font = `800 ${Math.round(radius * (n >= 10 ? 0.95 : 1.15))}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), 0, radius * 0.04);
    ctx.restore();
  }

  /** How much a disc is squashed now: a dip along the impact that springs back past rest once and settles, 0 when none is live. */
  private squashOf(id: number, now: number): { amount: number; nx: number; ny: number } | undefined {
    const squash = this.squashes.get(id);
    if (!squash) return undefined;
    const t = (now - squash.born) / FX.squashMs;
    if (t >= 1) {
      this.squashes.delete(id);
      return undefined;
    }
    return { amount: FX.squashMax * squash.force * (1 - t) * Math.cos(t * Math.PI * 1.5), nx: squash.nx, ny: squash.ny };
  }

  /** Draws the jar. `aim` says where the held disc hangs and what throw is stretched; `ready` is false during the drop cooldown. */
  draw(state: TumbleState, aim: AimView, ready: boolean, now: number): void {
    const { ctx, colors } = this;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = colors.panel;
    ctx.fillRect(0, 0, this.width, this.height);

    const shaking = now - this.shakeStart < FX.shakeMs;
    ctx.save();
    if (shaking) {
      const left = 1 - (now - this.shakeStart) / FX.shakeMs;
      ctx.translate(Math.sin(now * 0.09) * FX.shakeAmpPx * left, Math.cos(now * 0.13) * FX.shakeAmpPx * left * 0.7);
    }

    const jarLeft = this.px(0);
    const jarRight = this.px(this.jarWidth);
    const jarTop = this.py(0);
    const jarBottom = this.py(JAR.jarHeight);
    const danger = state.dangerSteps > 0;
    ctx.fillStyle = colors.slot;
    ctx.fillRect(jarLeft, jarTop, jarRight - jarLeft, jarBottom - jarTop);

    // The danger line: still when calm, pulsing faster as the grace runs out.
    const lineY = this.py(state.config.dangerY);
    const hurry = danger ? state.dangerSteps / JAR.graceSteps : 0;
    const pulse = danger ? 0.55 + 0.45 * Math.sin((now / 1000) * (10 + 22 * hurry)) : 0;
    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = danger ? 3 : 2;
    ctx.strokeStyle = danger ? colors.danger : colors.muted;
    ctx.globalAlpha = danger ? 0.5 + 0.5 * pulse : 0.3;
    ctx.beginPath();
    ctx.moveTo(jarLeft, lineY);
    ctx.lineTo(jarRight, lineY);
    ctx.stroke();
    ctx.restore();
    if (danger) {
      const glow = ctx.createLinearGradient(0, lineY, 0, jarTop);
      glow.addColorStop(0, `rgba(255, 107, 107, ${0.28 * (0.4 + 0.6 * pulse)})`);
      glow.addColorStop(1, 'rgba(255, 107, 107, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(jarLeft, jarTop, jarRight - jarLeft, lineY - jarTop);
    }

    // The aim: a faint line down to where the held disc would land, or while a throw is stretched its path from the engine's preview and the pull that sets it.
    const holding = state.held > 0 && state.status === 'playing';
    if (holding) {
      const r = discRadius(state.held);
      const x = clampDropX(this.jarWidth, state.held, aim.x);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = colors.text;
      if (aim.path && aim.pull) {
        // The dots sit at equal times along the path, so a harder throw spaces them wider apart.
        ctx.fillStyle = colors.text;
        for (const [i, p] of aim.path.entries()) {
          ctx.globalAlpha = (ready ? 0.9 : 0.3) * (1 - (0.55 * i) / aim.path.length);
          ctx.beginPath();
          ctx.arc(this.px(p.x), this.py(p.y), (2.2 + 1.4 * aim.pull.power) * Math.min(1.4, this.scale / 3), 0, Math.PI * 2);
          ctx.fill();
        }
        // The pull: a line from where the stretch began to the pointer, thicker and warmer the harder the throw.
        ctx.globalAlpha = ready ? 0.85 : 0.3;
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 2 + 4 * aim.pull.power;
        ctx.beginPath();
        ctx.moveTo(this.px(aim.pull.from.x), this.py(aim.pull.from.y));
        ctx.lineTo(this.px(aim.pull.to.x), this.py(aim.pull.to.y));
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(this.px(aim.pull.from.x), this.py(aim.pull.from.y), 5, 0, Math.PI * 2);
        ctx.stroke();
        // Where the finger is: a ring at the line's end, which the canvas clips when the finger is off it.
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(this.px(aim.pull.to.x), this.py(aim.pull.to.y), aim.pull.finger ? 13 : 6, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const landY = dropLanding(state, x);
        ctx.setLineDash([3, 6]);
        ctx.lineWidth = 2;
        ctx.globalAlpha = ready ? 0.3 : 0.12;
        ctx.beginPath();
        ctx.moveTo(this.px(x), this.py(JAR.holdY));
        ctx.lineTo(this.px(x), this.py(landY));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(this.px(x), this.py(landY), r * this.scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Obstacles: solid and slate, nothing like a disc.
    for (const o of state.config.obstacles ?? []) this.obstacle(o);

    // Walls and floor.
    ctx.save();
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = danger ? colors.danger : colors.muted;
    ctx.globalAlpha = danger ? 0.6 : 0.55;
    ctx.beginPath();
    const ceiling = this.py(JAR.ceilingY);
    ctx.moveTo(jarLeft - 2.5, ceiling);
    ctx.lineTo(jarLeft - 2.5, jarBottom + 2.5);
    ctx.lineTo(jarRight + 2.5, jarBottom + 2.5);
    ctx.lineTo(jarRight + 2.5, ceiling);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.globalAlpha *= 0.5;
    ctx.beginPath();
    ctx.moveTo(jarLeft - 2.5, ceiling);
    ctx.lineTo(jarRight + 2.5, ceiling);
    ctx.stroke();
    ctx.restore();

    // What bursts and flies stays inside the jar and the strip above it.
    ctx.save();
    ctx.beginPath();
    ctx.rect(jarLeft - 3, ceiling, jarRight - jarLeft + 6, jarBottom + 1 - ceiling);
    ctx.clip();

    // A fusing 10 shows what it will take with it.
    for (const d of state.discs) {
      if (d.fuse < 0) continue;
      const progress = 1 - d.fuse / JAR.fuseSteps;
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.px(d.x), this.py(d.y), JAR.blastRadius * this.scale, 0, Math.PI * 2);
      ctx.fillStyle = colors.accent;
      ctx.globalAlpha = 0.06 + 0.14 * progress;
      ctx.fill();
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = colors.accent;
      ctx.globalAlpha = 0.25 + 0.5 * progress;
      ctx.stroke();
      ctx.restore();
    }

    for (const d of state.discs) {
      const squash = this.squashOf(d.id, now);
      const flashed = this.flashes.get(d.id);
      if (flashed !== undefined && now - flashed >= FX.flashMs) this.flashes.delete(d.id);
      if (d.fuse >= 0) {
        const progress = 1 - d.fuse / JAR.fuseSteps;
        const blink = 0.5 + 0.5 * Math.sin((now / 1000) * (14 + 40 * progress));
        const r = d.r * this.scale;
        ctx.save();
        ctx.shadowColor = colors.accent;
        ctx.shadowBlur = (10 + 22 * blink) * (0.5 + progress);
        ctx.fillStyle = colors.accent;
        ctx.beginPath();
        ctx.arc(this.px(d.x), this.py(d.y), r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.disc(d.x, d.y, d.n, d.r * (1 + 0.06 * blink), d.angle, 1, false, squash);
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.px(d.x), this.py(d.y), r, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.3 * blink * progress;
        ctx.fill();
        ctx.restore();
      } else {
        const speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
        if (speed >= FX.trailSpeed && !this.reduced()) {
          for (const k of [2, 1]) this.disc(d.x - d.vx * 0.011 * k, d.y - d.vy * 0.011 * k, d.n, d.r, d.angle, 0.16 * (3 - k));
        }
        this.disc(d.x, d.y, d.n, d.r, d.angle, 1, false, squash);
      }
      if (flashed !== undefined && now - flashed < FX.flashMs) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.px(d.x), this.py(d.y), d.r * this.scale, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.85 * (1 - (now - flashed) / FX.flashMs);
        ctx.fill();
        ctx.restore();
      }
    }

    // Rings, sparks and floating words.
    this.rings = this.rings.filter((ring) => now - ring.born < FX.ringMs);
    for (const ring of this.rings) {
      const t = (now - ring.born) / FX.ringMs;
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.px(ring.x), this.py(ring.y), ring.radius * this.scale * (0.3 + 0.7 * Math.sqrt(t)), 0, Math.PI * 2);
      ctx.lineWidth = (ring.strong ? 8 : 3) * (1 - t) + 0.5;
      ctx.strokeStyle = ring.strong ? colors.accent : '#fff';
      ctx.globalAlpha = (ring.strong ? 0.95 : 0.7) * (1 - t);
      ctx.stroke();
      if (ring.strong && t < 0.4) {
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.5 * (1 - t / 0.4);
        ctx.fill();
      }
      ctx.restore();
    }
    this.sparks = this.sparks.filter((s) => now - s.born < FX.particleMs);
    for (const s of this.sparks) {
      const t = (now - s.born) / 1000;
      const x = s.x + s.vx * t;
      const y = s.y + s.vy * t + 0.5 * JAR.gravity * 0.5 * t * t;
      ctx.fillStyle = `hsl(${s.hue} 85% 70%)`;
      ctx.globalAlpha = 1 - (now - s.born) / FX.particleMs;
      ctx.beginPath();
      ctx.arc(this.px(x), this.py(y), s.size * (this.scale / 2.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    ctx.restore();

    this.floats = this.floats.filter((f) => now - f.born < FX.floatMs);
    for (const f of this.floats) {
      const t = (now - f.born) / FX.floatMs;
      const size = f.big ? 28 : 18 + Math.min(10, Number(f.text.slice(-1)) * 1.5);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - t) * 2);
      ctx.font = `800 ${Math.round(size)}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const half = ctx.measureText(f.text).width / 2 + 6;
      const x = Math.min(this.width - half, Math.max(half, this.px(f.x)));
      const y = this.py(f.y) - t * 38 * (f.big ? 1 : 1.3);
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = INK;
      ctx.strokeText(f.text, x, y);
      ctx.fillStyle = f.big ? colors.accent : '#fff';
      ctx.fillText(f.text, x, y);
      ctx.restore();
    }

    // The held disc, above the jar.
    if (holding) {
      const x = clampDropX(this.jarWidth, state.held, aim.x);
      this.disc(x, JAR.holdY, state.held, discRadius(state.held), dropAngle(state.drops), ready ? 1 : 0.4, !ready);
    }
  }
}
