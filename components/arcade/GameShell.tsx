import React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { GameDef } from '@/data/games';
import styles from './Arcade.module.css';

const Loading = () => <div className={styles.loading}>LOADING CARTRIDGE…</div>;

// Cache dynamic components per game id so re-renders don't remount the game
const componentCache = new Map<string, React.ComponentType>();

function getGameComponent(game: GameDef): React.ComponentType {
  let Comp = componentCache.get(game.id);
  if (!Comp) {
    Comp = dynamic(game.load, { ssr: false, loading: Loading });
    componentCache.set(game.id, Comp);
  }
  return Comp;
}

const CornerMarks = () => (
  <>
    <span className={styles.cornerMark} data-corner="tl" />
    <span className={styles.cornerMark} data-corner="tr" />
    <span className={styles.cornerMark} data-corner="bl" />
    <span className={styles.cornerMark} data-corner="br" />
  </>
);

const GameShell = ({ game }: { game: GameDef }) => {
  const Game = getGameComponent(game);

  return (
    <div className={styles.shell}>
      <CornerMarks />
      <div className={styles.bgGrid} />

      <header className={styles.topBar}>
        <Link href="/" className={styles.logo}>&larr; LOBBY</Link>
        <div className={styles.topBarTag}>
          {game.index} // {game.title} — {game.controls}
        </div>
      </header>

      <main className={styles.gameArea}>
        <p className={styles.gameDesc}>{game.description}</p>
        <Game />
      </main>

      <footer className={styles.footer}>
        <span>&copy; {new Date().getFullYear()} Vijay G Meena</span>
        <a href="https://github.com/VijayMeena701" target="_blank" rel="noopener noreferrer">github</a>
      </footer>
    </div>
  );
};

export default GameShell;
