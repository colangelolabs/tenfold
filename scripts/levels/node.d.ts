/** The one Node API the generator uses, declared here so no `@types/node` dependency is needed. */
declare module 'node:fs' {
  export function writeFileSync(path: URL, data: string): void;
}

/** The one process field the Flow and Sweep simulations read. */
declare module 'node:process' {
  export const argv: readonly string[];
}
