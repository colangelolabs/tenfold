/** The Node APIs the scripts use, declared here so no `@types/node` dependency is needed. */
declare module 'node:fs' {
  export function writeFileSync(path: URL, data: string): void;
}

/** The process members the Flow and Tumble simulations use. */
declare module 'node:process' {
  export const argv: readonly string[];
  export function exit(code: number): never;
}

/** What the Tumble simulation asks of the machine: how many threads to spread its work over. */
declare module 'node:os' {
  export function availableParallelism(): number;
}

/** The worker threads the Tumble simulation spreads its attempts over. */
declare module 'node:worker_threads' {
  export const isMainThread: boolean;
  export const workerData: unknown;
  export const parentPort: { postMessage(value: unknown): void } | null;
  export class Worker {
    constructor(file: URL, options: { workerData: unknown });
    once(event: 'message', listener: (value: never) => void): this;
    once(event: 'error', listener: (error: Error) => void): this;
  }
}
