# Tenfold

A number puzzle for phones and desktops, written in TypeScript: swipe tiles together to make ten and clear every number, across 100 levels and a daily. It installs as an app and plays offline.

```sh
npm ci                # install
npm run dev           # dev server
npm run typecheck     # tsc --noEmit
npm test              # engine, level and progress tests (vitest)
npm run build         # production build into dist/
npm run levels        # regenerate src/levels/ (commit the result)
```

CI runs `npm ci`, typecheck, tests and the build; run them locally before a push.

`src/engine/` is pure game logic (no DOM, no clock, no `Math.random`); levels are fixed boards.

The owner's personal rules (`colangelolabs/dotai`) load first as user rules.
The repository's rules are in `.claude/rules/`.
