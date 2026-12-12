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
    controls: 'MOUSE / DRAG / UP-DOWN',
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
];

export const COMING_SOON: { index: string; title: string }[] = [];

export function getGame(id: string): GameDef | undefined {
  return GAMES.find((g) => g.id === id);
}
