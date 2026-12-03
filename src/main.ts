import './style.css';
import { isMuted, playClear, playMove, playWin, toggleMuted, unlockAudio } from './audio.ts';
import { CONFIG } from './config.ts';
import { type Board, cellAt, type Dir, EMPTY, type Level, levelKey, type Pos, stoneCount, tileCount, wallCount } from './engine/board.ts';
import { dailyIndex, dailyStreak, msUntilNextDaily, utcDate } from './engine/daily.ts';
import { applySwipe, type GameState, isWon, markHinted, previewSwipe, restart, starsFor, starsOf, startLevel, swipeCount, undo } from './engine/game.ts';
import { RULES } from './engine/rules.ts';
import { solve, startSolve, startStuckSearch } from './engine/solver.ts';
import type { Outcome } from './engine/swipe.ts';
import { buzz } from './haptics.ts';
import { attachInput, type Command } from './input.ts';
import { DAILY_POOL } from './levels/daily-pool.ts';
import { LEVELS } from './levels/levels.ts';
import { levelState, nextLevel, recordDaily, recordSolve } from './progress.ts';
import { BoardView } from './render.ts';
import { resultText, shareResult } from './share.ts';
import { dropLegacyScores, loadProgress, saveProgress } from './storage.ts';
import { cellText, clockText, hintCostText, hintMoveText, lineUnder, outcomeText, plural, starsText, streakText } from './text.ts';
import { checkDue, stampText, updateAction } from './update.ts';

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
  dailyNext: $('daily-next'),
  game: $('game'),
  board: $('board'),
  grid: $('grid'),
  title: $('game-title'),
  swipes: $('swipes'),
  par: $('par'),
  best: $('best'),
  hint: $('hint'),
  note: $('note'),
  showHint: $('show-hint'),
  live: $('live'),
  mute: $('mute'),
  win: $('win'),
  winTitle: $('win-title'),
  winStars: $('win-stars'),
  winSwipes: $('win-swipes'),
  winHint: $('win-hint'),
  winBest: $('win-best'),
  next: $('next'),
  replay: $('replay'),
  share: $('share'),
  shareStatus: $('share-status'),
  stuck: $('stuck'),
  stamp: $('stamp'),
  update: $('update'),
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
    if (session) announce(`Row ${row + 1}, column ${col + 1}: ${cellText(cellAt(session.state.board, row, col))}.`);
  },
  onCommand: runCommand,
});

let progress = loadProgress();
let session: Session | null = null;
let lastNumber = 1;
/** Bumped whenever the board changes under an animation, a stuck check or a hint search, so a late one gives up. */
let epoch = 0;
/** Bumped by each hint request, so only the newest search shows its result. */
let hintRequest = 0;
/** Clearing swipes in a row so far, which the clear's note climbs with. */
let clearChain = 0;
let countdown: number | undefined;
let busy = false;
let dialog: HTMLElement | null = null;
/** Whether a service worker already controlled this page when it loaded; a first install is not an update. */
const hadController = 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null;
/** A new version is waiting to be taken: the reload is offered, and happens on the next level select. */
let updatePending = false;
let reloaded = false;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const stepMs = () => (reducedMotion.matches ? CONFIG.stepMs / 3 : CONFIG.stepMs);

const dailyLevel = (date: string): Level => DAILY_POOL[dailyIndex(date, DAILY_POOL.length)];
const levelOf = (mode: Mode): Level => (mode.kind === 'level' ? LEVELS[mode.number - 1] : dailyLevel(mode.date));
const titleOf = (mode: Mode): string => (mode.kind === 'level' ? `Level ${mode.number}` : `Daily ${mode.date}`);
const bestOf = (mode: Mode): number | undefined =>
  mode.kind === 'level' ? progress.best[levelKey(levelOf(mode))] : progress.daily[mode.date];

/** The most stars earned on a level or daily, from the saved stars or else from the best swipes. */
function savedStars(mode: Mode): number | undefined {
  const best = bestOf(mode);
  const saved = mode.kind === 'level' ? progress.stars[levelKey(levelOf(mode))] : progress.dailyStars[mode.date];
  return saved ?? (best === undefined ? undefined : starsFor(best, levelOf(mode).par));
}

function announce(text: string): void {
  els.live.textContent = text;
}

function showScreen(name: 'levels' | 'game'): void {
  els.levels.hidden = name !== 'levels';
  els.game.hidden = name !== 'game';
  if (name === 'game') clearInterval(countdown);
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
  els.game.inert = false;
}

function renderMute(): void {
  els.mute.textContent = isMuted() ? 'Sound off' : 'Sound on';
  els.mute.setAttribute('aria-pressed', String(isMuted()));
}

const starsLabel = (stars: number | undefined): string => (stars === undefined ? '' : starsText(stars));

function levelButton(number: number): HTMLButtonElement {
  const state = levelState(progress, number);
  const stars = savedStars({ kind: 'level', number });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'level';
  button.disabled = state === 'locked';
  button.dataset.number = String(number);
  button.dataset.state = state;
  const mark = document.createElement('span');
  mark.className = 'stars';
  mark.textContent = state === 'locked' ? '' : starsLabel(stars);
  button.append(String(number), mark);
  button.setAttribute('aria-label', `Level ${number}, ${state === 'solved' && stars !== undefined ? `solved, ${plural(stars, 'star')}` : state}`);
  button.addEventListener('click', () => startSession({ kind: 'level', number }));
  return button;
}

/** The Daily button's label and the line under it: the countdown once today's is solved. */
function renderDaily(): void {
  const now = new Date();
  const today = utcDate(now);
  const stars = savedStars({ kind: 'daily', date: today });
  const streak = dailyStreak(Object.keys(progress.daily), today);
  const title = document.createElement('span');
  title.textContent = `Daily ${today} ${starsLabel(stars)}`.trim();
  const streakLine = document.createElement('span');
  streakLine.className = 'streak';
  streakLine.textContent = streak > 0 ? streakText(streak) : '';
  els.daily.replaceChildren(title, streakLine);
  els.daily.setAttribute(
    'aria-label',
    [`Daily ${today}`, stars === undefined ? '' : plural(stars, 'star'), streak > 0 ? streakText(streak) : ''].filter(Boolean).join(', '),
  );
  clearInterval(countdown);
  els.dailyNext.hidden = stars === undefined;
  if (stars === undefined) return;
  const tick = () => {
    const moment = new Date();
    if (utcDate(moment) !== today) renderDaily();
    else els.dailyNext.textContent = `Next daily in ${clockText(msUntilNextDaily(moment))}`;
  };
  tick();
  countdown = setInterval(tick, 1000);
}

function renderLevels(): void {
  renderDaily();
  els.levelGrid.replaceChildren(...LEVELS.map((_, index) => levelButton(index + 1)));
}

/** A new version took over: reload on the level select, else offer the reload. */
function applyUpdate(): void {
  const action = updateAction(hadController, els.levels.hidden ? 'play' : 'levels', reloaded);
  if (action === 'reload') {
    reloaded = true;
    location.reload();
  } else if (action === 'prompt') {
    els.update.hidden = false;
  }
}

function showLevels(): void {
  session = null;
  busy = false;
  epoch++;
  clearChain = 0;
  closeDialogs();
  els.stuck.hidden = true;
  view.setPreview(null);
  showScreen('levels');
  if (updatePending) applyUpdate();
  renderLevels();
  (els.levelGrid.querySelector<HTMLElement>(`[data-number="${lastNumber}"]:not(:disabled)`) ?? els.daily).focus();
}

function renderHud(current: Session): void {
  const best = bestOf(current.mode);
  els.swipes.textContent = String(swipeCount(current.state));
  els.par.textContent = String(current.level.par);
  els.best.textContent = best === undefined ? '-' : String(best);
}

/** Shows the line under the board: a hint's message and what a hint costs. */
function renderNote(current: Session, message = ''): void {
  const text = [message, current.state.hinted ? hintCostText(RULES.hintStarCap) : ''].filter(Boolean).join(' ');
  els.note.textContent = text;
  els.note.hidden = text === '';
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
  renderNote(current);
  const [stones, walls] = [stoneCount(state.board), wallCount(state.board)];
  const contents = [plural(tileCount(state.board), 'tile'), stones > 0 && plural(stones, 'stone'), walls > 0 && plural(walls, 'wall')].filter(Boolean);
  els.board.setAttribute(
    'aria-label',
    `${titleOf(current.mode)} board, ${state.board.rows} rows by ${state.board.cols} columns, ${contents.join(', ')}. Arrow keys move the selection, Shift with an arrow key swipes it.`,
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
  clearChain = 0;
  closeDialogs();
  els.stuck.hidden = true;
  showScreen('game');
  els.title.textContent = titleOf(mode);
  els.showHint.hidden = !!level.tutorial;
  const line = lineUnder(level, state.board);
  els.hint.textContent = line;
  els.hint.hidden = line === '';
  view.setSize(state.board.rows, state.board.cols);
  input.setSize(state.board.rows, state.board.cols);
  input.resetCursor();
  redraw(session, `${titleOf(mode)}.`);
  els.board.focus({ preventScroll: true });
}

/** Shows or hides the stuck banner, announcing it when it appears. */
function setStuck(stuck: boolean): void {
  if (stuck && els.stuck.hidden) announce('Stuck: the numbers left can no longer be cleared. Undo or retry.');
  els.stuck.hidden = !stuck;
}

/** Looks for a way to win a slice at a time; true when there is none. */
async function stuckCheck(current: Session, token: number): Promise<boolean> {
  const run = startStuckSearch(current.state.board, current.dead);
  for (;;) {
    const verdict = run.step(CONFIG.stuckSliceStates);
    if (verdict !== 'pending') return verdict === 'dead';
    await sleep(0);
    if (token !== epoch) return false;
  }
}

/** A board with the tile at `from` taken off, as it looks once that tile has travelled away. */
const without = (board: Board, from: Pos): Board => ({ ...board, cells: board.cells.map((cell, i) => (i === from.row * board.cols + from.col ? EMPTY : cell)) });

/** Plays a swipe on the board; stops early if the board changed meanwhile. */
async function animate(outcome: Outcome, before: Board, after: Board, token: number, chain: number): Promise<void> {
  const step = stepMs();
  if (outcome.kind === 'slide') {
    playMove();
    view.setBoard(after, { slide: outcome });
    await sleep(step);
  } else if (outcome.kind === 'clear') {
    let shown = before;
    if (outcome.slid) {
      playMove();
      view.setBoard(before, { into: outcome });
      await sleep(step / 2);
      shown = without(before, outcome.from);
    }
    playClear(chain);
    buzz('clear');
    view.setBoard(shown, { pop: [...(outcome.slid ? [] : [outcome.from]), outcome.to, ...outcome.broken] });
    await sleep(step);
    if (token === epoch) view.setBoard(after, { thaw: outcome.thawed });
  } else if (outcome.kind !== 'refused') {
    playMove();
    view.setBoard(before, { into: outcome });
    await sleep(step / 2);
    if (token === epoch) view.setBoard(after, { bump: [outcome.to] });
    await sleep(step / 2);
  }
}

async function handleSwipe(row: number, col: number, dir: Dir): Promise<void> {
  const current = session;
  if (!current || busy || dialog) return;
  const { state, outcome } = applySwipe(current.state, row, col, dir);
  if (outcome.kind === 'refused') {
    clearChain = 0;
    view.shake({ row, col });
    buzz('refused');
    announce(outcomeText(outcome));
    return;
  }
  const before = current.state.board;
  const chain = clearChain;
  clearChain = outcome.kind === 'clear' ? chain + 1 : 0;
  current.state = state;
  const token = ++epoch;
  busy = true;
  view.setPreview(null);
  view.setGuide(null);
  renderHud(current);
  const stuck = isWon(state) ? Promise.resolve(false) : stuckCheck(current, token);
  await animate(outcome, before, state.board, token, chain);
  if (token !== epoch) return;
  busy = false;
  redraw(current, outcomeText(outcome));
  if (isWon(state)) {
    await sleep(stepMs());
    if (token !== epoch) return;
    setStuck(false);
    recordWin(current);
    playWin();
    showWin(current);
  } else {
    const dead = await stuck;
    if (token === epoch) setStuck(dead);
  }
}

function recordWin(current: Session): void {
  const swipes = swipeCount(current.state);
  const stars = Math.max(starsOf(current.state), savedStars(current.mode) ?? 0);
  progress =
    current.mode.kind === 'level'
      ? recordSolve(progress, current.mode.number, levelKey(current.level), swipes, stars)
      : recordDaily(progress, current.mode.date, swipes, stars);
  saveProgress(progress);
}

/** The level the win dialog's Next goes to: the next open one not yet solved. */
const nextTarget = (mode: Mode): number | undefined => (mode.kind === 'level' ? nextLevel(progress, mode.number, LEVELS.length) : undefined);

/** Fills the win dialog's stars, the earned ones landing one after another (at once under reduced motion). */
function landStars(stars: number): void {
  const spans = [0, 1, 2].map((i) => {
    const star = document.createElement('span');
    star.className = i < stars ? 'star earned' : 'star';
    star.textContent = i < stars ? '★' : '☆';
    star.style.setProperty('--order', String(i));
    return star;
  });
  els.winStars.replaceChildren(...spans);
}

function showWin(current: Session): void {
  const swipes = swipeCount(current.state);
  const stars = starsOf(current.state);
  const record = current.startBest === undefined || swipes < current.startBest;
  els.winTitle.textContent = `${titleOf(current.mode)} cleared`;
  landStars(stars);
  els.winStars.setAttribute('aria-label', plural(stars, 'star'));
  els.winSwipes.textContent = `Solved in ${plural(swipes, 'swipe')} (par ${current.level.par})`;
  els.winHint.textContent = hintCostText(RULES.hintStarCap);
  els.winHint.hidden = !current.state.hinted;
  els.winBest.textContent = record ? 'New best!' : `Best: ${bestOf(current.mode)}`;
  els.next.hidden = nextTarget(current.mode) === undefined;
  els.share.hidden = current.mode.kind !== 'daily';
  els.shareStatus.textContent = '';
  announce(`${titleOf(current.mode)} cleared in ${plural(swipes, 'swipe')}, par ${current.level.par}. ${plural(stars, 'star')}.`);
  openDialog(els.win, els.next.hidden ? els.replay : els.next);
}

/** Looks for the shortest solution a slice at a time and points an arrow at its first swipe. */
async function showHint(): Promise<void> {
  const current = session;
  if (!current || busy || dialog || current.level.tutorial || isWon(current.state)) return;
  const token = epoch;
  const request = ++hintRequest;
  const run = startSolve(current.state.board, undefined, current.dead);
  for (;;) {
    const result = run.step(CONFIG.hintSliceStates);
    if (result !== 'pending') {
      const move = result.status === 'solved' ? result.moves[0] : undefined;
      if (move) {
        current.state = markHinted(current.state);
        view.setGuide({ from: { row: move.row, col: move.col }, dir: move.dir });
        renderNote(current);
        announce(hintMoveText(move.row, move.col, move.dir));
      } else {
        const message =
          result.status === 'unsolvable' ? 'The numbers left can no longer be cleared. Undo to go back.' : 'No hint is available for this board.';
        renderNote(current, message);
        announce(message);
      }
      return;
    }
    await sleep(0);
    if (token !== epoch || request !== hintRequest) return;
  }
}

/** Swaps the state for an earlier one and checks the board again. */
function rewind(change: (state: GameState) => GameState): void {
  const current = session;
  if (!current || dialog === els.win) return;
  const next = change(current.state);
  if (next === current.state) return;
  current.state = next;
  busy = false;
  clearChain = 0;
  closeDialogs();
  const token = ++epoch;
  redraw(current, 'Board restored.');
  els.board.focus({ preventScroll: true });
  void stuckCheck(current, token).then((dead) => token === epoch && setStuck(dead));
}

function runCommand(command: Command): void {
  if (command === 'mute') {
    toggleMuted();
    renderMute();
    return;
  }
  if (!session) return;
  if (command === 'back') showLevels();
  else if (command === 'hint') void showHint();
  else rewind(command === 'undo' ? undo : restart);
}

async function share(): Promise<void> {
  const current = session;
  if (!current || current.mode.kind !== 'daily') return;
  const { date } = current.mode;
  const outcome = await shareResult(
    resultText({
      date,
      swipes: swipeCount(current.state),
      par: current.level.par,
      stars: starsOf(current.state),
      streak: dailyStreak(Object.keys(progress.daily), date),
    }),
  );
  els.shareStatus.textContent =
    outcome === 'copied' ? 'Copied' : outcome === 'shared' ? 'Shared' : outcome === 'failed' ? 'Could not share or copy' : '';
}

function wireUp(): void {
  const setStepVar = () => document.documentElement.style.setProperty('--step-ms', `${stepMs()}ms`);
  setStepVar();
  document.documentElement.style.setProperty('--star-ms', `${CONFIG.starLandMs}ms`);
  reducedMotion.addEventListener('change', setStepVar);

  els.daily.addEventListener('click', () => startSession({ kind: 'daily', date: utcDate(new Date()) }));
  $('back').addEventListener('click', showLevels);
  $('win-levels').addEventListener('click', showLevels);
  $('undo').addEventListener('click', () => runCommand('undo'));
  $('restart').addEventListener('click', () => runCommand('restart'));
  els.showHint.addEventListener('click', () => runCommand('hint'));
  $('stuck-undo').addEventListener('click', () => runCommand('undo'));
  $('retry').addEventListener('click', () => runCommand('restart'));
  els.replay.addEventListener('click', () => session && startSession(session.mode));
  els.next.addEventListener('click', () => {
    const number = session ? nextTarget(session.mode) : undefined;
    if (number !== undefined) startSession({ kind: 'level', number });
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

els.stamp.textContent = stampText(__APP_VERSION__, __APP_COMMIT__);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    updatePending = true;
    applyUpdate();
  });
  els.update.addEventListener('click', () => location.reload());
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((registration) => {
        let lastCheck = Date.now();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible' || !checkDue(Date.now(), lastCheck, CONFIG.updateCheckMs)) return;
          lastCheck = Date.now();
          registration.update().catch(() => {
            // Offline: the next return to the page tries again.
          });
        });
      })
      .catch(() => {
        // Offline support is optional; the game works without it.
      });
  });
}
