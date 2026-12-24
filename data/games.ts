import type { ComponentType } from 'react';

export type GameGenre = 'Arcade' | 'Shooter' | 'Puzzle' | 'Cards & Board' | 'Strategy';

export const GAME_GENRES: GameGenre[] = [
  'Arcade',
  'Shooter',
  'Puzzle',
  'Cards & Board',
  'Strategy',
];

export type GameDef = {
  id: string;
  index: string;
  title: string;
  genre: GameGenre;
  tagline: string;
  description: string;
  controls: string;
  /** Short control hint shown on touch devices. */
  touchControls: string;
  /** Playfield aspect: drives the cabinet rail breakpoint (see docs/plans/play-layout-redesign.md). */
  shape: 'tall' | 'square' | 'wide';
  accent: string;
  /** Phone orientation the game is designed for; tablets and desktops can use any. */
  orientation: 'portrait' | 'landscape' | 'any';
  load: () => Promise<{ default: ComponentType }>;
};

export const GAMES: GameDef[] = [
  {
    id: 'snake',
    index: '01',
    title: 'SNAKE',
    genre: 'Arcade',
    tagline: 'Grid survival protocol',
    description:
      "The classic arcade snake. Eat targets, grow longer, and don't hit the walls — or yourself. Golden bonuses are worth extra.",
    controls: 'ARROWS / WASD / SWIPE',
    touchControls: 'SWIPE ANYWHERE',
    accent: '#5cc8ff',
    orientation: 'portrait',
    shape: 'square',
    load: () => import('@/games/snake'),
  },
  {
    id: 'pong',
    index: '02',
    title: 'PONG',
    genre: 'Arcade',
    tagline: 'First to seven',
    description:
      'The original arcade sport. Slide your paddle, angle your shots, and out-rally the CPU. Every hit makes the ball faster.',
    controls: 'MOUSE / DRAG / LEFT-RIGHT',
    touchControls: 'DRAG TO MOVE',
    accent: '#ffb454',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/pong'),
  },
  {
    id: 'tetris',
    index: '03',
    title: 'TETRIS',
    genre: 'Puzzle',
    tagline: 'Stack to survive',
    description:
      'The falling-block legend. Rotate, slide, and clear lines before the stack reaches the top. Hold your best piece for later, or ask the Dellacherie hint engine where to drop.',
    controls: '←→/AD MOVE · W ROTATE · SPACE DROP · H HINT',
    touchControls: 'TAP ROTATE · DRAG MOVE · FLICK DROP',
    accent: '#b78cff',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/tetris'),
  },
  {
    id: 'flappy',
    index: '04',
    title: 'FLAPPY',
    genre: 'Arcade',
    tagline: 'Thread the gaps',
    description:
      'The one-button classic. Tap to flap, dodge the pipes, and chase a high score. Speed picks up as you survive.',
    controls: 'SPACE / CLICK / TAP',
    touchControls: 'TAP TO FLAP',
    accent: '#4ade80',
    orientation: 'any',
    shape: 'tall',
    load: () => import('@/games/flappy'),
  },
  {
    id: 'breakout',
    index: '05',
    title: 'BREAKOUT',
    genre: 'Arcade',
    tagline: 'Clear the wall',
    description:
      'The brick-breaking classic. Angle your shots off the paddle, clear every brick, and survive all three balls. Levels get faster.',
    controls: 'MOUSE / ←→ MOVE · SPACE LAUNCH',
    touchControls: 'DRAG PADDLE · TAP LAUNCH',
    accent: '#ff6b6b',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/breakout'),
  },
  {
    id: 'invaders',
    index: '06',
    title: 'INVADERS',
    genre: 'Shooter',
    tagline: 'Hold the line',
    description:
      'The shoot-em-up classic. Blast the marching alien grid before it reaches your ship — it moves faster as it thins out. Watch for the red UFO.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE',
    touchControls: 'DRAG TO MOVE · HOLD TO FIRE',
    accent: '#4ade80',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/invaders'),
  },
  {
    id: 'galaga',
    index: '07',
    title: 'GALAGA',
    genre: 'Shooter',
    tagline: 'Dual fighter protocol',
    description:
      'The legendary shooter. Enemies dive in formation runs, bosses fire tractor beams — rescue your captured fighter for a double ship.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE',
    touchControls: 'DRAG TO MOVE · HOLD TO FIRE',
    accent: '#5cc8ff',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/galaga'),
  },
  {
    id: 'asteroids',
    index: '08',
    title: 'ASTEROIDS',
    genre: 'Shooter',
    tagline: 'Clear the belt',
    description:
      'The vector classic. Rotate, thrust, and blast rocks into smaller ones. Everything wraps around the screen — including you.',
    controls: '←→ ROTATE · ↑ THRUST · SPACE FIRE',
    touchControls: 'SLIDE LEFT ROTATE · RIGHT FIRE / ↑ THRUST',
    accent: '#9adcff',
    orientation: 'landscape',
    shape: 'wide',
    load: () => import('@/games/asteroids'),
  },
  {
    id: 'centipede',
    index: '09',
    title: 'CENTIPEDE',
    genre: 'Shooter',
    tagline: 'Hold the line',
    description:
      'The segmented swarm classic. Shoot the chain — every hit splits it — and dodge the flea and spider bonus targets.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE',
    touchControls: 'DRAG TO MOVE · HOLD TO FIRE',
    accent: '#4ade80',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/centipede'),
  },
  {
    id: 'defender',
    index: '10',
    title: 'DEFENDER',
    genre: 'Shooter',
    tagline: 'Last line of Earth',
    description:
      'The side-scrolling shooter. Blasts descend in waves — kill them before they land, because the ones that do come back angrier.',
    controls: '←→/AD OR DRAG · SPACE/Z FIRE · B BOMB',
    touchControls: 'DRAG · HOLD TO FIRE · BOMB',
    accent: '#ffb454',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/defender'),
  },
  {
    id: 'drmario',
    index: '11',
    title: 'DR. MARIO',
    genre: 'Puzzle',
    tagline: 'Clear the bottle',
    description:
      'The virus-fighting puzzler. Drop two-block capsules, match 4 of a kind in a row or column, and empty the bottle before it overflows.',
    controls: '←→/AD MOVE · ↑ ROTATE · SPACE DROP · H HINT',
    touchControls: 'TAP ROTATE · DRAG MOVE · FLICK DROP',
    accent: '#ff6b6b',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/drmario'),
  },
  {
    id: 'racer',
    index: '12',
    title: 'TOP RACER',
    genre: 'Arcade',
    tagline: 'Three laps, five cars',
    description:
      'High-speed circuit racing. Out-drive four AI rivals over three laps of a winding track — mind the grass, the corners, and the rubber-banding.',
    controls: '↑ GAS · ↓ BRAKE · ←→ STEER',
    touchControls: 'SLIDE LEFT STEER · HOLD RIGHT GAS / ↓ BRK',
    accent: '#4ade80',
    orientation: 'landscape',
    shape: 'wide',
    load: () => import('@/games/racer'),
  },
  {
    id: 'solitaire',
    index: '13',
    title: 'SOLITAIRE',
    genre: 'Cards & Board',
    tagline: 'Klondike patience',
    description:
      'The classic Klondike card game. Stack alternating colors downward on the tableau, build all four foundations from Ace to King, and clear the deck.',
    controls: 'DRAG / CLICK · SPACE DRAW · Z UNDO',
    touchControls: 'TAP OR DRAG CARDS',
    accent: '#5cc8ff',
    orientation: 'any',
    shape: 'wide',
    load: () => import('@/games/solitaire'),
  },
  {
    id: 'cookieclicker',
    index: '14',
    title: 'COOKIE CLICKER',
    genre: 'Strategy',
    tagline: 'Build a bigger bake',
    description:
      'Bake cookies by hand, reinvest in a growing production line, and let your little bakery work while you are away.',
    controls: 'CLICK / TAP COOKIE · BUY BUILDINGS',
    touchControls: 'TAP COOKIE · BUY UPGRADES',
    accent: '#f1b35f',
    orientation: 'portrait',
    shape: 'wide',
    load: () => import('@/games/cookieclicker'),
  },
  {
    id: 'wordle',
    index: '15',
    title: 'WORDLE',
    genre: 'Puzzle',
    tagline: 'Six guesses, one word',
    description:
      'Find the hidden five-letter word in six guesses. Use the color feedback to narrow the answer and keep your streak alive. Green means the right letter in the right spot; gold means the right letter in the wrong spot.',
    controls: 'TYPE WORD · ENTER SUBMIT · BACKSPACE DELETE · HINT BUTTON',
    touchControls: 'TAP THE KEYBOARD',
    accent: '#8fca7a',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/wordle'),
  },
  {
    id: 'spider',
    index: '16',
    title: 'SPIDER SOLITAIRE',
    genre: 'Cards & Board',
    tagline: 'Eight runs to freedom',
    description:
      'Build eight same-suit sequences from King down to Ace across ten columns. Choose one, two, or four suits and clear the tableau.',
    controls: 'DRAG / TAP TO MOVE · SPACE DEAL · Z UNDO',
    touchControls: 'TAP OR DRAG RUNS',
    accent: '#68cfb7',
    orientation: 'landscape',
    shape: 'wide',
    load: () => import('@/games/spider'),
  },
  {
    id: 'pvz',
    index: '17',
    title: 'PLANTS VS ZOMBIES',
    genre: 'Strategy',
    tagline: 'Defend the lawn',
    description:
      'Harvest sunlight, plant peashooters and wall-nuts across five lanes, and hold back waves of zombies before they reach your house.',
    controls: '1-6 / CLICK PLANT · X SHOVEL · F 2X SPEED',
    touchControls: 'TAP SEED · TAP LAWN · TAP SUNS',
    accent: '#7ee068',
    orientation: 'landscape',
    shape: 'wide',
    load: () => import('@/games/pvz'),
  },
  {
    id: 'freecell',
    index: '18',
    title: 'FREECELL',
    genre: 'Cards & Board',
    tagline: 'Every card face up',
    description:
      'The open-information card classic. Use four temporary cells, build alternating-color sequences downward, and raise all four foundations from Ace to King.',
    controls: 'DRAG / TAP · H HINT · A AUTO · Z UNDO',
    touchControls: 'TAP OR DRAG CARDS',
    accent: '#e9c46a',
    orientation: 'landscape',
    shape: 'wide',
    load: () => import('@/games/freecell'),
  },
  {
    id: 'blackjack',
    index: '19',
    title: 'BLACKJACK',
    genre: 'Cards & Board',
    tagline: 'Beat the dealer to 21',
    description:
      'Six-deck casino blackjack with 3:2 payouts, splits up to four hands, double down, insurance, late surrender, Perfect Pairs, and Basic Strategy hints.',
    controls: 'H HIT · S STAND · D DOUBLE · P SPLIT · R SURRENDER · Q HINT',
    touchControls: 'TAP CHIPS · TAP ACTIONS',
    accent: '#f0b857',
    orientation: 'any',
    shape: 'wide',
    load: () => import('@/games/blackjack'),
  },
  {
    id: 'chess',
    index: '20',
    title: 'CHESS',
    genre: 'Cards & Board',
    tagline: 'Checkmate protocol',
    description:
      'Full-rules tournament chess with castling, en passant, promotion, threefold & 50-move draws, alpha-beta CPU in three tiers, pass-and-play, clocks, and hints.',
    controls: 'DRAG / TAP · H HINT · Z UNDO · F FLIP',
    touchControls: 'TAP OR DRAG PIECES',
    accent: '#7cd992',
    orientation: 'any',
    shape: 'wide',
    load: () => import('@/games/chess'),
  },
  {
    id: '2048',
    index: '21',
    title: '2048',
    genre: 'Puzzle',
    tagline: 'Slide to double',
    description:
      'Slide and merge matching powers of two across 3×3, 4×4, or 5×5 boards. Chain combos toward 2048 and keep going with undo and expectimax hints.',
    controls: 'ARROWS / WASD · H HINT · Z UNDO · N NEW',
    touchControls: 'SWIPE TO SLIDE',
    accent: '#ffb703',
    orientation: 'any',
    shape: 'square',
    load: () => import('@/games/2048'),
  },
  {
    id: 'pinball',
    index: '22',
    title: 'PINBALL',
    genre: 'Arcade',
    tagline: 'Silver ball wizardry',
    description:
      'Neon cabinet pinball with spring plunger, tapered flippers, pop bumpers, slingshots, drop-target Multiball, B·O·N bonus lanes, spinner, kickback, and tilt.',
    controls: '←→ / A·D FLIP · HOLD SPACE LAUNCH · ↑ NUDGE',
    touchControls: 'TAP LEFT / RIGHT · HOLD LAUNCH',
    accent: '#ff9f43',
    orientation: 'portrait',
    shape: 'tall',
    load: () => import('@/games/pinball'),
  },
  {
    id: 'rushhour',
    index: '23',
    title: 'RUSH HOUR',
    genre: 'Puzzle',
    tagline: 'Escape the gridlock',
    description:
      'Slide blocking cars and trucks across 24 solver-verified puzzles and endless random jams to guide the red car to the exit in minimum moves.',
    controls: 'DRAG / TAP · ARROWS MOVE · H HINT · Z UNDO · L LEVELS',
    touchControls: 'DRAG OR TAP VEHICLES',
    accent: '#ff6b6b',
    orientation: 'any',
    shape: 'square',
    load: () => import('@/games/rushhour'),
  },
  {
    id: 'pipemania',
    index: '24',
    title: 'PIPE MANIA',
    genre: 'Puzzle',
    tagline: 'Contain the ooze',
    description:
      'Lay interlocking pipes from the 5-piece queue before the green ooze overflows. Cross + junctions twice for +500 and rush flow for bonus points.',
    controls: 'CLICK / TAP PLACE · ARROWS + SPACE · H HINT · F FAST FLOW',
    touchControls: 'TAP GRID TO PLACE PIPES',
    accent: '#2ee88a',
    orientation: 'any',
    shape: 'square',
    load: () => import('@/games/pipemania'),
  },
];

export const COMING_SOON: { index: string; title: string }[] = [];

export function getGame(id: string): GameDef | undefined {
  return GAMES.find((g) => g.id === id);
}
