import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { GAMES, type GameDef } from '@/data/games';
import { requestArcadePause, usePhoneOrientation } from './mobile';
import styles from './Arcade.module.css';

const Loading = () => <div className={styles.loading}>LOADING CARTRIDGE…</div>;

// Dynamic components are created once at module level, not during render
const gameComponents = new Map(
  GAMES.map((g) => [g.id, dynamic(g.load, { ssr: false, loading: Loading })])
);

const getGameComponent = (game: GameDef) => {
  let Comp = gameComponents.get(game.id);
  if (!Comp) {
    Comp = dynamic(game.load, { ssr: false, loading: Loading });
    gameComponents.set(game.id, Comp);
  }
  return Comp;
};

const CornerMarks = () => (
  <>
    <span className={styles.cornerMark} data-corner="tl" />
    <span className={styles.cornerMark} data-corner="tr" />
    <span className={styles.cornerMark} data-corner="bl" />
    <span className={styles.cornerMark} data-corner="br" />
  </>
);

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: 'portrait' | 'landscape') => Promise<void>;
  unlock?: () => void;
};

const subscribeFullscreen = (notify: () => void) => {
  document.addEventListener('fullscreenchange', notify);
  return () => document.removeEventListener('fullscreenchange', notify);
};

const useFullscreen = () => useSyncExternalStore(
  subscribeFullscreen,
  () => !!document.fullscreenElement,
  () => false,
);

const canFullscreen = () =>
  typeof document !== 'undefined' && !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen;

const canLockOrientation = () =>
  canFullscreen() && typeof screen !== 'undefined' && typeof (screen.orientation as LockableOrientation | undefined)?.lock === 'function';

const subscribeNever = () => () => {};

/** Feature detection that is false during SSR and the hydration render. */
const useClientFlag = (read: () => boolean) => useSyncExternalStore(subscribeNever, read, () => false);

const lockTo = async (orientation: 'portrait' | 'landscape') => {
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  }
  await (screen.orientation as LockableOrientation).lock?.(orientation);
};

const RotateGate = ({ want, title }: { want: 'portrait' | 'landscape'; title: string }) => {
  const lockable = useClientFlag(canLockOrientation);
  const [failed, setFailed] = useState(false);

  const rotate = async () => {
    try {
      await lockTo(want);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className={styles.rotateGate} role="dialog" aria-modal="true" aria-label={`Rotate to ${want}`}>
      <div className={styles.rotatePhone} data-want={want} aria-hidden="true">
        <span />
      </div>
      <div className={styles.rotateTitle}>ROTATE TO {want.toUpperCase()}</div>
      <p className={styles.rotateText}>
        {title} is built for {want} play on phones.
        {' '}Turn your phone {want === 'landscape' ? 'sideways' : 'upright'} to continue.
      </p>
      {lockable && !failed && (
        <button className={styles.rotateBtn} type="button" onClick={() => void rotate()}>
          PLAY IN {want.toUpperCase()}
        </button>
      )}
      {failed && <p className={styles.rotateHint}>Auto-rotate is unavailable here. Rotate your phone and check that rotation lock is off.</p>}
      <Link href="/" className={styles.rotateBack}>&larr; BACK TO LOBBY</Link>
    </div>
  );
};

const GameShell = ({ game }: { game: GameDef }) => {
  const Game = getGameComponent(game);
  const phone = usePhoneOrientation();
  const fullscreen = useFullscreen();
  const fullscreenable = useClientFlag(canFullscreen);
  const blocked = game.orientation !== 'any' && phone !== 'none' && phone !== game.orientation;

  useEffect(() => {
    if (blocked) requestArcadePause();
  }, [blocked]);

  // Release any orientation lock / fullscreen when leaving the game.
  useEffect(() => () => {
    try {
      (screen.orientation as LockableOrientation | undefined)?.unlock?.();
    } catch {
      // Not locked.
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (game.orientation !== 'any' && canLockOrientation()) {
        await lockTo(game.orientation);
      } else {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      // Fullscreen can be refused by the browser; the game still works.
    }
  }, [game.orientation]);

  return (
    <div
      className={styles.shell}
      data-phone={phone}
      style={{ '--accent': game.accent } as CSSProperties}
    >
      <CornerMarks />
      <div className={styles.bgGrid} />

      <header className={styles.topBar}>
        <Link href="/" className={styles.logo}>&larr; LOBBY</Link>
        <div className={styles.topBarTag}>
          <span className={styles.topBarTitle}>{game.index} {'//'} {game.title}</span>
          <span className={styles.topBarControls}> — {game.controls}</span>
          <span className={styles.topBarTouch}> — {game.touchControls}</span>
        </div>
        {fullscreenable && phone !== 'none' && (
          <button
            type="button"
            className={styles.fullscreenBtn}
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {fullscreen ? 'EXIT' : 'FULL'}
          </button>
        )}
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

      {blocked && <RotateGate want={game.orientation as 'portrait' | 'landscape'} title={game.title} />}
    </div>
  );
};

export default GameShell;
