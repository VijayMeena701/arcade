import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { WORD_SET, WORDS, evaluateGuess, suggestWordleGuess, type TileMark } from './logic';
import styles from './Wordle.module.css';
import { GameHud } from '@/components/arcade/hud';

type RoundStatus = 'playing' | 'won' | 'lost';

interface WordleStats {
  played: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
  distribution: number[];
}

interface WordleState {
  answer: string;
  guesses: string[];
  currentGuess: string;
  status: RoundStatus;
  stats: WordleStats;
}

type WordleAction =
  | { type: 'letter'; value: string }
  | { type: 'backspace' }
  | { type: 'fill'; value: string }
  | { type: 'submit' }
  | { type: 'new-puzzle'; answer: string };

const SAVE_KEY = 'arcade-wordle-save-v1';
const SAVE_VERSION = 1;
const MAX_GUESSES = 6;

const emptyStats = (): WordleStats => ({
  played: 0,
  wins: 0,
  currentStreak: 0,
  bestStreak: 0,
  distribution: Array(MAX_GUESSES).fill(0),
});

const safeCount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;

const normalizeStats = (value: unknown): WordleStats => {
  if (typeof value !== 'object' || value === null) return emptyStats();
  const raw = value as Partial<WordleStats>;
  const played = safeCount(raw.played);
  const wins = Math.min(played, safeCount(raw.wins));
  const currentStreak = Math.min(wins, safeCount(raw.currentStreak));
  const distribution = Array.isArray(raw.distribution)
    ? Array.from({ length: MAX_GUESSES }, (_, index) => safeCount(raw.distribution?.[index]))
    : Array(MAX_GUESSES).fill(0);
  return {
    played,
    wins,
    currentStreak,
    bestStreak: Math.max(currentStreak, safeCount(raw.bestStreak)),
    distribution,
  };
};

const chooseAnswer = (exclude?: string): string => {
  const pool = exclude ? WORDS.filter((word) => word !== exclude) : WORDS;
  return pool[Math.floor(Math.random() * pool.length)] ?? WORDS[0];
};

const newRound = (stats = emptyStats(), previousAnswer?: string): WordleState => ({
  answer: chooseAnswer(previousAnswer),
  guesses: [],
  currentGuess: '',
  status: 'playing',
  stats,
});

const loadGame = (): WordleState => {
  const fallback = newRound();
  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;

    const saved = JSON.parse(raw) as Partial<WordleState> & { version?: number };
    if (saved.version !== SAVE_VERSION || typeof saved.answer !== 'string' || !WORD_SET.has(saved.answer)) {
      return fallback;
    }

    const guesses = Array.isArray(saved.guesses)
      ? saved.guesses
        .filter((guess): guess is string => typeof guess === 'string' && WORD_SET.has(guess))
        .slice(0, MAX_GUESSES)
      : [];
    const solved = guesses.includes(saved.answer);
    const status: RoundStatus = solved
      ? 'won'
      : guesses.length >= MAX_GUESSES
        ? 'lost'
        : 'playing';
    const currentGuess = status === 'playing' && typeof saved.currentGuess === 'string'
      ? saved.currentGuess.toLowerCase().replace(/[^a-z]/g, '').slice(0, 5)
      : '';

    return {
      answer: saved.answer,
      guesses,
      currentGuess,
      status,
      stats: normalizeStats(saved.stats),
    };
  } catch {
    return fallback;
  }
};

const recordResult = (
  stats: WordleStats,
  won: boolean,
  guessCount: number,
): WordleStats => {
  const currentStreak = won ? stats.currentStreak + 1 : 0;
  const distribution = [...stats.distribution];
  if (won && guessCount >= 1 && guessCount <= MAX_GUESSES) {
    distribution[guessCount - 1]++;
  }
  return {
    played: stats.played + 1,
    wins: stats.wins + (won ? 1 : 0),
    currentStreak,
    bestStreak: Math.max(stats.bestStreak, currentStreak),
    distribution,
  };
};

const reducer = (state: WordleState, action: WordleAction): WordleState => {
  if (state.status !== 'playing' && action.type !== 'new-puzzle') return state;

  switch (action.type) {
    case 'letter':
      if (!/^[a-z]$/.test(action.value) || state.currentGuess.length >= 5) return state;
      return { ...state, currentGuess: state.currentGuess + action.value };
    case 'backspace':
      return { ...state, currentGuess: state.currentGuess.slice(0, -1) };
    case 'fill':
      if (!/^[a-z]{1,5}$/.test(action.value)) return state;
      return { ...state, currentGuess: action.value };
    case 'submit': {
      if (state.currentGuess.length !== 5 || !WORD_SET.has(state.currentGuess)) return state;
      const guesses = [...state.guesses, state.currentGuess];
      const won = state.currentGuess === state.answer;
      const lost = !won && guesses.length >= MAX_GUESSES;
      const status: RoundStatus = won ? 'won' : lost ? 'lost' : 'playing';
      return {
        ...state,
        guesses,
        currentGuess: '',
        status,
        stats: status === 'playing'
          ? state.stats
          : recordResult(state.stats, won, guesses.length),
      };
    }
    case 'new-puzzle':
      return {
        answer: action.answer,
        guesses: [],
        currentGuess: '',
        status: 'playing',
        stats: state.stats,
      };
    default:
      return state;
  }
};

const markClass = (mark?: TileMark): string => {
  if (mark === 'correct') return styles.tileCorrect;
  if (mark === 'present') return styles.tilePresent;
  if (mark === 'absent') return styles.tileAbsent;
  return '';
};

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

const Wordle = () => {
  const [game, dispatch] = useReducer(reducer, null, () => loadGame());
  const [toast, setToast] = useState('');
  const [shakeNonce, setShakeNonce] = useState(0);
  const [statsOpen, setStatsOpen] = useState(false);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify({ ...game, version: SAVE_VERSION }));
    } catch {
      // Keep the puzzle playable when browser storage is unavailable.
    }
  }, [game]);

  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
  }, []);

  const showFeedback = useCallback((message: string) => {
    setToast(message);
    setShakeNonce((nonce) => nonce + 1);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 1500);
  }, []);

  const showToast = useCallback((message: string, duration = 2600) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), duration);
  }, []);

  const requestHint = useCallback(() => {
    if (game.status !== 'playing') return;
    const history = game.guesses.map((guess) => ({
      guess,
      marks: evaluateGuess(game.answer, guess),
    }));
    const hint = suggestWordleGuess(WORDS, history);
    if (!hint) {
      showToast('NO HINT AVAILABLE');
      return;
    }
    dispatch({ type: 'fill', value: hint.word });
    showToast(
      hint.remaining <= 1
        ? `HINT: ${hint.word.toUpperCase()} IS THE ONLY WORD THAT FITS`
        : `HINT: TRY ${hint.word.toUpperCase()} — ${hint.remaining} WORDS STILL FIT`,
      3200,
    );
  }, [game.answer, game.guesses, game.status, showToast]);

  const submitGuess = useCallback(() => {
    if (game.status !== 'playing') return;
    if (game.currentGuess.length < 5) {
      showFeedback('Not enough letters');
      return;
    }
    if (!WORD_SET.has(game.currentGuess)) {
      showFeedback('Not in this word bank');
      return;
    }
    setToast('');
    dispatch({ type: 'submit' });
  }, [game.currentGuess, game.status, showFeedback]);

  const handleKey = useCallback((key: string) => {
    if (key === 'ENTER') {
      submitGuess();
    } else if (key === 'DELETE') {
      dispatch({ type: 'backspace' });
    } else {
      dispatch({ type: 'letter', value: key.toLowerCase() });
    }
  }, [submitGuess]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (statsOpen) {
        if (event.key === 'Escape') setStatsOpen(false);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === 'Enter') {
        if (event.target instanceof Element && event.target.closest('button')) return;
        event.preventDefault();
        submitGuess();
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        dispatch({ type: 'backspace' });
      } else if (/^[a-z]$/i.test(event.key)) {
        dispatch({ type: 'letter', value: event.key.toLowerCase() });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [statsOpen, submitGuess]);

  const keyMarks = useMemo(() => {
    const result = new Map<string, TileMark>();
    const priority: Record<TileMark, number> = { absent: 1, present: 2, correct: 3 };
    game.guesses.forEach((guess) => {
      evaluateGuess(game.answer, guess).forEach((mark, index) => {
        const letter = guess[index];
        const previous = result.get(letter);
        if (!previous || priority[mark] > priority[previous]) result.set(letter, mark);
      });
    });
    return result;
  }, [game.answer, game.guesses]);

  const startNextPuzzle = () => {
    setToast('');
    setShakeNonce(0);
    setStatsOpen(false);
    dispatch({ type: 'new-puzzle', answer: chooseAnswer(game.answer) });
  };

  const guessCount = game.guesses.length;
  const winRate = game.stats.played > 0
    ? Math.round((game.stats.wins / game.stats.played) * 100)
    : 0;
  const maxDistribution = Math.max(1, ...game.stats.distribution);

  return (
    <div className={styles.game}>
      <GameHud
        stats={[
          { id: 'streak', label: 'STREAK', value: game.stats.currentStreak, priority: 1 },
          { id: 'winrate', label: 'WIN %', value: `${winRate}%`, priority: 2 },
          { id: 'played', label: 'PLAYED', value: game.stats.played, priority: 3 },
        ]}
        primary={[
          { id: 'hint', label: 'HINT', onClick: requestHint, disabled: game.status !== 'playing' },
        ]}
        secondary={[
          { id: 'stats', label: 'STATS', onClick: () => setStatsOpen(true) },
          ...(game.status !== 'playing'
            ? [{ id: 'next', label: 'NEXT WORD', onClick: startNextPuzzle }]
            : []),
        ]}
        status={toast ? { message: toast, tone: 'info' } : null}
      />

      {game.status !== 'playing' && (
        <div className={`${styles.resultBanner} ${game.status === 'won' ? styles.resultWin : styles.resultLoss}`} role="status">
          <div>
            <span className={styles.resultKicker}>{game.status === 'won' ? 'PUZZLE SOLVED' : 'OUT OF GUESSES'}</span>
            <strong>{game.status === 'won' ? `Solved in ${guessCount}/6` : game.answer.toUpperCase()}</strong>
          </div>
          <button type="button" onClick={startNextPuzzle}>NEXT WORD <span>→</span></button>
        </div>
      )}

      <div className={styles.boardArea}>
        <div className={styles.board}>
          {Array.from({ length: MAX_GUESSES }, (_, rowIndex) => {
            const submittedGuess = game.guesses[rowIndex];
            const isCurrentRow = rowIndex === game.guesses.length && game.status === 'playing';
            const letters = submittedGuess ?? (isCurrentRow ? game.currentGuess : '');
            const marks = submittedGuess ? evaluateGuess(game.answer, submittedGuess) : [];
            const shaking = isCurrentRow && shakeNonce > 0;
            return (
              <div
                className={`${styles.tileRow} ${shaking ? styles.rowShake : ''}`}
                key={`${rowIndex}-${shaking ? shakeNonce : 0}`}
                role="group"
                aria-label={`Guess ${rowIndex + 1}`}
              >
                {Array.from({ length: 5 }, (_, columnIndex) => {
                  const letter = letters[columnIndex] ?? '';
                  const mark = marks[columnIndex];
                  const classes = [
                    styles.tile,
                    letter && !mark ? styles.tileFilled : '',
                    markClass(mark),
                    submittedGuess ? styles.tileReveal : '',
                  ].filter(Boolean).join(' ');
                  return (
                    <div
                      className={classes}
                      key={columnIndex}
                      style={submittedGuess ? { animationDelay: `${columnIndex * 110}ms` } : undefined}
                      aria-label={letter ? `${letter.toUpperCase()}${mark ? `, ${mark}` : ''}` : 'Empty'}
                    >
                      {letter.toUpperCase()}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.keyboard} aria-label="On-screen keyboard">
        {KEY_ROWS.map((row, rowIndex) => (
          <div className={styles.keyRow} key={row}>
            {rowIndex === 2 && (
              <button
                className={`${styles.key} ${styles.actionKey}`}
                type="button"
                data-wordle-key="delete"
                aria-label="Delete last letter"
                onClick={() => handleKey('DELETE')}
              >
                DEL
              </button>
            )}
            {[...row].map((letter) => {
              const mark = keyMarks.get(letter);
              return (
                <button
                  className={`${styles.key} ${mark ? styles[`key${mark[0].toUpperCase()}${mark.slice(1)}` as 'keyCorrect' | 'keyPresent' | 'keyAbsent'] : ''}`}
                  type="button"
                  data-wordle-key={letter}
                  key={letter}
                  aria-label={letter.toUpperCase()}
                  onClick={() => handleKey(letter)}
                >
                  {letter}
                </button>
              );
            })}
            {rowIndex === 2 && (
              <button
                className={`${styles.key} ${styles.actionKey} ${styles.enterKey}`}
                type="button"
                data-wordle-key="enter"
                aria-label="Submit guess"
                onClick={() => handleKey('ENTER')}
              >
                ENTER
              </button>
            )}
          </div>
        ))}
      </div>

      {statsOpen && (
        <div className={styles.modalBackdrop} onClick={() => setStatsOpen(false)}>
          <section
            className={styles.statsDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wordle-stats-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className={styles.closeButton}
              type="button"
              aria-label="Close statistics"
              onClick={() => setStatsOpen(false)}
            >
              ×
            </button>
            <span className={styles.kicker}>PLAYER RECORD</span>
            <h2 id="wordle-stats-title">Statistics</h2>
            <div className={styles.statsGrid}>
              <div><strong>{game.stats.played}</strong><span>Played</span></div>
              <div><strong>{winRate}%</strong><span>Win rate</span></div>
              <div><strong>{game.stats.currentStreak}</strong><span>Current streak</span></div>
              <div><strong>{game.stats.bestStreak}</strong><span>Best streak</span></div>
            </div>
            <div className={styles.distribution}>
              <h3>Guess distribution</h3>
              {game.stats.distribution.map((count, index) => (
                <div className={styles.distributionRow} key={index}>
                  <span>{index + 1}</span>
                  <div>
                    <i style={{ width: `${count === 0 ? 5 : Math.max(12, (count / maxDistribution) * 100)}%` }}>
                      {count}
                    </i>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default Wordle;
