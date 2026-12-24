import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { GAMES, type GameDef } from '@/data/games';
import { requestArcadePause, usePhoneOrientation } from './mobile';
import { HudSlotContext } from './hud';
import GamePanel from './GamePanel';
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

const railQuery = (shape: GameDef['shape']) =>
  shape === 'wide'
    ? '(orientation: landscape) and (min-height: 560px) and (min-width: 1200px)'
    : '(orientation: landscape) and (min-height: 560px) and (min-width: 900px)';

const GameShell = ({ game }: { game: GameDef }) => {
  const Game = getGameComponent(game);
  const phone = usePhoneOrientation();
  const fullscreen = useFullscreen();
  const fullscreenable = useClientFlag(canFullscreen);
  const blocked = game.orientation !== 'any' && phone !== 'none' && phone !== game.orientation;

  const [panelLive, setPanelLive] = useState<HTMLElement | null>(null);
  const [barLive, setBarLive] = useState<HTMLElement | null>(null);
  const [toast, setToast] = useState<HTMLElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(true);
  const [menuBtn, setMenuBtn] = useState<HTMLButtonElement | null>(null);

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

  // ----- layout preference: 'auto' (rail when the screen allows) or forced 'bar' -----
  const setLayout = useCallback((mode: 'auto' | 'bar') => {
    try {
      if (mode === 'bar') localStorage.setItem('arcade-layout', 'bar');
      else localStorage.removeItem('arcade-layout');
    } catch {
      // Storage unavailable; the attribute still switches this session.
    }
    if (mode === 'bar') document.documentElement.dataset.arcadeLayout = 'bar';
    else delete document.documentElement.dataset.arcadeLayout;
    // Boards measure their container — tell them the layout changed.
    window.dispatchEvent(new Event('resize'));
  }, []);

  const hidePanel = useCallback(() => setLayout('bar'), [setLayout]);
  const showPanel = useCallback(() => {
    setLayout('auto');
    setDrawerOpen(false);
  }, [setLayout]);

  const isRailNow = useCallback(() =>
    !document.documentElement.dataset.arcadeLayout && window.matchMedia(railQuery(game.shape)).matches,
  [game.shape]);

  // ----- drawer behaviour: pause the game, eat keys, manage focus -----
  const openDrawer = useCallback(() => {
    requestArcadePause();
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    menuBtn?.focus();
  }, [menuBtn]);

  useEffect(() => {
    if (!drawerOpen) return;
    const closeBtn = document.querySelector<HTMLButtonElement>('#game-panel button[aria-label="Close panel"]');
    closeBtn?.focus();
    const eatKeys = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === 'Escape') {
        closeDrawer();
        return;
      }
      if (e.key === 'Tab') {
        // Keep focus cycling inside the drawer while it is open.
        const panel = document.getElementById('game-panel');
        if (!panel) return;
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), summary, [tabindex]:not([tabindex="-1"])'),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        e.preventDefault();
        if (e.shiftKey) {
          if (!active || !panel.contains(active) || active === first) last.focus();
          else {
            const idx = focusables.indexOf(active);
            (idx > 0 ? focusables[idx - 1] : last).focus();
          }
        } else {
          if (!active || !panel.contains(active) || active === last) first.focus();
          else {
            const idx = focusables.indexOf(active);
            (idx >= 0 && idx < focusables.length - 1 ? focusables[idx + 1] : first).focus();
          }
        }
      }
    };
    window.addEventListener('keydown', eatKeys, true);
    return () => window.removeEventListener('keydown', eatKeys, true);
  }, [drawerOpen, closeDrawer]);

  // ----- '?' key: open drawer in bar mode, toggle how-to in rail mode -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      if (isRailNow()) setHowToOpen((v) => !v);
      else if (!drawerOpen) openDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, isRailNow, openDrawer]);

  return (
    <div
      className={styles.shell}
      data-shape={game.shape}
      data-phone={phone}
      style={{ '--accent': game.accent } as CSSProperties}
    >
      <CornerMarks />
      <div className={styles.bgGrid} />

      <div className={styles.panelHost} data-open={drawerOpen || undefined}>
        <GamePanel
          game={game}
          onHide={hidePanel}
          onClose={closeDrawer}
          setLiveSlot={setPanelLive}
          howToOpen={howToOpen}
          onHowToToggle={setHowToOpen}
        />
      </div>
      <div
        className={styles.backdrop}
        hidden={!drawerOpen}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <header className={styles.bar}>
        <Link href="/" className={styles.barBack} aria-label="Back to lobby">←</Link>
        <span className={styles.barTitle}>{game.index} {'//'} {game.title}</span>
        <div ref={setBarLive} className={styles.barSlot} />
        <button
          type="button"
          className={`${styles.barIconBtn} ${styles.showRail}`}
          onClick={() => { showPanel(); (document.activeElement as HTMLElement | null)?.blur(); }}
          aria-label="Show side panel"
          title="Show side panel"
        >
          ⇥
        </button>
        <button
          type="button"
          ref={setMenuBtn}
          className={styles.barIconBtn}
          onClick={() => { if (drawerOpen) closeDrawer(); else openDrawer(); }}
          aria-label={drawerOpen ? 'Close panel' : 'Open panel'}
          aria-expanded={drawerOpen}
          aria-controls="game-panel"
        >
          ⋯
        </button>
        {fullscreenable && (
          <button
            type="button"
            className={styles.barIconBtn}
            onClick={(e) => { void toggleFullscreen(); e.currentTarget.blur(); }}
            aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {fullscreen ? '⛶' : '⛶'}
          </button>
        )}
      </header>

      <main className={styles.gameArea}>
        <HudSlotContext.Provider value={{ panelLive, barLive, toast }}>
          {/* eslint-disable-next-line react-hooks/static-components -- component comes from a module-level map, not created during render */}
          <Game />
        </HudSlotContext.Provider>
        <div ref={setToast} className={styles.toastSlot} />
      </main>

      {blocked && <RotateGate want={game.orientation as 'portrait' | 'landscape'} title={game.title} />}
    </div>
  );
};

export default GameShell;
