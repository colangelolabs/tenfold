import './style.css';
import { isMuted, playSwipe, playWave, toggleMuted, unlockAudio } from './audio';
import { CONFIG } from './config';
import type { Dir, GameState, Mode, SwipeResult } from './engine/board';
import { dailySeed, dailySeedId, FREE_SEED_ID, utcDate } from './engine/daily';
import { applySwipe, newGame, peekSpawn } from './engine/game';
import { hintGrid } from './engine/hints';
import { attachInput } from './input';
import { BoardView } from './render';
import { modeLabel, resultText, shareResult } from './share';
import { loadBest, saveBest } from './storage';

type Kind = 'daily' | 'free';

interface Session {
  mode: Mode;
  kind: Kind;
  seedId: string;
  state: GameState;
  /** Best score for this mode and seed, updated as the run goes. */
  best: number;
  /** Best score when the run began. */
  startBest: number;
}

const MODE_HELP: Record<Mode, string> = {
  carry:
    'Swipe a tile onto its neighbour to add them. A tile of 10 or more carries: it keeps its ones digit and adds 1 to each neighbour. A tile left at 0 pops.',
  split:
    'Swipe a two-digit tile to split it: the ones digit slides into the next cell and pushes the line. Runs of tiles that add up to the target clear.',
};

const KIND_HELP: Record<Kind, string> = {
  daily: 'The same tiles for everyone today, with a result to share.',
  free: 'A fresh random board every time.',
};

function $<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

const els = {
  menu: $('menu'),
  game: $('game'),
  end: $('end'),
  board: $('board'),
  grid: $('grid'),
  score: $('score'),
  swipes: $('swipes'),
  best: $('best'),
  next: $('next'),
  target: $('target'),
  targetChip: $('target-chip'),
  multiplier: $('multiplier'),
  legend: $('legend'),
  live: $('live'),
  title: $('game-title'),
  mute: $('mute'),
  modeHelp: $('mode-help'),
  kindHelp: $('kind-help'),
  endScore: $('end-score'),
  endBest: $('end-best'),
  share: $('share'),
  shareStatus: $('share-status'),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const view = new BoardView(els.grid, CONFIG.boardSize);
const input = attachInput(els.board, els.grid, CONFIG.boardSize, {
  enabled: () => !els.game.hidden && els.end.hidden === true,
  onSwipe: (row, col, dir) => void handleSwipe(row, col, dir),
  onCursor: (row, col) => view.setCursor(row, col),
});

let choice: { mode: Mode; kind: Kind } = { mode: 'carry', kind: 'daily' };
let session: Session | null = null;
let busy = false;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const waveMs = () => (reducedMotion.matches ? CONFIG.waveMs / 3 : CONFIG.waveMs);

function seedIdFor(kind: Kind): string {
  return kind === 'daily' ? dailySeedId(utcDate(new Date())) : FREE_SEED_ID;
}

function showScreen(name: 'menu' | 'game'): void {
  els.menu.hidden = name !== 'menu';
  els.game.hidden = name !== 'game';
  els.end.hidden = true;
}

function renderMenu(): void {
  document.querySelectorAll<HTMLElement>('[data-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.mode === choice.mode));
  });
  document.querySelectorAll<HTMLElement>('[data-kind]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.kind === choice.kind));
  });
  els.modeHelp.textContent = MODE_HELP[choice.mode];
  const best = loadBest(choice.mode, seedIdFor(choice.kind));
  els.kindHelp.textContent = `${KIND_HELP[choice.kind]}${best > 0 ? ` Your best: ${best}.` : ''}`;
}

function renderMute(): void {
  els.mute.textContent = isMuted() ? 'Sound off' : 'Sound on';
  els.mute.setAttribute('aria-pressed', String(isMuted()));
}

function renderHud(state: GameState, shown: { score?: number; swipes?: number } = {}): void {
  const score = shown.score ?? state.score;
  els.score.textContent = String(score);
  els.swipes.textContent = String(shown.swipes ?? state.swipesLeft);
  els.best.textContent = String(Math.max(session?.best ?? 0, score));
  els.next.textContent = String(peekSpawn(state));
  els.targetChip.hidden = state.mode !== 'split';
  els.target.textContent = String(state.target);
}

function announce(state: GameState): void {
  els.live.textContent = `Score ${state.score}. ${state.swipesLeft} swipes left.${state.over ? ' Run over.' : ''}`;
}

function randomSeed(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] | 0;
}

function startSession(mode: Mode, kind: Kind): void {
  const date = utcDate(new Date());
  const seedId = seedIdFor(kind);
  const seed = kind === 'daily' ? dailySeed(mode, date) : randomSeed();
  const best = loadBest(mode, seedId);
  const state = newGame(mode, seed);
  session = { mode, kind, seedId, state, best, startBest: best };
  busy = false;
  els.title.textContent = `${modeLabel(mode)}, ${kind === 'daily' ? `daily ${date}` : 'free play'}`;
  els.legend.textContent =
    mode === 'carry'
      ? 'Glowing tiles pop with a single swipe.'
      : 'Glowing tiles clear a run with a single swipe.';
  els.multiplier.hidden = true;
  showScreen('game');
  view.setBoard(state.board);
  view.setHints(hintGrid(state));
  renderHud(state);
  announce(state);
  input.resetCursor();
  els.board.focus({ preventScroll: true });
}

function showMenu(): void {
  session = null;
  busy = false;
  showScreen('menu');
  renderMenu();
}

async function handleSwipe(row: number, col: number, dir: Dir): Promise<void> {
  const current = session;
  if (!current || busy || current.state.over) return;
  const result = applySwipe(current.state, row, col, dir);
  if (!result.valid) {
    view.shake(row, col);
    return;
  }
  busy = true;
  const finished = await animate(current, result);
  if (!finished) return;

  current.state = result.state;
  if (result.state.score > current.best) {
    current.best = result.state.score;
    saveBest(current.mode, current.seedId, current.best);
  }
  view.setBoard(result.state.board);
  renderHud(result.state);
  announce(result.state);
  if (result.state.over) {
    await sleep(waveMs());
    if (session === current) showEnd(current);
  } else {
    view.setHints(hintGrid(result.state));
  }
  busy = false;
}

/** Plays a swipe and its waves on the board; false when the session was left meanwhile. */
async function animate(current: Session, result: SwipeResult): Promise<boolean> {
  const step = waveMs();
  const before = current.state;
  view.setHints(null);
  renderHud(before, { swipes: before.swipesLeft - 1 });
  if (result.waves.length === 0) playSwipe();
  if (result.move) {
    view.setBoard(result.move.board, { changed: result.move.changed });
    await sleep(step);
  }
  const chained = result.waves.length > 1;
  let score = before.score;
  for (const wave of result.waves) {
    if (session !== current) return false;
    playWave(wave.index);
    els.multiplier.hidden = !chained;
    els.multiplier.textContent = `x${wave.multiplier}`;
    view.setBoard(wave.preClear, { carried: wave.carried, cleared: wave.cleared });
    await sleep(step / 2);
    if (session !== current) return false;
    view.setBoard(wave.board, { moved: wave.moved });
    score += wave.points;
    renderHud(before, { score, swipes: before.swipesLeft - 1 });
    await sleep(step / 2);
  }
  els.multiplier.hidden = true;
  return session === current;
}

function showEnd(current: Session): void {
  const { state } = current;
  els.endScore.textContent = String(state.score);
  const record = state.score > current.startBest;
  els.endBest.textContent = record ? 'New best!' : `Best: ${current.best}`;
  els.share.hidden = current.kind !== 'daily';
  els.shareStatus.textContent = '';
  els.end.hidden = false;
  $('again').focus();
}

async function share(): Promise<void> {
  if (!session) return;
  const { mode, seedId, state } = session;
  const outcome = await shareResult(
    resultText({
      mode,
      seedId,
      score: state.score,
      longestChain: state.longestChain,
      swipesUsed: state.swipesUsed,
    }),
  );
  els.shareStatus.textContent =
    outcome === 'copied'
      ? 'Copied'
      : outcome === 'shared'
        ? 'Shared'
        : outcome === 'failed'
          ? 'Could not share or copy'
          : '';
}

function wireUp(): void {
  document.documentElement.style.setProperty('--wave-ms', `${waveMs()}ms`);
  reducedMotion.addEventListener('change', () =>
    document.documentElement.style.setProperty('--wave-ms', `${waveMs()}ms`),
  );

  document.querySelectorAll<HTMLElement>('[data-mode]').forEach((button) =>
    button.addEventListener('click', () => {
      choice = { ...choice, mode: button.dataset.mode as Mode };
      renderMenu();
    }),
  );
  document.querySelectorAll<HTMLElement>('[data-kind]').forEach((button) =>
    button.addEventListener('click', () => {
      choice = { ...choice, kind: button.dataset.kind as Kind };
      renderMenu();
    }),
  );

  $('play').addEventListener('click', () => startSession(choice.mode, choice.kind));
  $('again').addEventListener('click', () => session && startSession(session.mode, session.kind));
  $('end-menu').addEventListener('click', showMenu);
  $('back').addEventListener('click', showMenu);
  els.share.addEventListener('click', () => void share());
  els.mute.addEventListener('click', () => {
    toggleMuted();
    renderMute();
  });

  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, unlockAudio, { capture: true });
  }
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'm' || event.key === 'M') {
      toggleMuted();
      renderMute();
    } else if (event.key === 'Escape' && !els.game.hidden) {
      showMenu();
    }
  });

  renderMute();
  renderMenu();
}

wireUp();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Offline support is optional; the game works without it.
    });
  });
}
