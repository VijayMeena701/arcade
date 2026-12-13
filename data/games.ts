import type { ComponentType } from 'react';

export type GameDef = {
  id: string;
  index: string;
  title: string;
  tagline: string;
  description: string;
  controls: string;
  accent: string;
  load: () => Promise<{ default: ComponentType }>;
};

export const GAMES: GameDef[] = [
  {
    id: 'snake',
    index: '01',
    title: 'SNAKE',
    tagline: 'Grid survival protocol',
    description:
      "The classic arcade snake. Eat targets, grow longer, and don't hit the walls — or yourself. Golden bonuses are worth extra.",
    controls: 'ARROWS / WASD / SWIPE',
    accent: '#5cc8ff',
    load: () => import('@/games/snake'),
  },
  {
    id: 'pong',
    index: '02',
    title: 'PONG',
    tagline: 'First to seven',
    description:
      'The original arcade sport. Slide your paddle, angle your shots, and out-rally the CPU. Every hit makes the ball faster.',
    controls: 'MOUSE / DRAG / LEFT-RIGHT',
    accent: '#ffb454',
    load: () => import('@/games/pong'),
  },
  {
    id: 'tetris',
    index: '03',
    title: 'TETRIS',
    tagline: 'Stack to survive',
    description:
      'The falling-block legend. Rotate, slide, and clear lines before the stack reaches the top. Hold your best piece for later.',
    controls: '←→/AD MOVE · W ROTATE · SPACE DROP',
    accent: '#b78cff',
    load: () => import('@/games/tetris'),
  },
  {
    id: 'flappy',
    index: '04',
    title: 'FLAPPY',
    tagline: 'Thread the gaps',
    description:
      'The one-button classic. Tap to flap, dodge the pipes, and chase a high score. Speed picks up as you survive.',
    controls: 'SPACE / CLICK / TAP',
    accent: '#4ade80',
    load: () => import('@/games/flappy'),
  },
  {
    id: 'breakout',
    index: '05',
    title: 'BREAKOUT',
    tagline: 'Clear the wall',
    description:
      'The brick-breaking classic. Angle your shots off the paddle, clear every brick, and survive all three balls. Levels get faster.',
    controls: 'MOUSE / ←→ MOVE · SPACE LAUNCH',
    accent: '#ff6b6b',
    load: () => import('@/games/breakout'),
  },
  {
    id: 'invaders',
    index: '06',
    title: 'INVADERS',
    tagline: 'Hold the line',
    description:
      'The shoot-em-up classic. Blast the marching alien grid before it reaches your ship — it moves faster as it thins out. Watch for the red UFO.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE',
    accent: '#4ade80',
    load: () => import('@/games/invaders'),
  },
  {
    id: 'galaga',
    index: '07',
    title: 'GALAGA',
    tagline: 'Dual fighter protocol',
    description:
      'The legendary shooter. Enemies dive in formation runs, bosses fire tractor beams — rescue your captured fighter for a double ship.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE',
    accent: '#5cc8ff',
    load: () => import('@/games/galaga'),
  },
  {
    id: 'asteroids',
    index: '08',
    title: 'ASTEROIDS',
    tagline: 'Clear the belt',
    description:
      'The vector classic. Rotate, thrust, and blast rocks into smaller ones. Everything wraps around the screen — including you.',
    controls: '←→ ROTATE · ↑ THRUST · SPACE FIRE',
    accent: '#9adcff',
    load: () => import('@/games/asteroids'),
  },
  {
    id: 'centipede',
    index: '09',
    title: 'CENTIPEDE',
    tagline: 'Hold the line',
    description:
      'The segmented swarm classic. Shoot the chain — every hit splits it — and dodge the flea and spider bonus targets.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE',
    accent: '#4ade80',
    load: () => import('@/games/centipede'),
  },
  {
    id: 'defender',
    index: '10',
    title: 'DEFENDER',
    tagline: 'Last line of Earth',
    description:
      'The side-scrolling shooter. Blasts descend in waves — kill them before they land, because the ones that do come back angrier.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE · B BOMB',
    accent: '#ffb454',
    load: () => import('@/games/defender'),
  },
  {
    id: 'drmario',
    index: '11',
    title: 'DR. MARIO',
    tagline: 'Clear the bottle',
    description:
      'The virus-fighting puzzler. Drop two-block capsules, match 4 of a kind in a row or column, and empty the bottle before it overflows.',
    controls: '←→/AD MOVE · ↑ ROTATE · SPACE DROP',
    accent: '#ff6b6b',
    load: () => import('@/games/drmario'),
  },
  {
    id: 'racer',
    index: '12',
    title: 'TOP RACER',
    tagline: 'Three laps, five cars',
    description:
      'High-speed circuit racing. Out-drive four AI rivals over three laps of a winding track — mind the grass, the corners, and the rubber-banding.',
    controls: '↑ GAS · ↓ BRAKE · ←→ STEER',
    accent: '#4ade80',
    load: () => import('@/games/racer'),
  },
  {
    id: 'solitaire',
    index: '13',
    title: 'SOLITAIRE',
    tagline: 'Klondike patience',
    description:
      'The classic Klondike card game. Stack alternating colors downward on the tableau, build all four foundations from Ace to King, and clear the deck.',
    controls: 'DRAG / CLICK · SPACE DRAW · Z UNDO',
    accent: '#5cc8ff',
    load: () => import('@/games/solitaire'),
  },
  {
    id: 'cookieclicker',
    index: '14',
    title: 'COOKIE CLICKER',
    tagline: 'Build a bigger bake',
    description:
      'Bake cookies by hand, reinvest in a growing production line, and let your little bakery work while you are away.',
    controls: 'CLICK / TAP COOKIE · BUY BUILDINGS',
    accent: '#f1b35f',
    load: () => import('@/games/cookieclicker'),
  },
  {
    id: 'wordle',
    index: '15',
    title: 'WORDLE',
    tagline: 'Six guesses, one word',
    description:
      'Find the hidden five-letter word in six guesses. Use the color feedback to narrow the answer and keep your streak alive.',
    controls: 'TYPE WORD · ENTER SUBMIT · BACKSPACE DELETE',
    accent: '#8fca7a',
    load: () => import('@/games/wordle'),
  },
];

export const COMING_SOON: { index: string; title: string }[] = [];

export function getGame(id: string): GameDef | undefined {
  return GAMES.find((g) => g.id === id);
}
