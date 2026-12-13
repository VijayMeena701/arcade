import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { GAMES, type GameDef } from '@/data/games';
import styles from './Arcade.module.css';

const Loading = () => <div className={styles.loading}>LOADING CARTRIDGE…</div>;

// Dynamic components are created once at module level, not during render
const gameComponents = new Map(
  GAMES.map((g) => [g.id, dynamic(g.load, { ssr: false, loading: Loading })])
);

const CornerMarks = () => (
  <>
    <span className={styles.cornerMark} data-corner="tl" />
    <span className={styles.cornerMark} data-corner="tr" />
    <span className={styles.cornerMark} data-corner="bl" />
    <span className={styles.cornerMark} data-corner="br" />
  </>
);

const GameShell = ({ game }: { game: GameDef }) => {
  const Game = gameComponents.get(game.id);
  if (!Game) return null;

  return (
    <div className={styles.shell} style={{ '--accent': game.accent } as CSSProperties}>
      <CornerMarks />
      <div className={styles.bgGrid} />

      <header className={styles.topBar}>
        <Link href="/" className={styles.logo}>&larr; LOBBY</Link>
        <div className={styles.topBarTag}>
          {game.index} {'//'} {game.title} — {game.controls}
        </div>
      </header>

      <main className={styles.gameArea}>
        <p className={styles.gameDesc}>{game.description}</p>
        {/* eslint-disable-next-line react-hooks/static-components -- component comes from a module-level map, not created during render */}
        <Game />
      </main>

      <footer className={styles.footer}>
        <span suppressHydrationWarning>&copy; {new Date().getFullYear()} Vijay G Meena</span>
        <a href="https://github.com/VijayMeena701" target="_blank" rel="noopener noreferrer">github</a>
      </footer>
    </div>
  );
};

export default GameShell;
