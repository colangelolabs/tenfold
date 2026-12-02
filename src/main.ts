import './style.css';
import { isMuted, playClear, playMove, playWin, toggleMuted, unlockAudio } from './audio.ts';
import { CONFIG } from './config.ts';
import { type Board, cellAt, type Dir, isTile, type Level, levelKey, STONE, stoneCount, tileCount } from './engine/board.ts';
import { dailyIndex, utcDate } from './engine/daily.ts';
import { applySwipe, type GameState, isWon, previewSwipe, restart, starsFor, startLevel, swipeCount, undo } from './engine/game.ts';
import { solve, startStuckSearch } from './engine/solver.ts';
import type { Outcome } from './engine/swipe.ts';
import { attachInput, type Command } from './input.ts';
import { DAILY_POOL } from './levels/daily-pool.ts';
import { LEVELS } from './levels/levels.ts';
import { isUnlocked, recordDaily, recordSolve } from './progress.ts';
import { BoardView } from './render.ts';
import { resultText, shareResult } from './share.ts';
import { dropLegacyScores, loadProgress, saveProgress } from './storage.ts';
import { outcomeText, plural, starsText } from './text.ts';

type Mode = { readonly kind: 'level'; readonly number: number } | { readonly kind: 'daily'; readonly date: string };

interface Session {
  readonly mode: Mode;
  readonly level: Level;
  state: GameState;
  /** Fewest swipes saved for this level when the play began. */
  readonly startBest: number | undefined;
  /** Boards the stuck check proved hopeless during this play. */
  readonly dead: Set<string>;
}

function $<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

const els = {
  levels: $('levels'),
  levelGrid: $('level-grid'),
  daily: $('daily'),
  game: $('game'),
  board: $('board'),
  grid: $('grid'),
  title: $('game-title'),
  swipes: $('swipes'),
  par: $('par'),
  best: $('best'),
  hint: $('hint'),
  live: $('live'),
  mute: $('mute'),
  win: $('win'),
  winTitle: $('win-title'),
  winStars: $('win-stars'),
  winSwipes: $('win-swipes'),
  winBest: $('win-best'),
  next: $('next'),
  replay: $('replay'),
  share: $('share'),
  shareStatus: $('share-status'),
  stuck: $('stuck'),
  stuckUndo: $('stuck-undo'),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const view = new BoardView(els.board, els.grid);
const input = attachInput(els.board, els.grid, {
  enabled: () => session !== null && !busy && dialog === null,
  onPreview: (from, dir) =>
    view.setPreview(session && dir ? { from, dir, outcome: previewSwipe(session.state, from.row, from.col, dir) } : null),
  onSwipe: (row, col, dir) => void handleSwipe(row, col, dir),
  onCursor: (row, col) => {
    view.setCursor(row, col);
    if (session) announce(cellText(session.state, row, col));
  },
  onCommand: runCommand,
});

let progress = loadProgress();
let session: Session | null = null;
let lastNumber = 1;
/** Bumped whenever the board changes under an animation or a stuck check, so a late one gives up. */
let epoch = 0;
let busy = false;
let dialog: HTMLElement | null = null;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const stepMs = () => (reducedMotion.matches ? CONFIG.stepMs / 3 : CONFIG.stepMs);

const dailyLevel = (date: string): Level => DAILY_POOL[dailyIndex(date, DAILY_POOL.length)];
const levelOf = (mode: Mode): Level => (mode.kind === 'level' ? LEVELS[mode.number - 1] : dailyLevel(mode.date));
const titleOf = (mode: Mode): string => (mode.kind === 'level' ? `Level ${mode.number}` : `Daily ${mode.date}`);
const bestOf = (mode: Mode): number | undefined =>
  mode.kind === 'level' ? progress.best[levelKey(levelOf(mode))] : progress.daily[mode.date];

function announce(text: string): void {
  els.live.textContent = text;
}

function cellText(state: GameState, row: number, col: number): string {
  const cell = cellAt(state.board, row, col);
  return `Row ${row + 1}, column ${col + 1}: ${cell === STONE ? 'stone' : isTile(cell) ? `tile ${cell}` : 'empty'}.`;
}

function showScreen(name: 'levels' | 'game'): void {
  els.levels.hidden = name !== 'levels';
  els.game.hidden = name !== 'game';
}

function openDialog(element: HTMLElement, focus: HTMLElement): void {
  dialog = element;
  element.hidden = false;
  els.game.inert = true;
  focus.focus();
}

function closeDialogs(): void {
  dialog = null;
  els.win.hidden = true;
  els.stuck.hidden = true;
  els.game.inert = false;
}

function renderMute(): void {
  els.mute.textContent = isMuted() ? 'Sound off' : 'Sound on';
  els.mute.setAttribute('aria-pressed', String(isMuted()));
}

function starsLabel(best: number | undefined, par: number): string {
  return best === undefined ? '' : starsText(starsFor(best, par));
}

function levelButton(level: Level, number: number): HTMLButtonElement {
  const best = progress.best[levelKey(level)];
  const open = isUnlocked(progress, number);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'level';
  button.disabled = !open;
  button.dataset.number = String(number);
  const stars = document.createElement('span');
  stars.className = 'stars';
  stars.textContent = starsLabel(best, level.par);
  button.append(String(number), stars);
  button.setAttribute(
    'aria-label',
    !open ? `Level ${number}, locked` : best === undefined ? `Level ${number}` : `Level ${number}, ${plural(starsFor(best, level.par), 'star')}`,
  );
  button.addEventListener('click', () => startSession({ kind: 'level', number }));
  return button;
}

function renderLevels(): void {
  const today = utcDate(new Date());
  const best = progress.daily[today];
  const par = dailyLevel(today).par;
  els.daily.textContent = `Daily ${today} ${starsLabel(best, par)}`.trim();
  els.daily.setAttribute('aria-label', best === undefined ? `Daily ${today}` : `Daily ${today}, ${plural(starsFor(best, par), 'star')}`);
  els.levelGrid.replaceChildren(...LEVELS.map((level, index) => levelButton(level, index + 1)));
}

function showLevels(): void {
  session = null;
  busy = false;
  epoch++;
  closeDialogs();
  view.setPreview(null);
  showScreen('levels');
  renderLevels();
  (els.levelGrid.querySelector<HTMLElement>(`[data-number="${lastNumber}"]:not(:disabled)`) ?? els.daily).focus();
}

function renderHud(current: Session): void {
  const best = bestOf(current.mode);
  els.swipes.textContent = String(swipeCount(current.state));
  els.par.textContent = String(current.level.par);
  els.best.textContent = best === undefined ? '-' : String(best);
}

/** Draws the settled board with its arrow and labels. */
function redraw(current: Session, message: string): void {
  const { state, level } = current;
  view.setBoard(state.board);
  view.setPreview(null);
  const next = level.tutorial && !isWon(state) ? solve(state.board) : null;
  const move = next?.status === 'solved' ? next.moves[0] : undefined;
  view.setGuide(move ? { from: { row: move.row, col: move.col }, dir: move.dir } : null);
  renderHud(current);
  const tiles = plural(tileCount(state.board), 'tile');
  const stones = stoneCount(state.board);
  els.board.setAttribute(
    'aria-label',
    `${titleOf(current.mode)} board, ${state.board.rows} rows by ${state.board.cols} columns, ${tiles}${stones ? ` and ${plural(stones, 'stone')}` : ''}. Arrow keys move the selection, Shift with an arrow key swipes it.`,
  );
  announce(`${message} ${plural(swipeCount(state), 'swipe')}, par ${level.par}.`);
}

function startSession(mode: Mode): void {
  const level = levelOf(mode);
  if (mode.kind === 'level') lastNumber = mode.number;
  const state = startLevel(level);
  session = { mode, level, state, startBest: bestOf(mode), dead: new Set() };
  busy = false;
  epoch++;
  closeDialogs();
  showScreen('game');
  els.title.textContent = titleOf(mode);
  els.hint.textContent = level.hint ?? '';
  els.hint.hidden = !level.hint;
  view.setSize(state.board.rows, state.board.cols);
  input.setSize(state.board.rows, state.board.cols);
  input.resetCursor();
  redraw(session, `${titleOf(mode)}.`);
  els.board.focus({ preventScroll: true });
}

/** Looks for a way to clear the board a slice at a time; true when there is none. */
async function stuckCheck(current: Session, token: number): Promise<boolean> {
  const run = startStuckSearch(current.state.board, current.dead);
  for (;;) {
    const verdict = run.step(CONFIG.stuckSliceStates);
    if (verdict !== 'pending') return verdict === 'dead';
    await sleep(0);
    if (token !== epoch) return false;
  }
}

/** Plays a swipe on the board; stops early if the board changed meanwhile. */
async function animate(outcome: Outcome, before: Board, after: Board, token: number): Promise<void> {
  const step = stepMs();
  if (outcome.kind === 'slide') {
    playMove();
    view.setBoard(after, { slide: outcome });
    await sleep(step);
  } else if (outcome.kind === 'merge') {
    playMove();
    view.setBoard(before, { into: outcome });
    await sleep(step / 2);
    if (token === epoch) view.setBoard(after, { bump: [outcome.to] });
    await sleep(step / 2);
  } else if (outcome.kind === 'clear') {
    playClear();
    view.setBoard(before, { pop: [outcome.from, outcome.to, ...outcome.broken] });
    await sleep(step);
    if (token === epoch) view.setBoard(after);
  }
}

async function handleSwipe(row: number, col: number, dir: Dir): Promise<void> {
  const current = session;
  if (!current || busy || dialog) return;
  const { state, outcome } = applySwipe(current.state, row, col, dir);
  if (outcome.kind === 'refused') {
    view.shake({ row, col });
    announce(outcomeText(outcome));
    return;
  }
  const before = current.state.board;
  current.state = state;
  const token = ++epoch;
  busy = true;
  view.setPreview(null);
  view.setGuide(null);
  renderHud(current);
  const stuck = isWon(state) ? Promise.resolve(false) : stuckCheck(current, token);
  await animate(outcome, before, state.board, token);
  if (token !== epoch) return;
  busy = false;
  redraw(current, outcomeText(outcome));
  if (isWon(state)) {
    await sleep(stepMs());
    if (token !== epoch) return;
    recordWin(current);
    playWin();
    showWin(current);
  } else if ((await stuck) && token === epoch) {
    showStuck();
  }
}

function recordWin(current: Session): void {
  const swipes = swipeCount(current.state);
  progress =
    current.mode.kind === 'level'
      ? recordSolve(progress, current.mode.number, levelKey(current.level), swipes)
      : recordDaily(progress, current.mode.date, swipes);
  saveProgress(progress);
}

function showWin(current: Session): void {
  const swipes = swipeCount(current.state);
  const stars = starsFor(swipes, current.level.par);
  const record = current.startBest === undefined || swipes < current.startBest;
  els.winTitle.textContent = `${titleOf(current.mode)} cleared`;
  els.winStars.textContent = starsText(stars);
  els.winStars.setAttribute('aria-label', plural(stars, 'star'));
  els.winSwipes.textContent = `Solved in ${plural(swipes, 'swipe')} (par ${current.level.par})`;
  els.winBest.textContent = record ? 'New best!' : `Best: ${bestOf(current.mode)}`;
  els.next.hidden = current.mode.kind !== 'level' || current.mode.number >= LEVELS.length;
  els.share.hidden = current.mode.kind !== 'daily';
  els.shareStatus.textContent = '';
  announce(`${titleOf(current.mode)} cleared in ${plural(swipes, 'swipe')}, par ${current.level.par}. ${plural(stars, 'star')}.`);
  openDialog(els.win, els.next.hidden ? els.replay : els.next);
}

function showStuck(): void {
  announce('Stuck: the board can no longer be cleared.');
  openDialog(els.stuck, els.stuckUndo);
}

/** Swaps the state for an earlier one and checks the board again. */
function rewind(change: (state: GameState) => GameState): void {
  const current = session;
  if (!current || dialog === els.win) return;
  const next = change(current.state);
  if (next === current.state) return;
  current.state = next;
  busy = false;
  closeDialogs();
  const token = ++epoch;
  redraw(current, 'Board restored.');
  els.board.focus({ preventScroll: true });
  void stuckCheck(current, token).then((dead) => dead && token === epoch && showStuck());
}

function runCommand(command: Command): void {
  if (command === 'mute') {
    toggleMuted();
    renderMute();
    return;
  }
  if (!session) return;
  if (command === 'back') showLevels();
  else rewind(command === 'undo' ? undo : restart);
}

async function share(): Promise<void> {
  const current = session;
  if (!current || current.mode.kind !== 'daily') return;
  const swipes = swipeCount(current.state);
  const outcome = await shareResult(
    resultText({ date: current.mode.date, swipes, par: current.level.par, stars: starsFor(swipes, current.level.par) }),
  );
  els.shareStatus.textContent =
    outcome === 'copied' ? 'Copied' : outcome === 'shared' ? 'Shared' : outcome === 'failed' ? 'Could not share or copy' : '';
}

function wireUp(): void {
  const setStepVar = () => document.documentElement.style.setProperty('--step-ms', `${stepMs()}ms`);
  setStepVar();
  reducedMotion.addEventListener('change', setStepVar);

  els.daily.addEventListener('click', () => startSession({ kind: 'daily', date: utcDate(new Date()) }));
  $('back').addEventListener('click', showLevels);
  $('win-levels').addEventListener('click', showLevels);
  $('undo').addEventListener('click', () => runCommand('undo'));
  $('restart').addEventListener('click', () => runCommand('restart'));
  $('stuck-undo').addEventListener('click', () => runCommand('undo'));
  $('retry').addEventListener('click', () => runCommand('restart'));
  els.replay.addEventListener('click', () => session && startSession(session.mode));
  els.next.addEventListener('click', () => {
    if (session?.mode.kind === 'level') startSession({ kind: 'level', number: session.mode.number + 1 });
  });
  els.share.addEventListener('click', () => void share());
  els.mute.addEventListener('click', () => runCommand('mute'));

  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, unlockAudio, { capture: true });
  }

  dropLegacyScores();
  renderMute();
  renderLevels();
}

wireUp();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Offline support is optional; the game works without it.
    });
  });
}
