/**
 * Prints how far simulated players get in Tumble, to tune the stages and trick
 * shots in `src/engine/tumble-stages.ts` and the `tumble` block of
 * `src/engine/rules.ts`. Run it with `npm run tumble:sim [runs] [thrower-runs]`:
 * `runs` is the number of attempts per stage for the random player and the simple
 * player, who only drop (an integer from 1 to `MAX_RUNS`, default `DEFAULT_RUNS`);
 * `thrower-runs` is the number of attempts per stage for the thrower, who also
 * throws and is slower (the same range, default `DEFAULT_THROWER_RUNS`). Anything
 * else exits 1. A stage's seed is fixed, so the attempts differ only in the
 * player's own seeded aim, and a rerun prints the same tables whatever the number of
 * processor cores: the thrower's attempts and the trick shots' windows are spread
 * over worker threads and gathered in order. With the defaults it takes about 50 seconds on
 * four cores. A development script: never imported by `src/`.
 */
import { availableParallelism } from 'node:os';
import { argv, exit } from 'node:process';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { STAGES, stageConfig, TRICK_SHOTS } from '../../src/engine/tumble-stages.ts';
import { startTumble, type TumbleState } from '../../src/engine/tumble.ts';
import { dropping, type Player, play, random, simple, thrower } from './players.ts';
import { SOLUTIONS, windowOf } from './shots.ts';
import { fewestDrops } from './stars.ts';

const DEFAULT_RUNS = 24;
const DEFAULT_THROWER_RUNS = 8;
const MAX_RUNS = 1000;
/** The endless table plays at most this many runs per player: its runs are long. */
const ENDLESS_RUNS = 8;
const ENDLESS_FIRST_SEED = 3000;
/** An endless run that lasts this many drops is counted as it stands. */
const ENDLESS_DROPS = 300;
/** How far, in jar units, the simple player's aim strays on a stage. */
const AIM_JITTER = 3;
/** The trick shots' droppers get at least this many attempts, enough to tell fewer than one in a hundred from a few. */
const TRICK_RUNS = 300;

const PLAYERS: Readonly<Record<string, Player>> = { random: dropping(random), simple: dropping(simple(AIM_JITTER)), thrower };

/** What a stage run came to: the verdict and the discs dropped. */
interface Result {
  readonly status: TumbleState['status'];
  readonly drops: number;
}

interface Window {
  readonly share: number;
  readonly neighbours: number;
}

/** One unit of work, small enough to hand to a worker. */
type Task =
  | { readonly kind: 'stage'; readonly player: string; readonly number: number; readonly k: number }
  | { readonly kind: 'trick'; readonly player: string; readonly number: number; readonly k: number }
  | { readonly kind: 'window'; readonly number: number };

type Answer = Result | Window;

function run(task: Task): Answer {
  if (task.kind === 'window') return windowOf(TRICK_SHOTS[task.number - 1]);
  const stage = (task.kind === 'stage' ? STAGES : TRICK_SHOTS)[task.number - 1];
  const { status, drops } = play(startTumble(stage.seed, stageConfig(stage)), PLAYERS[task.player], stage.number * 1009 + task.k * 7919).state;
  return { status, drops };
}

/** Runs `tasks` on worker threads, every `workers`th task to each, and returns the answers in the order of the tasks. */
async function gather(tasks: readonly Task[]): Promise<Answer[]> {
  const workers = Math.max(1, Math.min(availableParallelism(), tasks.length));
  const answers = new Array<Answer>(tasks.length);
  await Promise.all(
    Array.from({ length: workers }, (_, w) => {
      const mine = tasks.flatMap((task, i) => (i % workers === w ? [{ task, i }] : []));
      return new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: mine.map(({ task }) => task) });
        worker.once('message', (done: Answer[]) => {
          for (const [j, { i }] of mine.entries()) answers[i] = done[j];
          resolve();
        });
        worker.once('error', reject);
      });
    }),
  );
  return answers;
}

const percent = (hits: number, of: number): string => `${Math.round((hits / of) * 100)}%`.padStart(4);
const median = (values: readonly number[]): number | undefined => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const quarter = (values: readonly number[]): number | undefined => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * 0.75))];
const cell = (value: number | undefined): string => (value === undefined ? '-' : String(value)).padStart(4);
/**
 * The star thresholds the documented rule gives: two at the thrower's median discs left but at least 1, three at its
 * best quarter or one more than the two-star value where those are equal, neither above the `most` discs the stage's
 * deals let it leave; null with no win to measure.
 */
function ruleStars(left: readonly number[], most: number): readonly [number, number] | null {
  const mid = median(left);
  const top = quarter(left);
  if (mid === undefined || top === undefined) return null;
  const two = Math.max(1, mid);
  const three = Math.min(most, top > two ? top : two + 1);
  return [Math.min(two, three - 1), three];
}

function runsFrom(text: string | undefined, fallback: number): number {
  const value = text === undefined ? fallback : /^[1-9]\d*$/.test(text) ? Number(text) : 0;
  if (value < 1 || value > MAX_RUNS) {
    console.error(`runs must be an integer from 1 to ${MAX_RUNS}`);
    exit(1);
  }
  return value;
}

async function main(): Promise<void> {
  const runs = runsFrom(argv[2], DEFAULT_RUNS);
  const throwerRuns = runsFrom(argv[3], DEFAULT_THROWER_RUNS);
  const trickRuns = Math.max(runs, TRICK_RUNS);
  const attempts: Readonly<Record<string, number>> = { random: runs, simple: runs, thrower: throwerRuns };

  const stageTasks = STAGES.flatMap((stage) => Object.keys(PLAYERS).flatMap((player) => Array.from({ length: attempts[player] }, (_, k): Task => ({ kind: 'stage', player, number: stage.number, k }))));
  const trickTasks = TRICK_SHOTS.flatMap((shot) => ['random', 'simple'].flatMap((player) => Array.from({ length: trickRuns }, (_, k): Task => ({ kind: 'trick', player, number: shot.number, k }))));
  const windowTasks = TRICK_SHOTS.map((shot): Task => ({ kind: 'window', number: shot.number }));
  const all = [...windowTasks, ...stageTasks, ...trickTasks];
  const answers = new Map<Task, Answer>();
  for (const [i, answer] of (await gather(all)).entries()) answers.set(all[i], answer);
  const results = (kind: 'stage' | 'trick', player: string, number: number): Result[] =>
    [...answers].filter(([t]) => t.kind === kind && 'player' in t && t.player === player && t.number === number).map(([, answer]) => answer as Result);

  console.log(`attempts per stage: ${runs} for the random and simple players, ${throwerRuns} for the thrower`);
  console.log('stage goal       discs obst | thrower: won used  over   out | simple: won used  over   out | random: won used  over   out | thrower left: median quarter | stars (<- marks stars the rule would set otherwise)');
  for (const stage of STAGES) {
    const cells: string[] = [];
    let left: number[] = [];
    for (const player of ['thrower', 'simple', 'random']) {
      const ends = results('stage', player, stage.number);
      const won = ends.filter((r) => r.status === 'won');
      cells.push(`${percent(won.length, ends.length)} ${cell(median(won.map((r) => r.drops)))} ${percent(ends.filter((r) => r.status === 'overflow').length, ends.length)} ${percent(ends.filter((r) => r.status === 'out-of-discs').length, ends.length)}`);
      if (player === 'thrower') left = won.map((r) => stage.budget - r.drops);
    }
    const goal = `make ${stage.goal.n}${stage.goal.count > 1 ? ` x${stage.goal.count}` : ''}`;
    const rule = ruleStars(left, stage.budget - fewestDrops(stage));
    const stars = `${stage.stars[0]}, ${stage.stars[1]}${rule !== null && (rule[0] !== stage.stars[0] || rule[1] !== stage.stars[1]) ? `  <- the rule gives ${rule[0]}, ${rule[1]}` : ''}`;
    console.log(
      `${String(stage.number).padStart(5)} ${goal.padEnd(10)} ${String(stage.budget).padStart(5)} ${String(stage.obstacles?.length ?? 0).padStart(4)} |         ${cells[0]} |        ${cells[1]} |        ${cells[2]} |                 ${cell(median(left))} ${cell(quarter(left))} | ${stars}`,
    );
  }

  console.log(`\ntrick shots: ${trickRuns} attempts per dropper; window is the share of the grid of directions and speeds that wins`);
  console.log('shot name       discs throws | random won | simple won | window  neighbours');
  for (const shot of TRICK_SHOTS) {
    const won = (player: string): string => percent(results('trick', player, shot.number).filter((r) => r.status === 'won').length, trickRuns);
    const window = answers.get(windowTasks[shot.number - 1]) as Window;
    console.log(
      `${String(shot.number).padStart(4)} ${(shot.name ?? '').padEnd(14)} ${String(shot.budget).padStart(4)} ${String(SOLUTIONS[shot.number]?.length ?? 0).padStart(6)} |       ${won('random')} |       ${won('simple')} | ${(window.share * 100).toFixed(1).padStart(5)}%  ${window.neighbours}/9`,
    );
  }

  const endlessRuns = Math.min(runs, ENDLESS_RUNS);
  console.log(`\nendless jar, ${endlessRuns} runs per player`);
  console.log('player  |  made 5   6   7   8   9  10 | two 10s | chain>=3 | drops  longest chain  tens  score');
  for (const [name, dropper] of [['random', random], ['simple', simple()]] as const) {
    const ends: TumbleState[] = Array.from({ length: endlessRuns }, (_, i) => play(startTumble(ENDLESS_FIRST_SEED + i), dropper, ENDLESS_FIRST_SEED + i, ENDLESS_DROPS).state);
    const made = [5, 6, 7, 8, 9, 10].map((n) => percent(ends.filter((s) => s.highest >= n).length, endlessRuns));
    const sum = (pick: (s: TumbleState) => number): number => ends.reduce((total, s) => total + pick(s), 0) / endlessRuns;
    console.log(
      [
        name.padEnd(7),
        `|  ${made.join(' ')} |`,
        `${percent(ends.filter((s) => s.tens >= 2).length, endlessRuns)}    |`,
        `${percent(ends.filter((s) => s.longestChain >= 3).length, endlessRuns)}     |`,
        `${sum((s) => s.drops).toFixed(0).padStart(5)}  ${sum((s) => s.longestChain).toFixed(1).padStart(13)}  ${sum((s) => s.tens).toFixed(1).padStart(4)}  ${sum((s) => s.score).toFixed(0).padStart(5)}`,
      ].join(' '),
    );
  }
}

if (isMainThread) await main();
else parentPort?.postMessage((workerData as Task[]).map(run));
