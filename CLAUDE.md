# Tenfold

A number puzzle for phones and desktops, written in TypeScript: swipe tiles together to make ten and clear every number, across 100 levels, a daily and Flow, an endless mode where the board fills up. It installs as an app and plays offline.

```sh
npm ci                # install
npm run dev           # dev server
npm run typecheck     # tsc --noEmit
npm test              # engine, level, Flow and progress tests (vitest)
npm run build         # production build into dist/
npm run levels        # regenerate src/levels/ (commit the result)
npm run flow:sim      # Flow win rates per round for a careless and a greedy player
```

CI runs `npm ci`, typecheck, tests and the build; run them locally before a push.

`src/engine/` is pure game logic (no DOM, no clock, no `Math.random`); levels are fixed boards and a Flow run is drawn from a seed the caller passes.

The owner's personal rules (`colangelolabs/dotai`) load first as user rules.
The repository's rules are in `.claude/rules/`.
