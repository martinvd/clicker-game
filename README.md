# clicker-game

A clicker game built with [Phaser](https://phaser.io), TypeScript and [Vite](https://vite.dev).

## Getting started

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev      # start the dev server at http://localhost:5173
npm run build    # type-check and build to dist/
npm run preview  # serve the production build locally
```

## Layout

- `src/main.ts` creates the Phaser game and registers scenes.
- `src/scenes/` holds the game scenes. `MainScene` is a starter scene with a clickable button and a counter.
- `public/` is for static assets served as-is.
