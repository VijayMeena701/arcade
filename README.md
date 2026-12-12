# Arcade

A collection of classic arcade games rebuilt for the web — blueprint-styled, keyboard + touch friendly, zero dependencies beyond Next.js.

**Live:** [arcade](https://arcade.yourdomain.com) *(update with your domain)*

## Games

| # | Game | Controls |
|---|------|----------|
| 01 | Snake | Arrows / WASD / Swipe |
| 02 | Pong | Mouse / Drag / ↑↓ |
| 03 | Tetris | ←→/AD move · W rotate · Space drop |
| 04 | Flappy | Space / Click / Tap |

All games persist high scores in `localStorage` (`arcade-best-<game>`).

## Getting Started

```bash
npm install
npm run dev    # http://localhost:3000
```

Other scripts: `npm run build`, `npm run lint`, `npm start`.

## Project Structure

```
data/games.ts            # Game registry — add a game = one entry + one folder
pages/index.tsx          # Lobby (game index)
pages/play/[game].tsx    # Player route (SSG per game)
components/arcade/       # Shared chrome: GameShell, BestScore, styles
games/<id>/              # Self-contained game: component + CSS module + index.ts
styles/global.css        # Blueprint theme tokens
```

## Adding a game

1. Create `games/<id>/` with `<Name>.tsx`, `<Name>.module.css`, `index.ts` (default export via `next/dynamic` `ssr: false`)
2. Add an entry to `GAMES` in `data/games.ts` (`id`, `index`, `title`, `tagline`, `description`, `controls`, `accent`, `load`)
3. It appears on the lobby and gets `/play/<id>` automatically

## License

MIT
