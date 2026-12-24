import { createContext, useContext, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './Hud.module.css';

export type HudStat = {
  id: string;
  label: string; // 'SCORE'
  value: ReactNode;
  /** Bar mode only: 1 = always in bar, 2 = in bar ≥ 600px wide, 3 = drawer/panel only. Rail always shows all. */
  priority?: 1 | 2 | 3;
};

export type HudAction = {
  id: string;
  label: string; // 'HINT' / 'SOUND: ON'
  onClick: () => void;
  disabled?: boolean;
  active?: boolean; // toggled-on style (FAST:ON, current suit count ...)
  shortcut?: string; // 'H' — shown as <kbd>
};

export type HudStatus = { message: string; tone?: 'info' | 'hint' | 'warn' | 'success' };

export type HudSlots = {
  panelLive: HTMLElement | null; // inside GamePanel (rail + drawer)
  barLive: HTMLElement | null; // inside the top bar
  toast: HTMLElement | null; // bottom-centre overlay of .gameArea (bar mode only)
};

export const HudSlotContext = createContext<HudSlots>({ panelLive: null, barLive: null, toast: null });

const act = (a: HudAction) => (e: MouseEvent<HTMLButtonElement>) => {
  a.onClick();
  // Blur so focused bar/panel buttons never swallow gameplay keys (Space/Enter).
  e.currentTarget.blur();
};

/**
 * Games declare their HUD; the shell decides where it renders.
 * Both the rail panel and the top bar are always in the DOM and CSS hides
 * the inactive one, so rendering into both is correct without layout state.
 */
export const GameHud = ({
  stats = [],
  primary = [],
  secondary = [],
  status,
}: {
  stats?: HudStat[];
  primary?: HudAction[];
  secondary?: HudAction[];
  status?: HudStatus | null;
}) => {
  const { panelLive, barLive, toast } = useContext(HudSlotContext);
  return (
    <>
      {panelLive && createPortal(
        <div className={styles.live}>
          {stats.length > 0 && (
            <dl className={styles.statGrid}>
              {stats.map((s) => (
                <div key={s.id} className={styles.statCard}>
                  <dt>{s.label}</dt>
                  <dd>{s.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {status !== undefined && (
            <p className={styles.status} data-tone={status?.tone ?? 'info'} role="status" aria-live="polite">
              {status?.message ?? ''}
            </p>
          )}
          {primary.length > 0 && (
            <div className={styles.primary}>
              {primary.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={styles.bigBtn}
                  disabled={a.disabled}
                  data-active={a.active || undefined}
                  onClick={act(a)}
                >
                  <span>{a.label}</span>
                  {a.shortcut && <kbd>{a.shortcut}</kbd>}
                </button>
              ))}
            </div>
          )}
          {secondary.length > 0 && (
            <div className={styles.secondary}>
              {secondary.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={styles.smallBtn}
                  disabled={a.disabled}
                  data-active={a.active || undefined}
                  title={a.shortcut ? `${a.label} (${a.shortcut})` : a.label}
                  onClick={act(a)}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>,
        panelLive,
      )}
      {barLive && createPortal(
        <div className={styles.bar}>
          <div className={styles.barStats}>
            {stats.filter((s) => (s.priority ?? 1) < 3).map((s) => (
              <span key={s.id} className={styles.barStat} data-priority={s.priority ?? 1}>
                <i>{s.label}</i>
                <b>{s.value}</b>
              </span>
            ))}
          </div>
          <div className={styles.barActions}>
            {primary.slice(0, 2).map((a) => (
              <button
                key={a.id}
                type="button"
                className={styles.barBtn}
                disabled={a.disabled}
                data-active={a.active || undefined}
                title={a.shortcut ? `${a.label} (${a.shortcut})` : a.label}
                onClick={act(a)}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>,
        barLive,
      )}
      {toast && status?.message && createPortal(
        <div className={styles.toast} data-tone={status.tone ?? 'info'}>{status.message}</div>,
        toast,
      )}
    </>
  );
};
