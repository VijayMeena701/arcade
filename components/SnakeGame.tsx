import React, { useEffect, useRef, useState } from 'react';
import styles from '../styles/SnakeGame.module.css';

type Position = [number, number];

const SnakeGame = () => {
    const [snake, setSnake] = useState<Position[]>([[0, 0]]);
    const [food, setFood] = useState<Position>([0, 0]);
    const [direction, setDirection] = useState('RIGHT');
    const [gameOver, setGameOver] = useState(false);
    const boardRef = useRef<HTMLDivElement>(null);

    const directionRef = useRef(direction);
    const gameOverRef = useRef(gameOver);

    const GRID_SIZE = 30; // Number of rows/columns
    const [boardSize, setBoardSize] = useState(600); // px

    // Dynamic grid size based on board size and a minimum cell size
    const MIN_CELL_SIZE = 20; // px
    const [gridSize, setGridSize] = useState(20); // default

    useEffect(() => {
        directionRef.current = direction;
    }, [direction]);

    useEffect(() => {
        gameOverRef.current = gameOver;
    }, [gameOver]);

    useEffect(() => {
        const handleKeyPress = (event: KeyboardEvent) => {
            switch (event.key) {
                case 'ArrowUp':
                    if (directionRef.current !== 'DOWN') setDirection('UP');
                    break;
                case 'ArrowDown':
                    if (directionRef.current !== 'UP') setDirection('DOWN');
                    break;
                case 'ArrowLeft':
                    if (directionRef.current !== 'RIGHT') setDirection('LEFT');
                    break;
                case 'ArrowRight':
                    if (directionRef.current !== 'LEFT') setDirection('RIGHT');
                    break;
            }
        };
        window.addEventListener('keydown', handleKeyPress);
        return () => {
            window.removeEventListener('keydown', handleKeyPress);
        };
    }, []);

    useEffect(() => {
        const updateBoardAndGrid = () => {
            const min = Math.min(window.innerWidth, window.innerHeight);
            const newBoardSize = Math.max(300, Math.floor(min * 0.9));
            setBoardSize(newBoardSize);
            // Calculate grid size so that each cell is at least MIN_CELL_SIZE px
            setGridSize(Math.floor(newBoardSize / MIN_CELL_SIZE));
        };
        updateBoardAndGrid();
        window.addEventListener('resize', updateBoardAndGrid);
        return () => window.removeEventListener('resize', updateBoardAndGrid);
    }, []);

    // Update food and snake logic to use gridSize
    const restartGame = () => {
        const start: Position = [
            Math.floor(gridSize / 2),
            Math.floor(gridSize / 2)
        ];
        setSnake([start]);
        setFood([
            Math.floor(Math.random() * gridSize),
            Math.floor(Math.random() * gridSize)
        ]);
        setDirection('RIGHT');
        setGameOver(false);
    };

    useEffect(() => {
        // When gridSize changes, reset game
        restartGame();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gridSize]);

    useEffect(() => {
        const interval = setInterval(() => {
            if (gameOverRef.current) return;
            setSnake(prevSnake => {
                const head = prevSnake[0];
                let newHead: Position;
                switch (directionRef.current) {
                    case 'RIGHT':
                        newHead = [head[0], head[1] + 1];
                        break;
                    case 'LEFT':
                        newHead = [head[0], head[1] - 1];
                        break;
                    case 'UP':
                        newHead = [head[0] - 1, head[1]];
                        break;
                    case 'DOWN':
                        newHead = [head[0] + 1, head[1]];
                        break;
                    default:
                        return prevSnake;
                }
                const newSnake: Position[] = [newHead, ...prevSnake];
                if (newHead[0] === food[0] && newHead[1] === food[1]) {
                    // Place food in a new random cell that is not occupied by the snake
                    let newFood: Position;
                    do {
                        newFood = [
                            Math.floor(Math.random() * gridSize),
                            Math.floor(Math.random() * gridSize)
                        ];
                    } while (newSnake.some((segment: Position) => segment[0] === newFood[0] && segment[1] === newFood[1]));
                    setFood(newFood);
                } else {
                    newSnake.pop();
                }
                // Use gridSize for bounds
                if (
                    newHead[0] < 0 || newHead[0] >= gridSize ||
                    newHead[1] < 0 || newHead[1] >= gridSize ||
                    newSnake.slice(1).some(segment => segment[0] === newHead[0] && segment[1] === newHead[1])
                ) {
                    setGameOver(true);
                    return prevSnake;
                }
                return newSnake;
            });
        }, 100);
        return () => clearInterval(interval);
    }, [food, gridSize]);

    return (
        <div
            className={styles.board}
            ref={boardRef}
            style={{
                width: boardSize,
                height: boardSize,
                gridTemplateRows: `repeat(${gridSize}, 1fr)`,
                gridTemplateColumns: `repeat(${gridSize}, 1fr)`
            }}
        >
            {gameOver ? (
                <div className={styles.gameOver}>
                    <div>Game Over</div>
                    <button onClick={restartGame} className={styles.restartBtn}>Restart</button>
                </div>
            ) : (
                <>
                    {snake.map((segment, index) => (
                        <div
                            key={index}
                            className={styles.snake}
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
                </>
            )}
        </div>
    );
};

export default SnakeGame;