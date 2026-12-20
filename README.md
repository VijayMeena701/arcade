# Arcade

A collection of classic arcade games rebuilt for the web — blueprint-styled, keyboard + touch friendly, zero dependencies beyond Next.js.

**Live:** [arcade](https://arcade.yourdomain.com) *(update with your domain)*

## Games

| # | Game | Controls |
|---|------|----------|
| 01 | Snake | Arrows / WASD / Swipe |
| 02 | Pong | Mouse / Drag / ←→ |
| 03 | Tetris | ←→/AD move · W rotate · Space drop |
| 04 | Flappy | Space / Click / Tap |
| 05 | Breakout | Mouse / ←→ move · Space launch |
| 06 | Invaders | ←→/AD or drag · Space/Z fire |
| 07 | Galaga | ←→/AD or drag · Space/Z fire |
| 08 | Asteroids | ←→ rotate · ↑ thrust · Space fire |
| 09 | Centipede | ←→/AD or drag · Space/Z fire |
| 10 | Defender | ←→/AD or drag · Space/Z fire · B bomb |
| 11 | Dr. Mario | ←→/AD move · ↑ rotate · Space drop |
| 12 | Top Racer | ↑ gas · ↓ brake · ←→ steer |
| 13 | Solitaire | Drag / click · Space draw · Z undo |
| 14 | Cookie Clicker | Click/tap cookie · Buy buildings |
| 15 | Wordle | Type word · Enter submit · Backspace delete |
| 16 | Spider Solitaire | Drag/tap to move · Space deal · Z undo |
| 17 | Plants vs Zombies | 1-6/click plant · X shovel · F 2x speed |
| 18 | FreeCell | Drag/tap · H hint · A auto · Z undo |
| 19 | Blackjack | H hit · S stand · D double · P split · R surrender · Q hint |
| 20 | Chess | Drag/tap · H hint · Z undo · F flip |
| 21 | 2048 | Arrows / WASD / Swipe · H hint · Z undo |
| 22 | Pinball | ←→/A·D flip · Space launch · ↑ nudge |
| 23 | Rush Hour | Drag/tap · Arrows move · H hint · Z undo · L levels |
| 24 | Pipe Mania | Click/tap place · Arrows + Space · F fast flow |

All games persist high scores in `localStorage` (`arcade-best-<game>`).

## Getting Started

```bash
npm install
npm run dev    # http://localhost:3000
```

Other scripts: `npm run build`, `npm run lint`, `npm test`, `npm start`.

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
