/** The one Node API the generator uses, declared here so no `@types/node` dependency is needed. */
declare module 'node:fs' {
  export function writeFileSync(path: URL, data: string): void;
}

/** The process members the Flow and Tumble simulations use. */
declare module 'node:process' {
  export const argv: readonly string[];
  export function exit(code: number): never;
}
