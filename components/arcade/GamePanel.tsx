import Link from 'next/link';
import type { GameDef } from '@/data/games';
import styles from './GamePanel.module.css';

type Props = {
  game: GameDef;
  /** ⇤ — hide the rail and switch to bar mode (remembered). */
  onHide: () => void;
  /** ✕ — close the drawer (bar mode). */
  onClose: () => void;
  /** Ref callback for the live HUD slot the GameHud portals into. */
  setLiveSlot: (el: HTMLElement | null) => void;
  /** Controlled how-to-play disclosure (the '?' key toggles it in rail mode). */
  howToOpen: boolean;
  onHowToToggle: (open: boolean) => void;
};

/**
 * The one place where everything about the current game lives:
 * identity, stats, actions, how-to-play, credits. CSS places it as a
 * permanent left rail on landscape screens or as a slide-in drawer behind ⋯.
 */
const GamePanel = ({ game, onHide, onClose, setLiveSlot, howToOpen, onHowToToggle }: Props) => {
  const year = new Date().getFullYear();
  return (
    <aside className={styles.panel} id="game-panel" aria-label={`${game.title} panel`}>
      <div className={styles.panelInfo}>
        <div className={styles.head}>
          <Link href="/" className={styles.back}>← LOBBY</Link>
          <div className={styles.headBtns}>
            <button type="button" className={styles.hideBtn} onClick={onHide} aria-label="Hide panel" title="Hide panel (use ⋯ to reopen)">⇤</button>
            <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close panel">✕</button>
          </div>
        </div>
        <div className={styles.title}>{game.index} {'//'} {game.title}</div>
        <div className={styles.tagline}>
          {game.tagline}
          <span className={styles.genre}>{game.genre}</span>
        </div>
        <details
          className={styles.howTo}
          open={howToOpen}
          onToggle={(e) => onHowToToggle((e.target as HTMLDetailsElement).open)}
        >
          <summary>HOW TO PLAY</summary>
          <p className={styles.desc}>{game.description}</p>
          <ul className={styles.keys}>
            {game.controls.split(' · ').map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className={styles.touch}>TOUCH: {game.touchControls}</p>
        </details>
        <footer className={styles.credit}>
          <span suppressHydrationWarning>© {year} Vijay G Meena</span>
          {' · '}
          <a href="https://github.com/VijayMeena701" target="_blank" rel="noopener noreferrer">github</a>
        </footer>
      </div>
      <div className={styles.panelLive} ref={setLiveSlot} />
    </aside>
  );
};

export default GamePanel;
