import './style.css';
import { isMuted, playClear, playMove, playThud, playWin, toggleMuted, unlockAudio } from './audio.ts';
import { CONFIG } from './config.ts';
import { type Board, cellAt, type Dir, EMPTY, type Level, levelKey, type Pos, stoneCount, tileCount, wallCount } from './engine/board.ts';
import { dailyIndex, dailyStreak, msUntilNextDaily, utcDate } from './engine/daily.ts';
import { isTrick, type Stage, STAGES, stageConfig, TRICK_SHOTS } from './engine/tumble-stages.ts';
import { advance, burning, canDrop, clampDropX, discsLeft, startTumble, throwDisc, throwPath, tumbleStars, type TumbleEvent, type TumbleState } from './engine/tumble.ts';
import { applyFlowSwipe, type FlowState, flowGoal, roundToRecord, startFlow } from './engine/flow.ts';
import { applySwipe, type GameState, isWon, markHinted, restart, starsFor, starsOf, startLevel, swipeCount, undo } from './engine/game.ts';
import { RULES } from './engine/rules.ts';
import { solve, startSolve, startStuckSearch } from './engine/solver.ts';
import { applyOutcome, type Outcome, outcomeOf } from './engine/swipe.ts';
import { buzz } from './haptics.ts';
import { attachInput, type Command } from './input.ts';
import { DAILY_POOL } from './levels/daily-pool.ts';
import { LEVELS } from './levels/levels.ts';
import { levelState, nextLevel, nextStage, nextTrick, recordDaily, recordEndless, recordFlow, recordSolve, recordStage, recordTrick, stageState, trickState, tumbleStarCount } from './progress.ts';
import { BoardView } from './render.ts';
import { type Aim, aimThrow, cancelAim, fullPullPx, type KeyAim, keyThrow, moveAim, ownsAim, powerKeyAim, startAim, startKeyAim, type Throw, turnKeyAim } from './tumble-aim.ts';
import { type AimView, TumbleView } from './tumble-view.ts';
import { resultText, shareResult } from './share.ts';
import { dropLegacyScores, loadProgress, saveProgress } from './storage.ts';
import {
  burstText,
  cellText,
  clockText,
  dangerText,
  discsLeftText,
  dropText,
  flowTotalsText,
  hintCostText,
  hintMoveText,
  aimText,
  holdText,
  jarLabelText,
  lineUnder,
  lostTitleText,
  mergeText,
  obstaclesText,
  outcomeText,
  plural,
  roundNoticeText,
  STAGE_RULES,
  stageGoalText,
  stageLabel,
  stageLeftOverText,
  stageMadeText,
  stageOpenText,
  starsText,
  streakText,
  trickLabel,
  trickOpenText,
  TUMBLE_RULES,
  tumbleButtonLabel,
  tumbleStarsText,
  tumbleTotalsText,
} from './text.ts';
import { checkDue, createUpdateState, stampText } from './update.ts';
import type { UpdateAction } from './update.ts';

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
  flow: $('flow'),
  tumble: $('tumble'),
  stages: $('stages'),
  stageGrid: $('stage-grid'),
  trickGrid: $('trick-grid'),
  endless: $('endless'),
  game: $('game'),
  back: $('back'),
  board: $('board'),
  grid: $('grid'),
  title: $('game-title'),
  levelStats: $('level-stats'),
  swipes: $('swipes'),
  par: $('par'),
  best: $('best'),
  flowStats: $('flow-stats'),
  flowRound: $('flow-round'),
  flowTens: $('flow-tens'),
  flowBest: $('flow-best'),
  flowNotice: $('flow-notice'),
  stageGoal: $('stage-goal'),
  stageStats: $('stage-stats'),
  stageLeft: $('stage-left'),
  stageChipNext: $('stage-chip-next'),
  stageChipLater: $('stage-chip-later'),
  tumbleStats: $('tumble-stats'),
  tumbleScore: $('tumble-score'),
  tumbleBest: $('tumble-best'),
  tumbleTens: $('tumble-tens'),
  tumbleNext: $('tumble-next'),
  jar: $('jar'),
  jarCanvas: $<HTMLCanvasElement>('jar-canvas'),
  tumbleRules: $('tumble-rules'),
  tumbleOver: $('tumble-over'),
  tumbleOverScore: $('tumble-over-score'),
  tumbleOverSummary: $('tumble-over-summary'),
  tumbleOverBest: $('tumble-over-best'),
  tumbleAgain: $('tumble-again'),
  stageWon: $('stage-won'),
  stageWonTitle: $('stage-won-title'),
  stageWonStars: $('stage-won-stars'),
  stageWonLeft: $('stage-won-left'),
  stageNext: $('stage-next'),
  stageReplay: $('stage-replay'),
  stageLost: $('stage-lost'),
  stageLostTitle: $('stage-lost-title'),
  stageLostMade: $('stage-lost-made'),
  stageRetry: $('stage-retry'),
  hint: $('hint'),
  note: $('note'),
  showHint: $('show-hint'),
  undo: $('undo'),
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
  lost: $('lost'),
  lostRound: $('lost-round'),
  lostSummary: $('lost-summary'),
  lostBest: $('lost-best'),
  lostAgain: $('lost-again'),
  stuck: $('stuck'),
  stamp: $('stamp'),
  update: $('update'),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const view = new BoardView(els.board, els.grid);
const tumbleView = new TumbleView(els.jarCanvas, () => reducedMotion.matches);
const input = attachInput(els.board, els.grid, {
  enabled: () => playing() !== null && !busy && dialog === null,
  onPreview: (from, dir) => {
    const board = playing();
    view.setPreview(board && dir ? { from, dir, outcome: outcomeOf(board, from.row, from.col, dir) } : null);
  },
  onSwipe: (row, col, dir) => void (flow ? handleFlowSwipe(row, col, dir) : handleSwipe(row, col, dir)),
  onCursor: (row, col) => {
    view.setCursor(row, col);
    const board = playing();
    if (board) announce(`Row ${row + 1}, column ${col + 1}: ${cellText(cellAt(board, row, col))}.`);
  },
  onCommand: runCommand,
});

let progress = loadProgress();
let session: Session | null = null;
/** The Flow run in play; at most one of `session` and `flow` is set. */
let flow: FlowState | null = null;
/** The best Flow round saved when the run began. */
let flowStartBest = 0;
/** The Tumble run in play; at most one of `session`, `flow` and `tumble` is set. */
let tumble: TumbleState | null = null;
/** The stage the Tumble run plays; null in the endless jar. */
let tumbleStage: Stage | null = null;
/** The stage or trick shot last opened, which the stage grid focuses on return. */
let lastStage = { trick: false, number: 1 };
/** The best endless score saved when the run began. */
let endlessStartBest = 0;
/** Frame times of the run's end: when it was first seen, when its dialog is due, and whether it has shown. */
let endSeen = 0;
let endDue = 0;
let endShown = false;
/** Goal progress already spoken, and what is waiting to be spoken after a drop's results settle. */
let spokenMade = 0;
const speech = new Map<string, string>();
let speechTimer: number | undefined;
/** Where the held disc hangs, in jar units, the pointer's gesture while one is down, and the release waiting for the cooldown, if any. */
let aimX = RULES.tumble.jarWidth / 2;
let queuedThrow: { readonly x: number; readonly vx: number; readonly vy: number } | null = null;
let aim: Aim | null = null;
/** The throw the keys have aimed; null while the disc is only being placed. */
let keyAim: KeyAim | null = null;
/** The direction and power last put into words, and the timer that waits for the aim to rest before saying them. */
let aimSpoken = '';
let aimTimer: number | undefined;
/** The preview of the stretched throw, kept while its inputs stay the same. */
let previewKey = '';
let preview: AimView['path'] = null;
let frameRequest = 0;
let lastFrame = 0;
let stepDebt = 0;
let lastThud = 0;
let noticeTimer: number | undefined;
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
/** A page loaded with no service worker controlling it is a first install, not an update. */
const updates = createUpdateState('serviceWorker' in navigator && navigator.serviceWorker.controller !== null);

/** The board in play, a level's or a Flow run's. */
const playing = (): Board | null => session?.state.board ?? flow?.board ?? null;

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

function showScreen(name: 'levels' | 'stages' | 'game'): void {
  els.levels.hidden = name !== 'levels';
  els.stages.hidden = name !== 'stages';
  els.game.hidden = name !== 'game';
  if (name !== 'levels') clearInterval(countdown);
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
  els.lost.hidden = true;
  els.tumbleOver.hidden = true;
  els.stageWon.hidden = true;
  els.stageLost.hidden = true;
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
  title.textContent = 'Daily';
  const date = document.createElement('span');
  date.className = 'when';
  date.textContent = `${today} ${starsLabel(stars)}`.trim();
  const streakLine = document.createElement('span');
  streakLine.className = 'streak';
  streakLine.textContent = streak > 0 ? streakText(streak) : '';
  els.daily.replaceChildren(title, date, streakLine);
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

function renderFlow(): void {
  const title = document.createElement('span');
  title.textContent = 'Flow';
  const best = document.createElement('span');
  best.className = 'streak';
  best.textContent = progress.flowBest > 0 ? `Best ${progress.flowBest}` : '';
  els.flow.replaceChildren(title, best);
  els.flow.setAttribute('aria-label', progress.flowBest > 0 ? `Flow, best round ${progress.flowBest}` : 'Flow');
}

function renderTumble(): void {
  const won = tumbleStarCount(progress, STAGES.length, TRICK_SHOTS.length);
  const total = 3 * (STAGES.length + TRICK_SHOTS.length);
  const title = document.createElement('span');
  title.textContent = 'Tumble';
  const stars = document.createElement('span');
  stars.className = 'streak';
  stars.textContent = won > 0 ? tumbleStarsText(won, total) : '';
  els.tumble.replaceChildren(title, stars);
  els.tumble.setAttribute('aria-label', tumbleButtonLabel(won, total));
}

function stageButton(stage: Stage): HTMLButtonElement {
  const trick = isTrick(stage);
  const state = trick ? trickState(progress, stage.number) : stageState(progress, stage.number);
  const stars = (trick ? progress.trickStars : progress.tumbleStars)[stage.number];
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'level';
  button.disabled = state === 'locked';
  button.dataset.number = String(stage.number);
  button.dataset.state = state;
  const mark = document.createElement('span');
  mark.className = 'stars';
  mark.textContent = state === 'locked' ? '' : starsLabel(stars);
  button.append(stage.name ?? String(stage.number), mark);
  button.setAttribute('aria-label', stage.name === undefined ? stageLabel(stage.number, state, stars) : trickLabel(stage.name, state, stars));
  button.addEventListener('click', () => beginTumble(stage));
  return button;
}

/** Tumble's stage grid and the Endless button with its saved best score. */
function renderStages(): void {
  els.stageGrid.replaceChildren(...STAGES.map(stageButton));
  els.trickGrid.replaceChildren(...TRICK_SHOTS.map(stageButton));
  const title = document.createElement('span');
  title.textContent = 'Endless';
  const best = document.createElement('span');
  best.className = 'streak';
  best.textContent = progress.tumbleBest > 0 ? `Best ${progress.tumbleBest}` : '';
  els.endless.replaceChildren(title, best);
  els.endless.setAttribute('aria-label', progress.tumbleBest > 0 ? `Endless, best score ${progress.tumbleBest}` : 'Endless');
}

function renderLevels(): void {
  renderDaily();
  renderFlow();
  renderTumble();
  els.levelGrid.replaceChildren(...LEVELS.map((_, index) => levelButton(index + 1)));
}

function takeUpdate(action: UpdateAction): void {
  if (action === 'reload') {
    location.reload();
  } else if (action === 'prompt') {
    els.update.hidden = false;
    announce('New version ready. It loads when you return to the levels.');
  }
}

function showStages(): void {
  session = null;
  flow = null;
  stopTumble();
  clearTimeout(noticeTimer);
  busy = false;
  epoch++;
  closeDialogs();
  showScreen('stages');
  takeUpdate(updates.levelsShown());
  renderStages();
  const grid = lastStage.trick ? els.trickGrid : els.stageGrid;
  (grid.querySelector<HTMLElement>(`[data-number="${lastStage.number}"]:not(:disabled)`) ?? els.stageGrid.querySelector<HTMLElement>(':not(:disabled)') ?? els.endless).focus();
}

function showLevels(): void {
  session = null;
  flow = null;
  stopTumble();
  clearTimeout(noticeTimer);
  busy = false;
  epoch++;
  clearChain = 0;
  closeDialogs();
  els.stuck.hidden = true;
  view.setPreview(null);
  showScreen('levels');
  takeUpdate(updates.levelsShown());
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

/** Shows the game screen's parts for a level or for Flow. */
function setFlowScreen(on: boolean): void {
  clearTimeout(noticeTimer);
  els.back.textContent = 'Levels';
  els.board.hidden = false;
  els.stageStats.hidden = true;
  els.tumbleStats.hidden = true;
  els.jar.hidden = true;
  els.tumbleRules.hidden = true;
  els.flowNotice.textContent = '';
  els.levelStats.hidden = on;
  els.flowStats.hidden = !on;
  els.flowNotice.hidden = !on;
  els.undo.hidden = on;
  els.showHint.hidden = on;
  els.hint.hidden = true;
  els.note.hidden = true;
}

function startSession(mode: Mode): void {
  stopTumble();
  const level = levelOf(mode);
  if (mode.kind === 'level') lastNumber = mode.number;
  const state = startLevel(level);
  session = { mode, level, state, startBest: bestOf(mode), dead: new Set() };
  flow = null;
  setFlowScreen(false);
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

function renderFlowHud(state: FlowState): void {
  els.flowRound.textContent = String(state.round);
  els.flowTens.textContent = `${state.tens} / ${flowGoal(state.round)}`;
  els.flowBest.textContent = progress.flowBest > 0 ? String(progress.flowBest) : '-';
}

/** Draws the settled board of a Flow run with its labels. */
function redrawFlow(state: FlowState, message: string, drop?: Pos): void {
  view.setBoard(state.board, drop ? { drop: [drop] } : {});
  view.setPreview(null);
  view.setGuide(null);
  renderFlowHud(state);
  els.board.setAttribute(
    'aria-label',
    `Flow board, ${state.board.rows} rows by ${state.board.cols} columns, ${plural(tileCount(state.board), 'tile')}. Make tens; a swipe that makes none drops a new tile. Arrow keys move the selection, Shift with an arrow key swipes it.`,
  );
  announce(message);
}

/** Starts a new Flow run from a fresh seed. */
function beginFlow(): void {
  stopTumble();
  session = null;
  flow = startFlow(crypto.getRandomValues(new Uint32Array(1))[0]);
  flowStartBest = progress.flowBest;
  busy = false;
  epoch++;
  clearChain = 0;
  closeDialogs();
  els.stuck.hidden = true;
  showScreen('game');
  setFlowScreen(true);
  els.title.textContent = 'Flow';
  view.setSize(flow.board.rows, flow.board.cols);
  input.setSize(flow.board.rows, flow.board.cols);
  input.resetCursor();
  redrawFlow(flow, `Flow. Round 1: ${flowGoal(1)} tens.`);
  els.board.focus({ preventScroll: true });
}

function saveFlowRound(round: number): void {
  progress = recordFlow(progress, round);
  saveProgress(progress);
}

/** Shows a line under the board for a while; the live region says it too. */
function showNotice(text: string): void {
  els.flowNotice.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    els.flowNotice.textContent = '';
  }, CONFIG.flowNoticeMs);
}

function showLost(state: FlowState): void {
  els.lostRound.textContent = `Round ${state.round}`;
  els.lostSummary.textContent = flowTotalsText(state.totalTens, state.swipes);
  els.lostBest.textContent = state.round > flowStartBest ? 'New best round!' : `Best round: ${progress.flowBest}`;
  announce(`Board full. Round ${state.round}: ${flowTotalsText(state.totalTens, state.swipes)}`);
  openDialog(els.lost, els.lostAgain);
}

async function handleFlowSwipe(row: number, col: number, dir: Dir): Promise<void> {
  const current = flow;
  if (!current || busy || dialog) return;
  const step = applyFlowSwipe(current, row, col, dir);
  const { outcome, state, drop } = step;
  if (outcome.kind === 'refused') {
    clearChain = 0;
    view.shake({ row, col });
    buzz('refused');
    announce(outcomeText(outcome));
    return;
  }
  const chain = clearChain;
  clearChain = outcome.kind === 'clear' ? chain + 1 : 0;
  flow = state;
  const reached = roundToRecord(step);
  if (reached !== null) saveFlowRound(reached);
  const token = ++epoch;
  busy = true;
  view.setPreview(null);
  renderFlowHud(state);
  await animate(outcome, current.board, applyOutcome(current.board, outcome), token, chain);
  if (token !== epoch) return;
  const message = [
    outcomeText(outcome),
    drop && dropText(drop.digit, drop.pos.row, drop.pos.col),
    step.roundWon && roundNoticeText(state.round - 1, flowGoal(state.round)),
  ]
    .filter(Boolean)
    .join(' ');
  redrawFlow(state, message, drop?.pos);
  busy = state.over;
  if (step.roundWon) showNotice(roundNoticeText(state.round - 1, flowGoal(state.round)));
  if (state.over) {
    await sleep(stepMs());
    if (token === epoch) showLost(state);
  }
}

const hueOf = (n: number): string => String((n * 47) % 360);

function setChip(chip: HTMLElement, n: number): void {
  chip.textContent = n > 0 ? String(n) : '';
  chip.style.setProperty('--hue', hueOf(n));
}

/** Draws the Tumble HUD from the run: a stage's goal, discs left and next discs, or the endless score. */
function renderTumbleHud(state: TumbleState): void {
  if (tumbleStage) {
    els.stageGoal.textContent = stageGoalText(tumbleStage.goal, state.made);
    els.stageLeft.textContent = String(discsLeft(state));
    setChip(els.stageChipNext, state.next);
    setChip(els.stageChipLater, state.later);
    return;
  }
  const best = Math.max(progress.tumbleBest, state.score);
  els.tumbleScore.textContent = String(state.score);
  els.tumbleBest.textContent = best > 0 ? String(best) : '-';
  els.tumbleTens.textContent = String(state.tens);
  setChip(els.tumbleNext, state.next);
}

/** Stops Tumble's loop and forgets the run, so nothing of it reaches a screen that has moved on. */
function stopTumble(): void {
  cancelAnimationFrame(frameRequest);
  clearTimeout(speechTimer);
  clearTimeout(aimTimer);
  speechTimer = undefined;
  aimTimer = undefined;
  speech.clear();
  tumble = null;
  tumbleStage = null;
  queuedThrow = null;
  previewKey = '';
  aim = null;
  keyAim = null;
  aimSpoken = '';
  epoch++;
}

/** Starts a run of `stage` from its fixed seed, or an endless run from a fresh one when `stage` is null. */
function beginTumble(stage: Stage | null): void {
  stopTumble();
  session = null;
  flow = null;
  tumbleStage = stage;
  tumble = stage ? startTumble(stage.seed, stageConfig(stage)) : startTumble(crypto.getRandomValues(new Uint32Array(1))[0]);
  if (stage) lastStage = { trick: isTrick(stage), number: stage.number };
  endlessStartBest = progress.tumbleBest;
  endSeen = 0;
  endDue = 0;
  endShown = false;
  spokenMade = 0;
  busy = false;
  closeDialogs();
  els.stuck.hidden = true;
  showScreen('game');
  setFlowScreen(false);
  els.back.textContent = 'Stages';
  els.levelStats.hidden = true;
  els.undo.hidden = true;
  els.showHint.hidden = true;
  els.board.hidden = true;
  els.tumbleStats.hidden = stage !== null;
  els.stageStats.hidden = stage === null;
  els.jar.hidden = false;
  els.tumbleRules.hidden = false;
  els.tumbleRules.textContent = stage ? STAGE_RULES : TUMBLE_RULES;
  els.hint.textContent = stage?.hint ?? '';
  els.hint.hidden = stage?.hint === undefined;
  els.title.textContent = stage ? (stage.name === undefined ? `Stage ${stage.number}` : `Trick shot: ${stage.name}`) : 'Endless';
  const title = stage ? (stage.name === undefined ? `Stage ${stage.number} jar` : `Trick shot ${stage.name} jar`) : 'Endless jar';
  els.jarCanvas.setAttribute('aria-label', jarLabelText(title, obstaclesText(tumble.config.obstacles ?? [], tumble.config.jarWidth)));
  tumbleView.reset(tumble.config.jarWidth);
  aimX = tumble.config.jarWidth / 2;
  renderTumbleHud(tumble);
  announce(
    `${stage ? (stage.name === undefined ? stageOpenText(stage.number, stageGoalText(stage.goal, 0), stage.budget) : trickOpenText(stage.name, stageGoalText(stage.goal, 0), stage.budget)) : 'Endless Tumble. Drop discs; two of the same number merge into the next.'} ${obstaclesText(tumble.config.obstacles ?? [], tumble.config.jarWidth)} ${holdText(tumble.held, tumble.next)}`,
  );
  lastFrame = 0;
  stepDebt = 0;
  els.jarCanvas.focus({ preventScroll: true });
  frameRequest = requestAnimationFrame(tumbleFrame);
}

/** Queues a spoken result of the run, said with the others of the same drop; a later text under the same key replaces the earlier. */
function say(key: string, text: string): void {
  speech.set(key, text);
  speechTimer ??= setTimeout(() => {
    speechTimer = undefined;
    announce([...speech.values()].join(' '));
    speech.clear();
  }, CONFIG.tumble.speakDelayMs);
}

/** Lets go of the held disc at x with velocity (vx, vy), a straight drop for none, if the cooldown allows, else keeps the release for when it does. */
function releaseDisc(x: number, vx = 0, vy = 0): void {
  if (!tumble || tumble.status !== 'playing') return;
  keyAim = null;
  clearTimeout(aimTimer);
  aimTimer = undefined;
  aimSpoken = '';
  if (canDrop(tumble)) {
    tumble = throwDisc(tumble, x, vx, vy);
    renderTumbleHud(tumble);
    say('hold', holdText(tumble.held, tumble.next));
    const left = discsLeft(tumble);
    if (tumbleStage && left !== null && (CONFIG.tumble.leftSpoken as readonly number[]).includes(left)) say('left', discsLeftText(left));
  } else if (discsLeft(tumble) !== 0) {
    queuedThrow = { x, vx, vy };
  }
}

/** The throw being aimed now, by finger or by keys, or null while the disc is only being placed. */
function aimedThrow(): Throw | null {
  if (aim) return aimThrow(aim, fullPullPx(window.innerWidth));
  return keyAim ? keyThrow(keyAim) : null;
}

/** What the view draws of the aim: the held disc's x and, while a throw is aimed, its pull and the engine's preview of its path. */
function aimView(run: TumbleState): AimView {
  const stretch = aimedThrow();
  if (!stretch) return { x: aimX, path: null, pull: null };
  const key = `${run.drops}|${run.held}|${aimX}|${stretch.vx}|${stretch.vy}`;
  if (key !== previewKey) {
    previewKey = key;
    preview = throwPath(run, aimX, stretch.vx, stretch.vy);
  }
  const from = { x: aimX, y: aim?.anchor ? tumbleView.worldPoint(aim.anchor.x, aim.anchor.y).y : RULES.tumble.holdY };
  const to = aim ? tumbleView.worldPoint(aim.pointer.x, aim.pointer.y) : { x: aimX + (stretch.vx / RULES.tumble.throwMaxSpeed) * CONFIG.tumble.aim.keyLineUnits, y: from.y + (stretch.vy / RULES.tumble.throwMaxSpeed) * CONFIG.tumble.aim.keyLineUnits };
  return { x: aimX, path: preview, pull: { from, to, power: stretch.power, finger: aim !== null } };
}

/** Says the aimed throw's direction and power once the aim has rested, if they changed since the last time. */
function noteAim(): void {
  const stretch = aimedThrow();
  if (!stretch) return;
  const degrees = Math.round((Math.atan2(stretch.vy, stretch.vx) * 180) / Math.PI);
  const text = aimText(degrees, Math.round(stretch.power * 20) / 20);
  clearTimeout(aimTimer);
  if (text === aimSpoken) return;
  aimTimer = setTimeout(() => {
    aimTimer = undefined;
    aimSpoken = text;
    announce(text);
  }, CONFIG.tumble.aimSpeakMs);
}

function tumbleFrame(now: number): void {
  const current = tumble;
  if (!current) return;
  frameRequest = requestAnimationFrame(tumbleFrame);
  const stepMs = RULES.tumble.stepSeconds * 1000;
  stepDebt += lastFrame === 0 ? 0 : Math.min(now - lastFrame, stepMs * CONFIG.tumble.maxStepsPerFrame);
  lastFrame = now;
  const steps = Math.floor(stepDebt / stepMs);
  stepDebt -= steps * stepMs;
  if (queuedThrow !== null && canDrop(current)) {
    const queued = queuedThrow;
    queuedThrow = null;
    releaseDisc(queued.x, queued.vx, queued.vy);
  }
  if (steps > 0 && tumble) {
    const result = advance(tumble, steps);
    tumble = result.state;
    handleTumbleEvents(result.events, now);
    renderTumbleHud(tumble);
  }
  if (tumble) {
    keepEndlessBest(tumble);
    settleEnd(tumble, now);
    tumbleView.draw(tumble, aimView(tumble), canDrop(tumble), now);
  }
}

/** Saves a raised endless best at once, so it survives leaving the run. */
function keepEndlessBest(run: TumbleState): void {
  if (tumbleStage || run.score <= progress.tumbleBest) return;
  progress = recordEndless(progress, run.score);
  saveProgress(progress);
}

function handleTumbleEvents(events: readonly TumbleEvent[], now: number): void {
  tumbleView.addEvents(events, now);
  for (const event of events) {
    if (event.kind === 'merge') {
      playClear(event.chain - 1);
      buzz('clear');
      say('merge', mergeText(event.n, event.chain));
    } else if (event.kind === 'hit') {
      if (now - lastThud >= CONFIG.tumble.thudGapMs) {
        lastThud = now;
        playThud(event.speed);
      }
    } else if (event.kind === 'burst') {
      playWin();
      buzz('clear');
      say('burst', burstText(event.cleared.length));
    } else if (event.kind === 'danger') {
      say('danger', dangerText(event.on));
    }
  }
  if (tumble && tumbleStage && tumble.status === 'playing' && tumble.made !== spokenMade) {
    spokenMade = tumble.made;
    say('goal', `${stageGoalText(tumbleStage.goal, tumble.made)}.`);
  }
}

/**
 * Once the run has ended, saves a win at once, then shows the end's dialog after a beat:
 * a won stage waits for a made 10 to burst, a lost run for the overflow to be seen.
 */
function settleEnd(run: TumbleState, now: number): void {
  if (run.status === 'playing' || endShown) return;
  if (endSeen === 0) {
    endSeen = now;
    if (tumbleStage && run.status === 'won') {
      progress = (isTrick(tumbleStage) ? recordTrick : recordStage)(progress, tumbleStage.number, tumbleStars(run));
      saveProgress(progress);
    }
  }
  if (endDue === 0) {
    if (run.status === 'won' && burning(run) && now - endSeen < CONFIG.tumble.winMaxMs) return;
    endDue = now + (run.status === 'won' ? CONFIG.tumble.winDelayMs : CONFIG.tumble.overDelayMs);
  }
  if (now < endDue) return;
  endShown = true;
  if (!tumbleStage) showEndlessOver(run);
  else if (run.status === 'won') showStageWon(tumbleStage, run);
  else showStageLost(tumbleStage, run);
}

function showEndlessOver(run: TumbleState): void {
  const record = run.score > endlessStartBest;
  els.tumbleOverScore.textContent = String(run.score);
  els.tumbleOverSummary.textContent = tumbleTotalsText(run.tens, run.highest);
  els.tumbleOverBest.textContent = record ? 'New best score!' : `Best score: ${progress.tumbleBest}`;
  announce(`The jar overflowed. Score ${run.score}. ${tumbleTotalsText(run.tens, run.highest)}`);
  openDialog(els.tumbleOver, els.tumbleAgain);
}

function showStageWon(stage: Stage, run: TumbleState): void {
  const stars = tumbleStars(run);
  const left = discsLeft(run) ?? 0;
  const name = stage.name === undefined ? `Stage ${stage.number}` : `Trick shot ${stage.name}`;
  els.stageWonTitle.textContent = `${name} cleared`;
  landStars(els.stageWonStars, stars);
  els.stageWonStars.setAttribute('aria-label', plural(stars, 'star'));
  els.stageWonLeft.textContent = stageLeftOverText(left);
  els.stageNext.textContent = isTrick(stage) ? 'Next trick shot' : 'Next stage';
  els.stageNext.hidden = (isTrick(stage) ? nextTrick(progress, stage.number, TRICK_SHOTS.length) : nextStage(progress, stage.number, STAGES.length)) === undefined;
  announce(`${name} cleared. ${plural(stars, 'star')}. ${stageLeftOverText(left)}`);
  openDialog(els.stageWon, els.stageNext.hidden ? els.stageReplay : els.stageNext);
}

function showStageLost(stage: Stage, run: TumbleState): void {
  const title = lostTitleText(run.status === 'overflow' ? 'overflow' : 'out-of-discs');
  els.stageLostTitle.textContent = title;
  els.stageLostMade.textContent = stageMadeText(stage.goal, run.made);
  announce(`${title}. ${stageGoalText(stage.goal, run.made)}.`);
  openDialog(els.stageLost, els.stageRetry);
}

/**
 * Pointer and keyboard control of the jar. By pointer: press and slide to place the disc and lift to drop it, or slide up or down to stretch a throw and lift to throw it.
 * By keys: Left and Right place the disc and Down drops it straight; A and D turn a throw and W and S set its power (Shift for finer steps), which starts an aim;
 * Space or Enter throws what is aimed, or drops straight when nothing is; Escape cancels an aim before it leaves the stage.
 */
function wireJar(): void {
  const canvas = els.jarCanvas;
  const aimTo = (x: number): void => {
    if (tumble) aimX = clampDropX(tumble.config.jarWidth, tumble.held || 1, x);
  };
  const jarX = (px: number, py: number): number => tumbleView.worldPoint(px, py).x;
  canvas.addEventListener('pointerdown', (event) => {
    if (!tumble || tumble.status !== 'playing' || dialog || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const pressed = startAim(aim, event.pointerId, event.clientX, event.clientY, jarX(event.clientX, event.clientY));
    if (pressed === aim) return;
    aim = pressed;
    keyAim = null;
    canvas.setPointerCapture(event.pointerId);
    aimTo(aim.x);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!ownsAim(aim, event.pointerId)) return;
    aim = moveAim(aim, event.pointerId, event.clientX, event.clientY, jarX(event.clientX, event.clientY));
    aimTo(aim.x);
    noteAim();
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!ownsAim(aim, event.pointerId)) return;
    aim = moveAim(aim, event.pointerId, event.clientX, event.clientY, jarX(event.clientX, event.clientY));
    aimTo(aim.x);
    const stretch = aimedThrow();
    aim = null;
    if (stretch) releaseDisc(aimX, stretch.vx, stretch.vy);
    else releaseDisc(aimX);
  });
  for (const type of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(type, (event) => (aim = cancelAim(aim, (event as PointerEvent).pointerId)));
  canvas.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !tumble || tumble.status !== 'playing' || dialog) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      aimTo(aimX + (key === 'ArrowLeft' ? -CONFIG.tumble.aimStep : CONFIG.tumble.aimStep));
    } else if (key === 'ArrowDown') {
      event.preventDefault();
      if (!event.repeat) releaseDisc(aimX);
    } else if (key === ' ' || key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      const stretch = keyAim ? keyThrow(keyAim) : null;
      if (stretch) releaseDisc(aimX, stretch.vx, stretch.vy);
      else releaseDisc(aimX);
    } else if (key === 'a' || key === 'd' || key === 'w' || key === 's') {
      event.preventDefault();
      aim = null;
      const current = keyAim ?? startKeyAim();
      keyAim = key === 'a' || key === 'd' ? turnKeyAim(current, key === 'a' ? 1 : -1, event.shiftKey) : powerKeyAim(current, key === 'w' ? 1 : -1, event.shiftKey);
      noteAim();
    } else if (key === 'Escape' && keyAim) {
      event.stopPropagation();
      keyAim = null;
      clearTimeout(aimTimer);
      aimSpoken = '';
      announce('Aim cancelled.');
    }
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  new ResizeObserver(() => tumbleView.resize()).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frameRequest);
    if (document.visibilityState === 'visible' && tumble) {
      lastFrame = 0;
      frameRequest = requestAnimationFrame(tumbleFrame);
    }
  });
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

/** Fills a dialog's stars, the earned ones landing one after another (at once under reduced motion). */
function landStars(target: HTMLElement, stars: number): void {
  const spans = [0, 1, 2].map((i) => {
    const star = document.createElement('span');
    star.className = i < stars ? 'star earned' : 'star';
    star.textContent = i < stars ? '★' : '☆';
    star.style.setProperty('--order', String(i));
    return star;
  });
  target.replaceChildren(...spans);
}

function showWin(current: Session): void {
  const swipes = swipeCount(current.state);
  const stars = starsOf(current.state);
  const record = current.startBest === undefined || swipes < current.startBest;
  els.winTitle.textContent = `${titleOf(current.mode)} cleared`;
  landStars(els.winStars, stars);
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
  if (command === 'back' && !els.stages.hidden) {
    showLevels();
    return;
  }
  if (!session && !flow && !tumble) return;
  if (command === 'back') {
    if (tumble) showStages();
    else showLevels();
  } else if (tumble) {
    if (command === 'restart') beginTumble(tumbleStage);
  } else if (flow) {
    if (command === 'restart') beginFlow();
  } else if (command === 'hint') void showHint();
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
  els.flow.addEventListener('click', beginFlow);
  els.tumble.addEventListener('click', showStages);
  els.endless.addEventListener('click', () => beginTumble(null));
  $('stages-back').addEventListener('click', showLevels);
  els.tumbleAgain.addEventListener('click', () => beginTumble(null));
  $('tumble-levels').addEventListener('click', showStages);
  els.stageRetry.addEventListener('click', () => beginTumble(tumbleStage));
  els.stageReplay.addEventListener('click', () => beginTumble(tumbleStage));
  els.stageNext.addEventListener('click', () => {
    if (!tumbleStage) return;
    const trick = isTrick(tumbleStage);
    const number = trick ? nextTrick(progress, tumbleStage.number, TRICK_SHOTS.length) : nextStage(progress, tumbleStage.number, STAGES.length);
    if (number !== undefined) beginTumble((trick ? TRICK_SHOTS : STAGES)[number - 1]);
  });
  $('stage-won-stages').addEventListener('click', showStages);
  $('stage-lost-stages').addEventListener('click', showStages);
  wireJar();
  els.lostAgain.addEventListener('click', beginFlow);
  $('lost-levels').addEventListener('click', showLevels);
  els.back.addEventListener('click', () => runCommand('back'));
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
    takeUpdate(updates.controllerChanged(els.game.hidden ? 'levels' : 'play'));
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
            // Offline: the next return after the interval tries again.
          });
        });
      })
      .catch(() => {
        // Offline support is optional; the game works without it.
      });
  });
}
