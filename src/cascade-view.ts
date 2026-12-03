/**
 * Cascade's board on the shared grid: draws a board, shows the group under a
 * press, and plays a tap's settling phase by phase (tiles flying into the
 * merge, falling with a bounce, a ten bursting its row). It asks the engine
 * what is tappable and holds no rule.
 */
import { CONFIG } from './config.ts';
import { type Board, EMPTY, type Pos } from './engine/board.ts';
import { canTap, type CascadeStep, type Merge, type Phase } from './engine/cascade.ts';
import { RULES } from './engine/rules.ts';
import { HUE_STEP } from './render.ts';

const TUNING = CONFIG.cascade;

export interface PlayHooks {
  /** A merge is about to show; `link` is its place in the chain, from 1. */
  onMerge(link: number, merges: readonly Merge[]): void;
  /** A ten's row is about to burst. */
  onBurst(gained: number): void;
  /** False once the run was left or restarted: the playback stops. */
  alive(): boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const BOUNCE = 'cubic-bezier(0.3, 1.6, 0.55, 1)';

export class CascadeView {
  private readonly board: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly reduced: () => boolean;
  private readonly layer = document.createElement('div');
  private readonly callout = document.createElement('div');
  private calloutTimer: number | undefined;
  private cols = 0;
  private cells: HTMLElement[] = [];
  private tiles: HTMLElement[] = [];
  private badges: HTMLElement[] = [];

  constructor(board: HTMLElement, grid: HTMLElement, reduced: () => boolean) {
    this.board = board;
    this.grid = grid;
    this.reduced = reduced;
    this.layer.className = 'fx-layer';
    this.callout.className = 'chain-call';
    this.callout.hidden = true;
    board.append(this.layer, this.callout);
  }

  private index(pos: Pos): number {
    return pos.row * this.cols + pos.col;
  }

  /** Rebuilds the grid for a board of `rows` by `cols` cells. */
  setSize(rows: number, cols: number): void {
    this.cols = cols;
    this.board.style.setProperty('--rows', String(rows));
    this.board.style.setProperty('--cols', String(cols));
    this.board.style.setProperty('--side', String(Math.max(rows, cols)));
    this.cells = [];
    this.tiles = [];
    this.badges = [];
    for (let i = 0; i < rows * cols; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const tile = document.createElement('span');
      tile.className = 'tile';
      const badge = document.createElement('span');
      badge.className = 'badge';
      cell.append(tile, badge);
      this.cells.push(cell);
      this.tiles.push(tile);
      this.badges.push(badge);
    }
    this.grid.replaceChildren(...this.cells);
    this.clearFx();
  }

  /** Removes what a playback left on the board. */
  clearFx(): void {
    clearTimeout(this.calloutTimer);
    this.layer.replaceChildren();
    this.callout.hidden = true;
  }

  /** Draws a settled snapshot: tiles in their colours, a lone tile dimmer, a ten glowing. */
  setBoard(board: Board, tell: readonly Pos[] = []): void {
    for (const tile of this.tiles) tile.getAnimations().forEach((animation) => animation.cancel());
    board.cells.forEach((value, i) => {
      const cell = this.cells[i];
      const pos = { row: Math.floor(i / board.cols), col: i % board.cols };
      cell.dataset.kind = value === EMPTY ? 'empty' : 'tile';
      cell.toggleAttribute('data-lone', value !== EMPTY && !canTap(board, pos));
      cell.toggleAttribute('data-ten', value === RULES.target);
      cell.toggleAttribute('data-tell', tell.some((t) => this.index(t) === i));
      delete cell.dataset.hold;
      this.badges[i].textContent = '';
      const text = value === EMPTY ? '' : String(value);
      if (this.tiles[i].textContent !== text) this.tiles[i].textContent = text;
      this.tiles[i].style.setProperty('--hue', String((value * HUE_STEP) % 360));
    });
    delete this.board.dataset.hold;
  }

  /** Lights a pressed group, dims the rest and shows the number the tap makes in the tapped cell; null clears it. */
  hold(group: readonly Pos[] | null, tapped?: Pos, makes?: number): void {
    this.cells.forEach((cell, i) => {
      delete cell.dataset.hold;
      this.badges[i].textContent = '';
    });
    if (!group || group.length === 0) {
      delete this.board.dataset.hold;
      return;
    }
    this.board.dataset.hold = '';
    for (const pos of group) this.cells[this.index(pos)].dataset.hold = 'in';
    if (tapped) {
      this.cells[this.index(tapped)].dataset.hold = 'target';
      this.badges[this.index(tapped)].textContent = String(makes ?? '');
    }
  }

  /** Shakes a tile that cannot be tapped. */
  shake(pos: Pos): void {
    const tile = this.tiles[this.index(pos)];
    tile.classList.remove('fx-shake');
    void tile.offsetWidth;
    tile.classList.add('fx-shake');
    tile.addEventListener('animationend', () => tile.classList.remove('fx-shake'), { once: true });
  }

  /** Where a cell sits on the board, in pixels from its top left corner. */
  private box(pos: Pos): { x: number; y: number; w: number; h: number } {
    const cell = this.cells[this.index(pos)];
    return { x: cell.offsetLeft, y: cell.offsetTop, w: cell.offsetWidth, h: cell.offsetHeight };
  }

  /** The distance from one row to the next, gap included. */
  private pitch(): number {
    return this.cells.length > this.cols ? this.cells[this.cols].offsetTop - this.cells[0].offsetTop : 0;
  }

  /** A loose copy of a tile's look, placed over a cell, for motion across cells. */
  private ghost(pos: Pos, value: number): HTMLElement {
    const { x, y, w, h } = this.box(pos);
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.textContent = String(value);
    ghost.toggleAttribute('data-ten', value === RULES.target);
    Object.assign(ghost.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    ghost.style.setProperty('--hue', String((value * HUE_STEP) % 360));
    this.layer.append(ghost);
    return ghost;
  }

  /** Floats a score up from a cell. */
  private floatText(pos: Pos, text: string, big = false): void {
    const { x, y, w, h } = this.box(pos);
    const label = document.createElement('div');
    label.className = big ? 'float big' : 'float';
    label.textContent = text;
    Object.assign(label.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    this.layer.append(label);
    const rise = this.reduced() ? 0 : -this.pitch();
    label
      .animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(${rise}px)`, opacity: 0 }], {
        duration: TUNING.floatMs,
        easing: 'ease-out',
        fill: 'forwards',
      })
      .finished.then(() => label.remove(), () => label.remove());
  }

  /** Shows "Chain xN" and pops it. */
  private showCallout(link: number): void {
    clearTimeout(this.calloutTimer);
    this.callout.hidden = false;
    this.callout.textContent = `Chain ×${link}`;
    this.callout.style.setProperty('--link', String(Math.min(link, 12)));
    if (!this.reduced()) {
      this.callout.animate([{ transform: 'translateX(-50%) scale(1.5)' }, { transform: 'translateX(-50%) scale(1)' }], { duration: 220, easing: BOUNCE });
    }
  }

  private hideCalloutSoon(): void {
    clearTimeout(this.calloutTimer);
    this.calloutTimer = setTimeout(() => {
      this.callout.hidden = true;
    }, TUNING.calloutMs);
  }

  /** Plays the merges of one chain link: the tiles fly into the landing cell and the new tile pops. */
  private async playMerge(from: Board, phase: Extract<Phase, { kind: 'merge' }>, speed: number, hooks: PlayHooks): Promise<void> {
    const motion = !this.reduced();
    const scale = motion ? speed : 1 / 3;
    if (phase.auto) {
      this.setBoard(from, phase.merges.flatMap((merge) => merge.cells));
      await sleep(TUNING.beatMs * scale);
      if (!hooks.alive()) return;
    }
    hooks.onMerge(phase.link, phase.merges);
    if (phase.link >= 2) this.showCallout(phase.link);
    this.setBoard(phase.board);
    const fly = TUNING.flyMs * scale;
    for (const merge of phase.merges) {
      const landing = this.tiles[this.index(merge.to)];
      this.floatText(merge.to, `+${merge.gained}`);
      if (!motion) continue;
      const target = this.box(merge.to);
      for (const pos of merge.cells) {
        const was = from.cells[this.index(pos)];
        const ghost = this.ghost(pos, was);
        const here = this.box(pos);
        const stays = pos.row === merge.to.row && pos.col === merge.to.col;
        ghost
          .animate(
            [
              { transform: 'translate(0, 0) scale(1)', opacity: 1 },
              { transform: `translate(${target.x - here.x}px, ${target.y - here.y}px) scale(${stays ? 0.9 : 0.55})`, opacity: stays ? 0.9 : 0.6 },
            ],
            { duration: fly, easing: 'ease-in', fill: 'forwards' },
          )
          .finished.then(() => ghost.remove(), () => ghost.remove());
      }
      landing.animate([{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.3)', opacity: 1, offset: 0.55 }, { transform: 'scale(1)' }], {
        duration: TUNING.popMs * scale,
        delay: fly * 0.8,
        easing: 'ease-out',
        fill: 'backwards',
      });
    }
    await sleep(fly * 0.8 + (motion ? TUNING.popMs * scale * 0.6 : 0));
  }

  /** Plays a ten's burst: a beat of glow, then its row swept away. */
  private async playBurst(from: Board, phase: Extract<Phase, { kind: 'burst' }>, hooks: PlayHooks): Promise<void> {
    const motion = !this.reduced();
    await sleep(TUNING.tenHoldMs * (motion ? 1 : 1 / 3));
    if (!hooks.alive()) return;
    hooks.onBurst(phase.gained);
    this.setBoard(phase.board);
    const middle = { row: phase.row, col: Math.floor(this.cols / 2) };
    this.floatText(middle, `+${phase.gained}`, true);
    if (motion) {
      const first = this.box({ row: phase.row, col: 0 });
      const last = this.box({ row: phase.row, col: this.cols - 1 });
      const flash = document.createElement('div');
      flash.className = 'flash';
      Object.assign(flash.style, { left: `${first.x}px`, top: `${first.y}px`, width: `${last.x + last.w - first.x}px`, height: `${first.h}px` });
      this.layer.append(flash);
      flash
        .animate([{ backgroundPosition: '100% 0', opacity: 1 }, { backgroundPosition: '0% 0', opacity: 1, offset: 0.8 }, { opacity: 0 }], {
          duration: TUNING.burstMs,
          easing: 'ease-out',
          fill: 'forwards',
        })
        .finished.then(() => flash.remove(), () => flash.remove());
      for (let col = 0; col < this.cols; col++) {
        const pos = { row: phase.row, col };
        const ghost = this.ghost(pos, from.cells[this.index(pos)]);
        ghost
          .animate([{ transform: 'scale(1)', opacity: 1, filter: 'brightness(1.6)' }, { transform: 'scale(1.25)', opacity: 1, offset: 0.35 }, { transform: 'scale(0)', opacity: 0 }], {
            duration: TUNING.burstMs * 0.8,
            delay: col * 28,
            easing: 'ease-in',
            fill: 'both',
          })
          .finished.then(() => ghost.remove(), () => ghost.remove());
      }
    }
    await sleep(TUNING.burstMs * (motion ? 0.75 : 0.3));
  }

  /** Plays a fall, with the refill that comes with it if one follows: tiles drop and bounce, new ones drop in from above. */
  private async playFall(fall: Extract<Phase, { kind: 'fall' }> | null, fill: Extract<Phase, { kind: 'fill' }> | null, speed: number): Promise<void> {
    const after = (fill ?? fall)?.board;
    if (!after) return;
    this.setBoard(after);
    if (this.reduced()) {
      await sleep(CONFIG.stepMs / 3);
      return;
    }
    const pitch = this.pitch();
    const duration = (rows: number) => TUNING.fallMs * speed * (0.7 + 0.1 * Math.min(rows, 5));
    for (const move of fall?.moves ?? []) {
      const rows = move.to.row - move.from.row;
      this.tiles[this.index(move.to)].animate([{ transform: `translateY(${-rows * pitch}px)` }, { transform: 'translateY(0)' }], {
        duration: duration(rows),
        easing: BOUNCE,
      });
    }
    for (const tile of fill?.tiles ?? []) {
      const rows = tile.pos.row - tile.fromRow;
      this.tiles[this.index(tile.pos)].animate(
        [{ transform: `translateY(${-rows * pitch}px)`, opacity: 0.2 }, { opacity: 1, offset: 0.25 }, { transform: 'translateY(0)', opacity: 1 }],
        { duration: duration(rows), easing: BOUNCE },
      );
    }
    await sleep(TUNING.fallMs * speed * 0.9);
  }

  /**
   * Plays a tap's settling from the board before it. Each chain link comes a
   * beat after the last and quicker, down to a floor. Stops early when
   * `hooks.alive()` turns false.
   */
  async play(step: CascadeStep, before: Board, hooks: PlayHooks): Promise<void> {
    let shown = before;
    const { phases } = step;
    for (let i = 0; i < phases.length && hooks.alive(); i++) {
      const phase = phases[i];
      const speed = linkSpeed(phases, i);
      if (phase.kind === 'merge') {
        await this.playMerge(shown, phase, speed, hooks);
      } else if (phase.kind === 'burst') {
        await this.playBurst(shown, phase, hooks);
      } else if (phase.kind === 'fall') {
        const next = phases[i + 1];
        const fill = next?.kind === 'fill' ? next : null;
        if (fill) i++;
        await this.playFall(phase, fill, speed);
      } else {
        await this.playFall(null, phase, speed);
      }
      shown = phases[i].board;
    }
    if (hooks.alive()) {
      this.setBoard(step.state.board);
      this.hideCalloutSoon();
    } else {
      this.clearFx();
    }
  }
}

/** The speed of the link a fall or fill at `index` belongs to: that of the last merge before it. */
function linkSpeed(phases: readonly Phase[], index: number): number {
  for (let i = index; i >= 0; i--) {
    const phase = phases[i];
    if (phase.kind === 'merge') return Math.max(TUNING.speedFloor, TUNING.linkSpeedUp ** (phase.link - 1));
  }
  return 1;
}
