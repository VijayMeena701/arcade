// Planned games backlog — rendered as the ROADMAP section on the lobby.
// When a game ships, remove it here and add it to GAMES in data/games.ts.

export type UpcomingCategory = {
  category: string;
  games: string[];
};

export const UPCOMING: UpcomingCategory[] = [
  {
    category: 'Action / Reflex',
    games: [
      'Missile Command',
      'Robotron 2084',
      'Bubble Bobble',
      'Rainbow Islands',
      'Gradius',
      'R-Type',
      'Contra',
      'Metal Slug',
    ],
  },
  {
    category: 'Arcade Classics',
    games: [
      'Pac-Man',
      'Donkey Kong',
      'Frogger',
      'Q*bert',
      'Dig Dug',
      'Bomberman',
      'Mario Bros',
      'Paperboy',
      'Paper Toss',
      'Hoop Shoot',
    ],
  },
  {
    category: 'Puzzle',
    games: [
      'Panel de Pon',
      'Puzzle Bobble',
      'Columns',
      'Mean Bean Machine',
      'Puyo Puyo',
      'Connect Four',
      'Reversi',
      'Chinese Checkers',
      'Sudoku',
      'Nonogram',
      'Lights Out',
      '2048',
      'Threes',
      'Klotski',
      'Rush Hour',
      'Ricochet Robots',
      'SameGame',
      'Pipe Mania',
      'Tangram',
    ],
  },
  {
    category: 'Platformers',
    games: [
      'Dino Runner',
      'Jetpack Joyride',
      'Doodle Jump',
      'Alto Skier',
      'Canabalt',
      'Icy Tower',
      'Helicopter',
      'Getting Over It',
      'Swing Copters',
    ],
  },
  {
    category: 'Sports / Racing',
    games: [
      'Excitebike',
      'Desert Bus',
      'Neon Pong',
      'Curve Pong',
      'Multiball Pong',
      'Air Hockey',
      'Table Tennis',
      'Mini Golf',
      'Basketball',
      'Archery',
      'Penalty Kicks',
      'Cricket',
      'Baseball',
    ],
  },
  {
    category: 'Cards / Board',
    games: [
      'FreeCell',
      'Blackjack',
      'Video Poker',
      'Mahjong Solitaire',
      'Checkers',
      'Chess',
      'Backgammon',
      'Ludo',
      'Snakes & Ladders',
      'Dominoes',
      'Hearts',
      'Gin Rummy',
    ],
  },
  {
    category: 'Word / Trivia',
    games: [
      'Hangman',
      'Typing Racer',
      'Quiz',
      'Anagram',
      'Mini Crossword',
    ],
  },
  {
    category: 'Idle / Incremental',
    games: [
      'Adventure Capitalist',
      'Egg Inc',
      'A Dark Room',
      'Universal Paperclips',
    ],
  },
  {
    category: 'Tower Defense / Strategy',
    games: [
      'Kingdom Rush',
      'Plants vs Zombies',
      'Desktop TD',
      'Auto-Battler',
    ],
  },
  {
    category: 'Misc / Novelty',
    games: [
      'Simon',
      'Memory Match',
      'Whack-a-Mole',
      'Operation',
      'Catch',
      'Stack',
      'Helix Jump',
      'Twister',
      'Rock Paper Scissors',
      'Higher-Lower',
      'Yahtzee',
      'Liar\u2019s Dice',
      'Roulette',
      'Slot Machine',
      'Pinball',
      'Pachinko',
      'Osu! Rhythm',
      'Friday Night Funkin',
    ],
  },
];

export const UPCOMING_COUNT = UPCOMING.reduce((n, c) => n + c.games.length, 0);
