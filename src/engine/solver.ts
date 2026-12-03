/**
 * Best-first search over boards. `solve` finds a shortest solution (the par);
 * a stuck search finds any solution fast, or proves there is none. A solution
 * is a play after which no number (digit or frozen tile) is left: stones, wild
 * tiles, doubling tiles and walls may remain. Both searches rest on
 * `lowerBound`, which also proves some boards hopeless without a search.
 */
import { type Board, DIR_LIST, type Dir, digitOf, DOUBLER, isCleared, isFrozen, isMovable, isTile, WILD } from './board.ts';
import { RULES } from './rules.ts';
import { applyOutcome, outcomeOf } from './swipe.ts';

export interface Move {
  readonly row: number;
  readonly col: number;
  readonly dir: Dir;
}

export interface Step {
  readonly move: Move;
  readonly board: Board;
  readonly rank: number;
}

const RANK = { clear: 0, merge: 1, double: 1, slide: 2 } as const;

const keyOf = (board: Board): string => String.fromCharCode(...board.cells);

/** Every legal swipe of a board with the board it leaves, clears first. */
export function stepsFrom(board: Board): Step[] {
  const steps: Step[] = [];
  board.cells.forEach((cell, index) => {
    if (!isMovable(cell)) return;
    const row = Math.floor(index / board.cols);
    const col = index % board.cols;
    for (const dir of DIR_LIST) {
      const outcome = outcomeOf(board, row, col, dir);
      if (outcome.kind !== 'refused') {
        steps.push({ move: { row, col, dir }, board: applyOutcome(board, outcome), rank: RANK[outcome.kind] });
      }
    }
  });
  return steps.sort((a, b) => a.rank - b.rank);
}

/** One number naming a multiset of digits: their counts in base 26, as no board has more than 25 cells. */
const countsKey = (counts: readonly number[]): number => counts.reduce((key, count, digit) => key + count * 26 ** digit, 0);

/** Entries a memo may hold before it is emptied, so a long session does not grow without end. */
const MEMO_LIMIT = 200_000;

const groupMemo = new Map<number, number>();

/**
 * Most groups that sum to the target the digit counts (index = digit) split
 * into; -1 if they cannot. With digit tiles alone this is the partition test:
 * a merge and a thaw keep the digit sum, so each clear takes tiles whose digits
 * sum to the target and the clears together take every tile. A group of k tiles
 * takes k - 1 swipes (k - 2 merges and its clear), so the tiles minus the most
 * groups is the fewest swipes, and tiles that do not split can never clear.
 */
function maxGroups(counts: number[]): number {
  let top = RULES.digitMax;
  while (top >= RULES.digitMin && counts[top] === 0) top--;
  if (top < RULES.digitMin) return 0;
  const key = countsKey(counts);
  let best = groupMemo.get(key);
  if (best === undefined) {
    counts[top]--;
    best = completeGroup(counts, top, RULES.target - top);
    counts[top]++;
    groupMemo.set(key, best);
  }
  return best;
}

/** Takes digits no larger than `max` that sum to `remaining` into the group, then splits the rest. */
function completeGroup(counts: number[], max: number, remaining: number): number {
  if (remaining === 0) {
    const rest = maxGroups(counts);
    return rest < 0 ? -1 : rest + 1;
  }
  let best = -1;
  for (let digit = Math.min(max, remaining); digit >= RULES.digitMin; digit--) {
    if (counts[digit] === 0) continue;
    counts[digit]--;
    best = Math.max(best, completeGroup(counts, digit, remaining - digit));
    counts[digit]++;
  }
  return best;
}

/** Piece kinds in `freePar`'s counts: the wild tile, the digits 1 to 9 at their own index, the doubling tile. */
const WILD_AT = 0;
const DOUBLER_AT = RULES.digitMax + 1;

const freeMemo = new Map<number, number>();

const numbersLeft = (counts: readonly number[]): boolean => counts.slice(RULES.digitMin, RULES.digitMax + 1).some((count) => count > 0);

/**
 * The fewest swipes that clear every number if any two tiles could meet
 * whenever the rules let them join: each join (a merge, a doubling or a clear)
 * is one swipe and a slide costs none. `counts` holds how many of each kind
 * there are, by `WILD_AT`, digit and `DOUBLER_AT`. The game is won once no digit
 * is left, so wild and doubling tiles may remain unused and cost nothing:
 * charging for them would overestimate. Infinity when no run of joins clears
 * the numbers. It is the exact cost of this relaxed game. Walls, stones and
 * frozen tiles only limit who can meet, so the real par is at least this and a
 * board this cannot win is dead. A real swipe is a join (one swipe here too) or
 * a slide (the same counts), and a thaw or a stone breaking leaves the counts
 * alone, so a swipe lowers it by at most 1.
 */
function freePar(counts: number[]): number {
  if (!numbersLeft(counts)) return 0;
  const key = countsKey(counts);
  let best = freeMemo.get(key);
  if (best !== undefined) return best;
  best = Infinity;
  for (let a = 0; a <= DOUBLER_AT; a++) {
    for (let b = a; b <= DOUBLER_AT; b++) {
      if (counts[a] < (a === b ? 2 : 1) || counts[b] < 1) continue;
      const made = joined(a, b);
      if (made === null) continue;
      counts[a]--;
      counts[b]--;
      if (made > 0) counts[made]++;
      best = Math.min(best, 1 + freePar(counts));
      if (made > 0) counts[made]--;
      counts[a]++;
      counts[b]++;
    }
  }
  freeMemo.set(key, best);
  return best;
}

/** What two kinds make when swiped together: a digit, 0 for a clear, null when they cannot join. */
function joined(a: number, b: number): number | null {
  if (a === WILD_AT) return b === DOUBLER_AT ? null : 0;
  if (b === DOUBLER_AT) {
    if (a === DOUBLER_AT) return null;
    const doubled = 2 * a;
    return doubled > RULES.target ? null : doubled === RULES.target ? 0 : doubled;
  }
  const sum = a + b;
  return sum > RULES.target ? null : sum === RULES.target ? 0 : sum;
}

/**
 * Frozen tiles that no single clear can reach together each need a clear of
 * their own. A win clears every frozen tile, and it must thaw first, which only
 * a clear beside it does. A clear is two adjacent cells, and a frozen tile
 * beside either is at most 3 steps from one beside the other, so tiles
 * pairwise farther apart than that cannot share one. A frozen tile stays where
 * it is until it thaws, so the count holds for every later board. Stones need no
 * clear to win and are not counted.
 */
function clearsForFrozen(board: Board): number {
  const apart: { row: number; col: number }[] = [];
  board.cells.forEach((cell, index) => {
    if (!isFrozen(cell)) return;
    const tile = { row: Math.floor(index / board.cols), col: index % board.cols };
    if (apart.every((other) => Math.abs(other.row - tile.row) + Math.abs(other.col - tile.col) > 3)) apart.push(tile);
  });
  return apart.length;
}

/**
 * A lower bound on the swipes any play needs to win, -1 when the board can
 * never be won. It is admissible and consistent (a swipe lowers it by at most
 * 1), so the A* search finds a shortest play and never needs to reopen a state.
 *
 * - No number left: 0, a won board, whatever stones, wild and doubling tiles
 *   and walls stay.
 * - Digit tiles alone, a frozen tile counting by its digit: `maxGroups`.
 * - A wild or doubling tile on the board: `freePar`, as sums alone no longer
 *   decide it (a wild tile ends any digit, a doubling tile adds to the sum),
 *   and an unused one costs nothing.
 * - Frozen tiles that need more clears than a play can make: dead. A clear
 *   takes two tiles, and with digit tiles alone there are as many clears as
 *   groups.
 *
 * Stones add nothing: a win never needs one broken.
 */
export function lowerBound(board: Board): number {
  if (freeMemo.size > MEMO_LIMIT) freeMemo.clear();
  if (groupMemo.size > MEMO_LIMIT) groupMemo.clear();
  const counts = new Array<number>(DOUBLER_AT + 1).fill(0);
  let tiles = 0;
  for (const cell of board.cells) {
    const kind = cell === WILD ? WILD_AT : cell === DOUBLER ? DOUBLER_AT : digitOf(cell);
    if (isTile(cell)) {
      counts[kind]++;
      tiles++;
    }
  }
  if (!numbersLeft(counts)) return 0;
  let clears = Math.floor(tiles / 2);
  let swipes: number;
  if (counts[WILD_AT] === 0 && counts[DOUBLER_AT] === 0) {
    const groups = maxGroups(counts);
    if (groups < 0) return -1;
    swipes = tiles - groups;
    clears = groups;
  } else {
    swipes = freePar(counts);
    if (swipes === Infinity) return -1;
  }
  return clearsForFrozen(board) > clears ? -1 : swipes;
}

/** A min-heap of ids ordered by a numeric key. */
class Heap {
  private readonly keys: number[] = [];
  private readonly ids: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(key: number, id: number): void {
    let i = this.ids.push(id) - 1;
    this.keys.push(key);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.keys[up] <= key) break;
      this.keys[i] = this.keys[up];
      this.ids[i] = this.ids[up];
      i = up;
    }
    this.keys[i] = key;
    this.ids[i] = id;
  }

  pop(): number {
    const top = this.ids[0];
    const key = this.keys.pop() as number;
    const id = this.ids.pop() as number;
    const n = this.ids.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && this.keys[child + 1] < this.keys[child]) child++;
        if (this.keys[child] >= key) break;
        this.keys[i] = this.keys[child];
        this.ids[i] = this.ids[child];
        i = child;
      }
      this.keys[i] = key;
      this.ids[i] = id;
    }
    return top;
  }
}

type Progress = 'pending' | 'found' | 'exhausted' | 'budget';

/**
 * One search from a board. Greedy, it chases the lowest bound, newest first,
 * to find any solution quickly; otherwise it is A*, and the first solution
 * is a shortest one. `dead` collects boards proven hopeless.
 */
class Search {
  /** States expanded so far. */
  expanded = 0;
  private goal = -1;
  private outOfBudget = false;
  private pushed = 0;
  private readonly greedy: boolean;
  private readonly budget: number;
  private readonly dead: Set<string>;
  private readonly boards: Board[];
  private readonly depth = [0];
  private readonly parent = [-1];
  private readonly via: (Move | null)[] = [null];
  private readonly bound: number[] = [];
  private readonly closed: boolean[] = [];
  private readonly ids: Map<string, number>;
  private readonly open = new Heap();

  constructor(start: Board, greedy: boolean, budget: number, dead: Set<string>) {
    this.greedy = greedy;
    this.budget = budget;
    this.dead = dead;
    this.boards = [start];
    const key = keyOf(start);
    this.ids = new Map([[key, 0]]);
    this.bound.push(lowerBound(start));
    if (this.bound[0] >= 0 && !dead.has(key)) this.queue(0);
  }

  private queue(id: number): void {
    const depth = this.depth[id];
    const frozen = this.greedy ? this.boards[id].cells.filter(isFrozen).length : 0;
    this.open.push(this.greedy ? (this.bound[id] * 32 + frozen) * 2 ** 26 - this.pushed++ : (depth + this.bound[id]) * 1024 - depth, id);
  }

  /** Expands up to `states` more states; once the budget is spent it keeps answering `budget`. */
  step(states: number): Progress {
    if (this.outOfBudget) return 'budget';
    for (let done = 0; done < states; done++) {
      if (this.open.size === 0) {
        for (const key of this.ids.keys()) this.dead.add(key);
        return 'exhausted';
      }
      const id = this.open.pop();
      if (this.closed[id]) continue;
      this.closed[id] = true;
      const board = this.boards[id];
      if (isCleared(board)) {
        this.goal = id;
        return 'found';
      }
      if (this.expanded >= this.budget) {
        this.outOfBudget = true;
        return 'budget';
      }
      this.expanded++;
      const depth = this.depth[id] + 1;
      for (const step of stepsFrom(board).reverse()) {
        const key = keyOf(step.board);
        const known = this.ids.get(key);
        if (known !== undefined) {
          if (this.greedy || depth >= this.depth[known]) continue;
          this.depth[known] = depth;
          this.parent[known] = id;
          this.via[known] = step.move;
          this.queue(known);
        } else if (!this.dead.has(key)) {
          const next = this.boards.push(step.board) - 1;
          this.ids.set(key, next);
          this.depth.push(depth);
          this.parent.push(id);
          this.via.push(step.move);
          this.bound.push(step.rank === RANK.slide ? this.bound[id] : lowerBound(step.board));
          if (this.bound[next] >= 0) this.queue(next);
        }
      }
    }
    return 'pending';
  }

  /** The swipes from the start to the solution found. */
  moves(): Move[] {
    const moves: Move[] = [];
    for (let id = this.goal; id > 0; id = this.parent[id]) moves.unshift(this.via[id] as Move);
    return moves;
  }
}

export type Solution =
  | { readonly status: 'solved'; readonly moves: readonly Move[]; readonly effort: number }
  /** The search ended with nothing found: there is no solution, or the budget ran out first. */
  | { readonly status: 'unsolvable' | 'unknown'; readonly effort: number };

/** A shortest-solution search that runs a few states at a time. */
export interface SolveRun {
  /** Expands up to `states` more states; `pending` means call again. */
  step(states: number): Solution | 'pending';
}

/** `dead` can be shared with the stuck searches of one level: a board known dead is answered `unsolvable` at once. */
export function startSolve(board: Board, budget: number = RULES.searchBudget, dead: Set<string> = new Set()): SolveRun {
  const search = new Search(board, false, budget, dead);
  return {
    step(states) {
      const progress = search.step(states);
      if (progress === 'pending') return 'pending';
      if (progress === 'found') return { status: 'solved', moves: search.moves(), effort: search.expanded };
      return { status: progress === 'exhausted' ? 'unsolvable' : 'unknown', effort: search.expanded };
    },
  };
}

/**
 * A shortest solution of a board: its length is the par, and `effort` counts
 * the states expanded to find it.
 */
export const solve = (board: Board, budget: number = RULES.searchBudget): Solution =>
  startSolve(board, budget).step(Number.MAX_SAFE_INTEGER) as Solution;

export type Verdict = 'alive' | 'dead' | 'unknown';

/** A stuck check that runs a few states at a time. */
export interface StuckSearch {
  /** Expands up to `states` more states; `pending` means call again. */
  step(states: number): Verdict | 'pending';
  /** States expanded so far. */
  readonly expanded: number;
}

/**
 * Looks for any way to clear a board. `dead` collects boards proven hopeless
 * and can be shared between searches of one level. `unknown` means the budget
 * ran out, which is not a loss.
 */
export function startStuckSearch(board: Board, dead: Set<string> = new Set(), budget: number = RULES.searchBudget): StuckSearch {
  const search = new Search(board, true, budget, dead);
  const verdicts = { found: 'alive', exhausted: 'dead', budget: 'unknown', pending: 'pending' } as const;
  return {
    step: (states) => verdicts[search.step(states)],
    get expanded() {
      return search.expanded;
    },
  };
}

/** Runs a stuck search to its end in one call. */
export function checkStuck(board: Board, dead?: Set<string>): Verdict {
  return startStuckSearch(board, dead).step(Number.MAX_SAFE_INTEGER) as Verdict;
}
