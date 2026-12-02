# Tenfold

A number puzzle for phones and desktops, written in TypeScript: swipe tiles together, push past ten, and chain the carries. It installs as an app and plays offline.

```sh
npm ci                # install
npm run dev           # dev server
npm run typecheck     # tsc --noEmit
npm test              # engine unit tests (vitest)
npm run build         # production build into dist/
```

CI runs `npm ci`, typecheck, tests and the build; run them locally before a push.

`src/engine/` is pure game logic (no DOM, no clock, no `Math.random`); callers pass seeds.

The owner's personal rules (`colangelolabs/dotai`) load first as user rules.
The repository's rules are in `.claude/rules/`.
