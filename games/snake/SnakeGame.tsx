import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ARCADE_PAUSE_EVENT } from '@/components/arcade/mobile';
import styles from './SnakeGame.module.css';

type Position = [number, number];
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
type GameStatus = 'ready' | 'playing' | 'paused' | 'gameover';

const DIRS: Record<Direction, Position> = {
    UP: [-1, 0],
    DOWN: [1, 0],
    LEFT: [0, -1],
    RIGHT: [0, 1],
};

const OPPOSITE: Record<Direction, Direction> = {
    UP: 'DOWN',
    DOWN: 'UP',
    LEFT: 'RIGHT',
    RIGHT: 'LEFT',
};

const START_SPEED = 135; // ms per tick
const MIN_SPEED = 55;
const SPEED_STEP = 4;
const FOOD_SCORE = 10;
const BONUS_SCORE = 50;
const BONUS_EVERY = 4; // spawn bonus food every N regular foods
const BONUS_LIFETIME = 7000; // ms
const BEST_KEY = 'arcade-best-snake';
const MIN_CELL_SIZE = 20; // px

const KEY_DIRS: Record<string, Direction> = {
    ArrowUp: 'UP', w: 'UP', W: 'UP',
    ArrowDown: 'DOWN', s: 'DOWN', S: 'DOWN',
    ArrowLeft: 'LEFT', a: 'LEFT', A: 'LEFT',
    ArrowRight: 'RIGHT', d: 'RIGHT', D: 'RIGHT',
};

const HEAD_CLASS: Record<Direction, string> = {
    UP: styles.headUp,
    DOWN: styles.headDown,
    LEFT: styles.headLeft,
    RIGHT: styles.headRight,
};

const SnakeGame = () => {
    const [snake, setSnake] = useState<Position[]>([]);
    const [food, setFood] = useState<Position>([0, 0]);
    const [bonusFood, setBonusFood] = useState<Position | null>(null);
    const [score, setScore] = useState(0);
    const [best, setBest] = useState(() => {
        try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
    });
    const [speed, setSpeed] = useState(START_SPEED);
    const [status, setStatus] = useState<GameStatus>('ready');
    const [won, setWon] = useState(false);
    const [heading, setHeading] = useState<Direction>('RIGHT');
    const [isNewBest, setIsNewBest] = useState(false);
    const [muted, setMuted] = useState(false);
    const [boardSize, setBoardSize] = useState(600);
    const [gridSize, setGridSize] = useState(20);

    // Refs mirror state so the game loop never reads stale values
    const snakeRef = useRef<Position[]>([]);
    const foodRef = useRef<Position>([0, 0]);
    const bonusRef = useRef<Position | null>(null);
    const bonusExpiryRef = useRef(0);
    const dirRef = useRef<Direction>('RIGHT');
    const queueRef = useRef<Direction[]>([]);
    const statusRef = useRef<GameStatus>('ready');
    const scoreRef = useRef(0);
    const bestRef = useRef(best);
    const speedRef = useRef(START_SPEED);
    const gridSizeRef = useRef(20);
    const foodsEatenRef = useRef(0);
    const mutedRef = useRef(false);
    const audioRef = useRef<AudioContext | null>(null);
    const swipeRef = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
    const stageRef = useRef<HTMLDivElement>(null);

    // ---------- synced setters ----------
    const setSnakeSync = useCallback((v: Position[]) => { snakeRef.current = v; setSnake(v); }, []);
    const setFoodSync = useCallback((v: Position) => { foodRef.current = v; setFood(v); }, []);
    const setBonusSync = useCallback((v: Position | null) => { bonusRef.current = v; setBonusFood(v); }, []);
    const setStatusSync = useCallback((v: GameStatus) => { statusRef.current = v; setStatus(v); }, []);
    const setScoreSync = useCallback((v: number) => { scoreRef.current = v; setScore(v); }, []);
    const setSpeedSync = useCallback((v: number) => { speedRef.current = v; setSpeed(v); }, []);

    // ---------- audio ----------
    const ensureAudio = () => {
        if (!audioRef.current) {
            const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            audioRef.current = new Ctx();
        }
        if (audioRef.current.state === 'suspended') void audioRef.current.resume();
    };

    const playTone = useCallback((freqA: number, freqB: number, duration: number, type: OscillatorType = 'square', volume = 0.04) => {
        const ctx = audioRef.current;
        if (!ctx || mutedRef.current) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqA, ctx.currentTime);
        if (freqB !== freqA) {
            osc.frequency.exponentialRampToValueAtTime(freqB, ctx.currentTime + duration);
        }
        gain.gain.setValueAtTime(volume, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration);
    }, []);

    const playEat = useCallback(() => playTone(520, 940, 0.09), [playTone]);
    const playBonus = useCallback(() => {
        playTone(660, 1320, 0.1, 'triangle', 0.06);
        setTimeout(() => playTone(880, 1760, 0.12, 'triangle', 0.06), 90);
    }, [playTone]);
    const playGameOver = useCallback((wonGame: boolean) => {
        if (wonGame) {
            playTone(523, 523, 0.12, 'triangle', 0.06);
            setTimeout(() => playTone(659, 659, 0.12, 'triangle', 0.06), 120);
            setTimeout(() => playTone(784, 784, 0.25, 'triangle', 0.06), 240);
        } else {
            playTone(320, 70, 0.5, 'sawtooth', 0.05);
        }
    }, [playTone]);

    // ---------- board helpers ----------
    const freeCell = useCallback((occupied: Position[]): Position | null => {
        const g = gridSizeRef.current;
        const taken = new Set(occupied.map(([x, y]) => x * g + y));
        for (let i = 0; i < 300; i++) {
            const c: Position = [Math.floor(Math.random() * g), Math.floor(Math.random() * g)];
            if (!taken.has(c[0] * g + c[1])) return c;
        }
        const free: Position[] = [];
        for (let x = 0; x < g; x++) {
            for (let y = 0; y < g; y++) {
                if (!taken.has(x * g + y)) free.push([x, y]);
            }
        }
        return free.length ? free[Math.floor(Math.random() * free.length)] : null;
    }, []);

    const spawnFood = useCallback((snakeBody: Position[], alsoAvoid?: Position | null) => {
        const occupied = alsoAvoid ? [...snakeBody, alsoAvoid] : snakeBody;
        const cell = freeCell(occupied);
        if (cell) setFoodSync(cell);
    }, [freeCell, setFoodSync]);

    const spawnBonus = useCallback((snakeBody: Position[]) => {
        const cell = freeCell([...snakeBody, foodRef.current]);
        if (cell) {
            bonusExpiryRef.current = Date.now() + BONUS_LIFETIME;
            setBonusSync(cell);
        }
    }, [freeCell, setBonusSync]);

    const clearBonus = useCallback(() => setBonusSync(null), [setBonusSync]);

    const resetBoard = useCallback(() => {
        const g = gridSizeRef.current;
        const cx = Math.floor(g / 2);
        const cy = Math.floor(g / 2);
        const body: Position[] = [[cx, cy], [cx, cy - 1], [cx, cy - 2]];
        setSnakeSync(body);
        dirRef.current = 'RIGHT';
        setHeading('RIGHT');
        queueRef.current = [];
        setIsNewBest(false);
        setScoreSync(0);
        setSpeedSync(START_SPEED);
        foodsEatenRef.current = 0;
        clearBonus();
        setWon(false);
        spawnFood(body);
    }, [setSnakeSync, setScoreSync, setSpeedSync, clearBonus, spawnFood]);

    // ---------- game flow ----------
    const endGame = useCallback((wonGame: boolean) => {
        setStatusSync('gameover');
        setWon(wonGame);
        const s = scoreRef.current;
        if (s > bestRef.current && s > 0) {
            bestRef.current = s;
            setBest(s);
            setIsNewBest(true);
            try { localStorage.setItem(BEST_KEY, String(s)); } catch { /* ignore */ }
        } else {
            setIsNewBest(false);
        }
        playGameOver(wonGame);
    }, [setStatusSync, playGameOver]);

    const startGame = useCallback(() => {
        ensureAudio();
        resetBoard();
        setStatusSync('playing');
        playTone(400, 800, 0.15, 'square', 0.05);
    }, [resetBoard, setStatusSync, playTone]);

    const togglePause = useCallback(() => {
        if (statusRef.current === 'playing') {
            setStatusSync('paused');
            playTone(300, 200, 0.1, 'sine', 0.05);
        } else if (statusRef.current === 'paused') {
            setStatusSync('playing');
            playTone(300, 500, 0.1, 'sine', 0.05);
        }
    }, [setStatusSync, playTone]);

    const toggleMute = useCallback(() => {
        mutedRef.current = !mutedRef.current;
        setMuted(mutedRef.current);
    }, []);

    // ---------- game loop ----------
    const tick = useCallback(() => {
        if (statusRef.current !== 'playing') return;

        const g = gridSizeRef.current;
        const queued = queueRef.current;
        if (queued.length) {
            dirRef.current = queued.shift()!;
            setHeading(dirRef.current);
        }

        const snake = snakeRef.current;
        const head = snake[0];
        const [dx, dy] = DIRS[dirRef.current];
        const newHead: Position = [head[0] + dx, head[1] + dy];

        // Wall collision
        if (newHead[0] < 0 || newHead[0] >= g || newHead[1] < 0 || newHead[1] >= g) {
            endGame(false);
            return;
        }

        const f = foodRef.current;
        const b = bonusRef.current;
        const eatingFood = newHead[0] === f[0] && newHead[1] === f[1];
        const eatingBonus = !!b && newHead[0] === b[0] && newHead[1] === b[1];
        const growing = eatingFood || eatingBonus;

        // Self collision — tail cell is free to move into unless we're growing
        const body = growing ? snake : snake.slice(0, -1);
        if (body.some(s => s[0] === newHead[0] && s[1] === newHead[1])) {
            endGame(false);
            return;
        }

        const newSnake: Position[] = [newHead, ...snake];
        if (!growing) newSnake.pop();
        snakeRef.current = newSnake;
        setSnake(newSnake);

        if (eatingFood) {
            foodsEatenRef.current += 1;
            scoreRef.current += FOOD_SCORE;
            setScore(scoreRef.current);
            const ns = Math.max(MIN_SPEED, speedRef.current - SPEED_STEP);
            speedRef.current = ns;
            setSpeed(ns);
            spawnFood(newSnake);
            playEat();
            if (foodsEatenRef.current % BONUS_EVERY === 0) spawnBonus(newSnake);
        }

        if (eatingBonus) {
            scoreRef.current += BONUS_SCORE;
            setScore(scoreRef.current);
            const ns = Math.max(MIN_SPEED, speedRef.current - SPEED_STEP);
            speedRef.current = ns;
            setSpeed(ns);
            clearBonus();
            playBonus();
        }

        // Bonus food expiry
        if (bonusRef.current && Date.now() > bonusExpiryRef.current) {
            clearBonus();
        }

        if (newSnake.length >= g * g) endGame(true);
    }, [endGame, spawnFood, spawnBonus, clearBonus, playEat, playBonus]);

    useEffect(() => {
        if (status !== 'playing') return;
        const id = setInterval(tick, speed);
        return () => clearInterval(id);
    }, [status, speed, tick]);

    // ---------- input ----------
    const queueDirection = useCallback((d: Direction) => {
        const last = queueRef.current.length ? queueRef.current[queueRef.current.length - 1] : dirRef.current;
        if (d === last || OPPOSITE[d] === last) return;
        if (queueRef.current.length < 3) queueRef.current.push(d);
    }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const dir = KEY_DIRS[e.key];
            if (dir) {
                e.preventDefault();
                if (statusRef.current === 'ready') startGame();
                queueDirection(dir);
                return;
            }
            if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
                else startGame();
                return;
            }
            if (e.key === 'p' || e.key === 'P') {
                togglePause();
                return;
            }
            if (e.key === 'm' || e.key === 'M') {
                toggleMute();
            }
        };

        const onVisibility = () => {
            if (document.hidden && statusRef.current === 'playing') togglePause();
        };
        const onPauseRequest = () => {
            if (statusRef.current === 'playing') togglePause();
        };

        window.addEventListener('keydown', onKey);
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
        return () => {
            window.removeEventListener('keydown', onKey);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener(ARCADE_PAUSE_EVENT, onPauseRequest);
        };
    }, [queueDirection, startGame, togglePause, toggleMute]);

    // ---------- touch controls ----------
    // Swipes are read live on the whole stage: a direction fires as soon as the
    // finger travels far enough, and the origin resets so turns can be chained
    // without lifting the finger.
    const SWIPE_PX = 22;

    const onStagePointerDown = (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button')) return;
        swipeRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    };

    const onStagePointerMove = (e: React.PointerEvent) => {
        const s = swipeRef.current;
        if (!s || s.id !== e.pointerId || statusRef.current !== 'playing') return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
        if (Math.abs(dx) > Math.abs(dy)) queueDirection(dx > 0 ? 'RIGHT' : 'LEFT');
        else queueDirection(dy > 0 ? 'DOWN' : 'UP');
        s.x = e.clientX;
        s.y = e.clientY;
        s.moved = true;
    };

    const onStagePointerUp = (e: React.PointerEvent) => {
        const s = swipeRef.current;
        if (!s || s.id !== e.pointerId) return;
        swipeRef.current = null;
        if (s.moved || e.type === 'pointercancel') return;
        if (statusRef.current === 'paused') togglePause();
        else if (statusRef.current !== 'playing') startGame();
    };

    const pressDirection = (d: Direction) => {
        if (statusRef.current === 'ready' || statusRef.current === 'gameover') startGame();
        else if (statusRef.current === 'paused') togglePause();
        queueDirection(d);
    };

    // ---------- board sizing ----------
    // Measure the actual space left for the board (after header, HUD, D-pad)
    // instead of guessing from the viewport — this is what makes it mobile-safe.
    const computeSize = () => {
        const el = stageRef.current;
        const width = el ? el.clientWidth : window.innerWidth;
        const height = el ? el.clientHeight : window.innerHeight * 0.6;
        const board = Math.max(200, Math.floor(Math.min(width, height) - 8));
        const grid = Math.max(12, Math.floor(board / MIN_CELL_SIZE));
        return { board, grid };
    };

    const handleGridChange = useCallback((g: number) => {
        const inBounds = (p: Position) => p[0] >= 0 && p[0] < g && p[1] >= 0 && p[1] < g;
        if (!snakeRef.current.every(inBounds)) {
            resetBoard();
            return;
        }
        if (!inBounds(foodRef.current)) spawnFood(snakeRef.current, bonusRef.current);
        if (bonusRef.current && !inBounds(bonusRef.current)) clearBonus();
    }, [resetBoard, spawnFood, clearBonus]);

    useEffect(() => {
        // Defer initial measure + board reset one frame so setState isn't synchronous in the effect
        const initId = requestAnimationFrame(() => {
            const { board, grid } = computeSize();
            gridSizeRef.current = grid;
            setGridSize(grid);
            setBoardSize(board);
            resetBoard();
        });

        const onResize = () => {
            const { board: b, grid: g } = computeSize();
            setBoardSize(b);
            if (g !== gridSizeRef.current) {
                gridSizeRef.current = g;
                setGridSize(g);
                handleGridChange(g);
            }
        };

        window.addEventListener('resize', onResize);
        window.addEventListener('orientationchange', onResize);
        const ro = typeof ResizeObserver !== 'undefined' && stageRef.current
            ? new ResizeObserver(onResize)
            : null;
        if (ro && stageRef.current) ro.observe(stageRef.current);
        return () => {
            cancelAnimationFrame(initId);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('orientationchange', onResize);
            ro?.disconnect();
        };
    }, [resetBoard, handleGridChange]);

    const cellSize = boardSize / gridSize;

    // ---------- render ----------
    return (
        <>
            <div className={styles.hud}>
                <div className={styles.stat}>
                    <span>Score</span>
                    <strong key={score} className={styles.pop}>{String(score).padStart(4, '0')}</strong>
                </div>
                <div className={styles.stat}>
                    <span>Best</span>
                    <strong>{String(best).padStart(4, '0')}</strong>
                </div>
                <div className={styles.stat}>
                    <span>Len</span>
                    <strong>{String(snake.length).padStart(2, '0')}</strong>
                </div>
                <div className={styles.stat}>
                    <span>Tick</span>
                    <strong>{speed}ms</strong>
                </div>
                <div className={styles.hudButtons}>
                    <button className={styles.soundBtn} onClick={togglePause} disabled={status === 'ready' || status === 'gameover'}>
                        {status === 'paused' ? '[RESUME]' : '[PAUSE]'}
                    </button>
                    <button className={styles.soundBtn} onClick={toggleMute}>
                        {muted ? '[SND:OFF]' : '[SND:ON]'}
                    </button>
                </div>
            </div>

            <div
                className={styles.stage}
                ref={stageRef}
                onPointerDown={onStagePointerDown}
                onPointerMove={onStagePointerMove}
                onPointerUp={onStagePointerUp}
                onPointerCancel={onStagePointerUp}
            >
            <div
                className={styles.board}
                style={{
                    width: boardSize,
                    height: boardSize,
                    gridTemplateRows: `repeat(${gridSize}, 1fr)`,
                    gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
                    backgroundImage: `linear-gradient(rgba(92, 200, 255, 0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(92, 200, 255, 0.07) 1px, transparent 1px)`,
                    backgroundSize: `${cellSize}px ${cellSize}px`,
                }}
            >
                <div className={styles.regMark} data-corner="tl" />
                <div className={styles.regMark} data-corner="tr" />
                <div className={styles.regMark} data-corner="bl" />
                <div className={styles.regMark} data-corner="br" />

                {snake.map((segment, index) => (
                    <div
                        key={index}
                        className={`${styles.snake} ${index === 0 ? `${styles.snakeHead} ${HEAD_CLASS[heading]}` : ''}`}
                        style={{
                            gridRowStart: segment[0] + 1,
                            gridColumnStart: segment[1] + 1,
                        }}
                    />
                ))}
                <div
                    className={styles.food}
                    style={{
                        gridRowStart: food[0] + 1,
                        gridColumnStart: food[1] + 1,
                    }}
                />
                {bonusFood && (
                    <div
                        className={styles.bonusFood}
                        style={{
                            gridRowStart: bonusFood[0] + 1,
                            gridColumnStart: bonusFood[1] + 1,
                        }}
                    />
                )}

                {status !== 'playing' && (
                    <div className={styles.overlay}>
                        <div className={styles.regMark} data-corner="tl" />
                        <div className={styles.regMark} data-corner="tr" />
                        <div className={styles.regMark} data-corner="bl" />
                        <div className={styles.regMark} data-corner="br" />
                        {status === 'ready' && (
                            <>
                                <div className={styles.overlayTitle}>Snake</div>
                                <div className={styles.overlaySub}>Eat the apples. Don&apos;t hit the walls or yourself.</div>
                                <div className={styles.overlayHint}>Press Space or tap to start</div>
                                <button className={styles.actionBtn} onClick={startGame}>Start</button>
                            </>
                        )}
                        {status === 'paused' && (
                            <>
                                <div className={styles.overlayTitle}>Paused</div>
                                <button className={styles.actionBtn} onClick={togglePause}>Resume</button>
                                <div className={styles.overlayHint}>Press Space or tap to resume</div>
                            </>
                        )}
                        {status === 'gameover' && (
                            <>
                                <div className={styles.overlayTitle}>{won ? 'You Win!' : 'Game Over'}</div>
                                {isNewBest && score > 0 && <div className={styles.newBest}>NEW BEST!</div>}
                                <div className={styles.overlaySub}>Score: {score} · Best: {best}</div>
                                <button className={styles.actionBtn} onClick={startGame}>Play Again</button>
                                <div className={styles.overlayHint}>Press Space or tap to restart</div>
                            </>
                        )}
                    </div>
                )}
            </div>
            </div>

            <div className={styles.dpad}>
                <button className={`${styles.dpadBtn} ${styles.dpadUp}`} onPointerDown={(e) => { e.preventDefault(); pressDirection('UP'); }} aria-label="Move up">&#9650;</button>
                <button className={`${styles.dpadBtn} ${styles.dpadLeft}`} onPointerDown={(e) => { e.preventDefault(); pressDirection('LEFT'); }} aria-label="Move left">&#9664;</button>
                <button className={`${styles.dpadBtn} ${styles.dpadDown}`} onPointerDown={(e) => { e.preventDefault(); pressDirection('DOWN'); }} aria-label="Move down">&#9660;</button>
                <button className={`${styles.dpadBtn} ${styles.dpadRight}`} onPointerDown={(e) => { e.preventDefault(); pressDirection('RIGHT'); }} aria-label="Move right">&#9654;</button>
            </div>
        </>
    );
};

export default SnakeGame;
