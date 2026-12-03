import './style.css';
import { isMuted, playClear, playMove, playWin, toggleMuted, unlockAudio } from './audio.ts';
import { CONFIG } from './config.ts';
import { type Board, cellAt, type Dir, EMPTY, type Level, levelKey, type Pos, stoneCount, tileCount, wallCount } from './engine/board.ts';
import { dailyIndex, dailyStreak, msUntilNextDaily, utcDate } from './engine/daily.ts';
import { applyFlowSwipe, type FlowState, flowGoal, roundToRecord, startFlow } from './engine/flow.ts';
import { applyLinkPath, extension, givesMove, isTen, type LinkState, linkGoal, pathSum, samePos, startLink, tenScore } from './engine/link.ts';
import { applySwipe, type GameState, isWon, markHinted, restart, starsFor, starsOf, startLevel, swipeCount, undo } from './engine/game.ts';
import { RULES } from './engine/rules.ts';
import { solve, startSolve, startStuckSearch } from './engine/solver.ts';
import { applyOutcome, type Outcome, outcomeOf } from './engine/swipe.ts';
import { buzz } from './haptics.ts';
import { attachInput, type Command } from './input.ts';
import { attachLinkInput } from './link-input.ts';
import { DAILY_POOL } from './levels/daily-pool.ts';
import { LEVELS } from './levels/levels.ts';
import { levelState, nextLevel, recordDaily, recordFlow, recordSolve } from './progress.ts';
import { BoardView } from './render.ts';
import { resultText, shareResult } from './share.ts';
import { dropLegacyScores, loadProgress, saveProgress } from './storage.ts';
import { cellText, clockText, dropText, flowTotalsText, hintCostText, hintMoveText, lineUnder, linkRoundText, linkRulesText, linkTenText, linkTotalsText, outcomeText, plural, roundNoticeText, starsText, streakText } from './text.ts';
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
  link: $('link'),
  game: $('game'),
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
  linkStats: $('link-stats'),
  linkRound: $('link-round'),
  linkMoves: $('link-moves'),
  linkScore: $('link-score'),
  linkBest: $('link-best'),
  linkGoal: $('link-goal'),
  linkBar: $('link-bar'),
  linkPoints: $('link-points'),
  linkReadout: $('link-readout'),
  linkSum: $('link-sum'),
  linkGain: $('link-gain'),
  linkFloat: $('link-float'),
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
  lostTitle: $('lost-title'),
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

const linkInput = attachLinkInput(els.board, els.grid, {
  enabled: () => link !== null && !busy && dialog === null,
  onStart: (pos) => {
    linkPath = [pos];
    playClear(0);
    renderPath();
  },
  onEnter: extendPath,
  onEnd: finishPath,
});

let progress = loadProgress();
let session: Session | null = null;
/** The Flow run in play; at most one of `session` and `flow` is set. */
let flow: FlowState | null = null;
/** The best Flow round saved when the run began. */
let flowStartBest = 0;
/** The Link run in play; at most one of `session`, `flow` and `link` is set. */
let link: LinkState | null = null;
/** The path being dragged on the Link board. */
let linkPath: Pos[] = [];
/** The best Link score since the page loaded, and the best when the run began. */
let linkBest = 0;
let linkStartBest = 0;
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
  els.lost.hidden = true;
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

function renderLink(): void {
  const title = document.createElement('span');
  title.textContent = 'Link';
  const best = document.createElement('span');
  best.className = 'streak';
  best.textContent = linkBest > 0 ? `Best ${linkBest}` : '';
  els.link.replaceChildren(title, best);
  els.link.setAttribute('aria-label', linkBest > 0 ? `Link, best score ${linkBest}` : 'Link');
}

function renderLevels(): void {
  renderDaily();
  renderFlow();
  renderLink();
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

function showLevels(): void {
  session = null;
  flow = null;
  link = null;
  linkPath = [];
  view.setPath([]);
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

/** Shows the game screen's parts for a level, for Flow or for Link. */
function setScreen(kind: 'level' | 'flow' | 'link'): void {
  clearTimeout(noticeTimer);
  els.flowNotice.textContent = '';
  els.levelStats.hidden = kind !== 'level';
  els.flowStats.hidden = kind !== 'flow';
  els.linkStats.hidden = kind !== 'link';
  els.linkGoal.hidden = kind !== 'link';
  els.linkReadout.hidden = kind !== 'link';
  els.flowNotice.hidden = kind === 'level';
  els.undo.hidden = kind !== 'level';
  els.showHint.hidden = kind !== 'level';
  els.hint.hidden = true;
  els.note.hidden = true;
}

function startSession(mode: Mode): void {
  const level = levelOf(mode);
  if (mode.kind === 'level') lastNumber = mode.number;
  const state = startLevel(level);
  session = { mode, level, state, startBest: bestOf(mode), dead: new Set() };
  flow = null;
  link = null;
  linkPath = [];
  view.setPath([]);
  setScreen('level');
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
  session = null;
  link = null;
  linkPath = [];
  view.setPath([]);
  flow = startFlow(crypto.getRandomValues(new Uint32Array(1))[0]);
  flowStartBest = progress.flowBest;
  busy = false;
  epoch++;
  clearChain = 0;
  closeDialogs();
  els.stuck.hidden = true;
  showScreen('game');
  setScreen('flow');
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
  els.lostTitle.textContent = 'Board full';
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

/** The Link board's aria label; the keyboard is not wired for Link yet, so it says how to play with a pointer. */
const LINK_LABEL = 'Link board. Drag through touching tiles that add up to ten.';

function renderLinkHud(state: LinkState): void {
  const goal = linkGoal(state.round);
  els.linkRound.textContent = String(state.round);
  els.linkMoves.textContent = String(state.moves);
  els.linkScore.textContent = String(state.score);
  els.linkBest.textContent = linkBest > 0 ? String(linkBest) : '-';
  els.linkPoints.textContent = `${state.points} / ${goal}`;
  els.linkBar.style.width = `${Math.min(100, (state.points / goal) * 100)}%`;
}

/** Draws the path being dragged, the running sum and what a ten of it would score. */
function renderPath(): void {
  if (!link) return;
  const ten = isTen(link.board, linkPath);
  const tiles = linkPath.length;
  view.setPath(linkPath, ten);
  els.linkSum.textContent = tiles === 0 ? `Make ${RULES.target}` : String(pathSum(link.board, linkPath));
  els.linkSum.dataset.state = tiles === 0 ? 'idle' : ten ? 'ten' : 'open';
  els.linkGain.textContent = ten ? `+${tenScore(tiles)}${givesMove(tiles) ? ' +1 move' : ''}` : '';
}

/** Draws the settled board of a Link run with its labels. */
function redrawLink(state: LinkState, message: string): void {
  view.setBoard(state.board);
  view.setPath([]);
  renderLinkHud(state);
  renderPath();
  els.board.setAttribute('aria-label', LINK_LABEL);
  announce(message);
}

/** Starts a new Link run from a fresh seed. */
function beginLink(): void {
  session = null;
  flow = null;
  link = startLink(crypto.getRandomValues(new Uint32Array(1))[0]);
  linkPath = [];
  linkStartBest = linkBest;
  busy = false;
  epoch++;
  clearChain = 0;
  closeDialogs();
  els.stuck.hidden = true;
  showScreen('game');
  setScreen('link');
  els.title.textContent = 'Link';
  els.hint.textContent = linkRulesText();
  els.hint.hidden = false;
  view.setSize(link.board.rows, link.board.cols);
  linkInput.setSize(link.board.rows, link.board.cols);
  redrawLink(link, `Link. Round 1: ${linkGoal(1)} points.`);
  els.board.focus({ preventScroll: true });
}

/** The pointer entered a tile: it joins the path, takes the last tile off when it is the one before it, or is refused for passing ten. */
function extendPath(pos: Pos): void {
  if (!link) return;
  const last = linkPath[linkPath.length - 1];
  if (!last || samePos(last, pos)) return;
  if (linkPath.length >= 2 && samePos(linkPath[linkPath.length - 2], pos)) {
    linkPath.pop();
    playMove();
  } else {
    const result = extension(link.board, linkPath, pos);
    if (result === 'too-large') {
      view.shake(pos);
      buzz('refused');
    }
    if (result !== 'ok') return;
    linkPath.push(pos);
    playClear(linkPath.length - 1);
  }
  renderPath();
}

/** The pointer was released: a ten is played, anything else is dropped with no cost. */
function finishPath(commit: boolean): void {
  const path = linkPath;
  linkPath = [];
  if (link && commit && isTen(link.board, path)) void playLink(path);
  else renderPath();
}

/** Floats the points a ten made over the middle of its tiles; a long ten gets a bigger moment. */
function showGain(path: readonly Pos[], gained: number, moveBack: boolean): void {
  const element = els.linkFloat;
  const at = view.centroid(path);
  element.style.left = `${at.x}px`;
  element.style.top = `${at.y}px`;
  element.textContent = `+${gained}`;
  if (moveBack) {
    const extra = document.createElement('small');
    extra.textContent = '+1 move';
    element.append(extra);
  }
  element.classList.remove('show', 'big');
  void element.offsetWidth;
  element.classList.add('show');
  element.classList.toggle('big', moveBack);
  if (moveBack) {
    els.board.classList.remove('fx-flash');
    void els.board.offsetWidth;
    els.board.classList.add('fx-flash');
  }
}

async function playLink(path: readonly Pos[]): Promise<void> {
  const current = link;
  if (!current || busy || dialog) return;
  const step = applyLinkPath(current, path);
  if (!step.played) {
    renderPath();
    return;
  }
  const { state } = step;
  link = state;
  linkBest = Math.max(linkBest, state.score);
  const token = ++epoch;
  busy = true;
  view.setPath([]);
  renderPath();
  renderLinkHud(state);
  showGain(path, step.gained, step.moveBack);
  if (step.moveBack) playWin();
  else playClear(path.length);
  buzz('clear');
  view.setBoard(current.board, { pop: step.cleared });
  await sleep(stepMs());
  if (token !== epoch) return;
  const every = state.board.cells.map((_, i) => ({ row: Math.floor(i / state.board.cols), col: i % state.board.cols }));
  view.setBoard(state.board, step.reshuffled ? { drop: every } : { falls: step.falls, rain: step.fresh });
  await sleep(stepMs() * 1.4);
  if (token !== epoch) return;
  const notes = [
    step.roundWon && linkRoundText(state.round - 1, linkGoal(state.round)),
    step.reshuffled && 'No ten was left, so the tiles were shuffled.',
  ].filter((note): note is string => typeof note === 'string');
  announce([linkTenText(path.length, step.gained, step.moveBack), ...notes].join(' '));
  busy = state.over;
  if (notes.length > 0) showNotice(notes.join(' '));
  if (state.over) {
    await sleep(stepMs());
    if (token === epoch) showLinkOver(state);
  }
}

function showLinkOver(state: LinkState): void {
  els.lostTitle.textContent = 'Out of moves';
  els.lostRound.textContent = `Round ${state.round}`;
  els.lostSummary.textContent = linkTotalsText(state.score, state.longest);
  els.lostBest.textContent = state.score > linkStartBest ? 'New best score!' : `Best score this session: ${linkBest}`;
  announce(`Out of moves. Round ${state.round}. ${linkTotalsText(state.score, state.longest)}`);
  openDialog(els.lost, els.lostAgain);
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
  if (!session && !flow && !link) return;
  if (command === 'back') showLevels();
  else if (flow || link) {
    if (command === 'restart') (flow ? beginFlow : beginLink)();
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
  document.documentElement.style.setProperty('--float-ms', `${CONFIG.linkFloatMs}ms`);
  document.documentElement.style.setProperty('--star-ms', `${CONFIG.starLandMs}ms`);
  reducedMotion.addEventListener('change', setStepVar);

  els.daily.addEventListener('click', () => startSession({ kind: 'daily', date: utcDate(new Date()) }));
  els.flow.addEventListener('click', beginFlow);
  els.link.addEventListener('click', beginLink);
  els.lostAgain.addEventListener('click', () => (link ? beginLink() : beginFlow()));
  $('lost-levels').addEventListener('click', showLevels);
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
    takeUpdate(updates.controllerChanged(els.levels.hidden ? 'play' : 'levels'));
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
