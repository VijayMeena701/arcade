import React, { useEffect, useRef, useSyncExternalStore } from 'react';

/** Fired on window when the shell needs the running game to pause (e.g. wrong orientation). */
export const ARCADE_PAUSE_EVENT = 'arcade:pause';

export const requestArcadePause = () => {
  window.dispatchEvent(new Event(ARCADE_PAUSE_EVENT));
};

/** Subscribe to pause requests: tab hidden, or the shell asking the game to pause. */
export const onArcadePause = (pause: () => void) => {
  const onVisibility = () => {
    if (document.hidden) pause();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener(ARCADE_PAUSE_EVENT, pause);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener(ARCADE_PAUSE_EVENT, pause);
  };
};

const COARSE_QUERY = '(pointer: coarse)';

const subscribeViewport = (notify: () => void) => {
  const media = window.matchMedia(COARSE_QUERY);
  media.addEventListener('change', notify);
  window.addEventListener('resize', notify);
  window.addEventListener('orientationchange', notify);
  return () => {
    media.removeEventListener('change', notify);
    window.removeEventListener('resize', notify);
    window.removeEventListener('orientationchange', notify);
  };
};

const readCoarse = () => window.matchMedia(COARSE_QUERY).matches;

/** True on touch-first devices (phones, tablets). */
export const useCoarsePointer = () => useSyncExternalStore(subscribeViewport, readCoarse, () => false);

export type PhoneOrientation = 'none' | 'portrait' | 'landscape';

const readPhoneOrientation = (): PhoneOrientation => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // Phones only: tablets and desktops have room for every layout.
  if (!readCoarse() || Math.min(w, h) > 600) return 'none';
  return w > h ? 'landscape' : 'portrait';
};

/** The phone's current orientation, or 'none' on tablets/desktops. */
export const usePhoneOrientation = () =>
  useSyncExternalStore(subscribeViewport, readPhoneOrientation, () => 'none' as PhoneOrientation);

type HoldButtonProps = {
  /** Called with true on press and false on release/cancel. */
  onHold: (down: boolean) => void;
  label: string;
  className?: string;
  children: React.ReactNode;
};

/**
 * A touch-safe game button. It captures the pointer so a finger drifting
 * slightly never drops the press, always releases on cancel, and never opens
 * the long-press context menu.
 */
export const HoldButton = ({ onHold, label, className, children }: HoldButtonProps) => {
  const activeRef = useRef<number | null>(null);
  const onHoldRef = useRef(onHold);

  useEffect(() => {
    onHoldRef.current = onHold;
  });

  // A button unmounted mid-press (e.g. the pad hides on pause) must not leave its input stuck.
  useEffect(() => () => {
    if (activeRef.current !== null) {
      activeRef.current = null;
      onHoldRef.current(false);
    }
  }, []);

  const release = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activeRef.current !== e.pointerId) return;
    activeRef.current = null;
    delete e.currentTarget.dataset.pressed;
    onHold(false);
  };

  return (
    <button
      type="button"
      aria-label={label}
      className={className}
      onPointerDown={(e) => {
        if (activeRef.current !== null) return;
        e.preventDefault();
        e.stopPropagation();
        activeRef.current = e.pointerId;
        e.currentTarget.dataset.pressed = 'true';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointers cannot be captured.
        }
        onHold(true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
};

/** One-shot variant of HoldButton that fires on press for instant response. */
export const PressButton = ({ onPress, ...rest }: Omit<HoldButtonProps, 'onHold'> & { onPress: () => void }) => (
  <HoldButton {...rest} onHold={(down) => { if (down) onPress(); }} />
);

const isControl = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('button, a, input, [data-no-gesture]');

type ShipDragOptions = {
  /** Current ship x in element-local pixels. */
  getShipX: () => number;
  /** Set the ship's target x in element-local pixels. */
  setPointer: (x: number) => void;
  /** Press on the field (start / resume / begin firing). */
  onDown: () => void;
  /** Release (stop firing). */
  onUp: () => void;
  /** Optional second-finger tap while dragging (e.g. smart bomb). */
  onSecondTap?: () => void;
  /** Finger-to-ship ratio for touch drags. */
  sensitivity?: number;
};

/**
 * Pointer handling for horizontal shooters. Mice steer absolutely, while
 * touches steer relative to where the finger landed so the thumb never hides
 * the ship and can rest anywhere on the field.
 */
export const bindShipDrag = (el: HTMLElement, opts: ShipDragOptions) => {
  const sensitivity = opts.sensitivity ?? 1.25;
  let active: { id: number; startX: number; shipX: number; touch: boolean } | null = null;

  const localX = (e: PointerEvent) => e.clientX - el.getBoundingClientRect().left;

  const onDown = (e: PointerEvent) => {
    if (isControl(e.target)) return;
    if (active) {
      if (e.pointerId !== active.id) opts.onSecondTap?.();
      return;
    }
    const touch = e.pointerType !== 'mouse';
    if (!touch) opts.setPointer(localX(e));
    opts.onDown();
    active = { id: e.pointerId, startX: e.clientX, shipX: opts.getShipX(), touch };
    if (touch) opts.setPointer(active.shipX);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers cannot be captured.
    }
  };

  const onMove = (e: PointerEvent) => {
    if (active && active.id === e.pointerId && active.touch) {
      const max = el.clientWidth;
      const target = active.shipX + (e.clientX - active.startX) * sensitivity;
      const clamped = Math.min(max, Math.max(0, target));
      // Re-anchor at the edges so reversing direction responds immediately.
      if (clamped !== target) {
        active.shipX = clamped;
        active.startX = e.clientX;
      }
      opts.setPointer(clamped);
    } else if (!active && e.pointerType === 'mouse') {
      opts.setPointer(localX(e));
    } else if (active && active.id === e.pointerId) {
      opts.setPointer(localX(e));
    }
  };

  const onUp = (e: PointerEvent) => {
    if (!active || active.id !== e.pointerId) return;
    active = null;
    opts.onUp();
  };

  const onContext = (e: Event) => e.preventDefault();

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('contextmenu', onContext);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    el.removeEventListener('contextmenu', onContext);
  };
};

type GridGestureOptions = {
  /** Board cell size in CSS pixels; one cell of horizontal drag moves one column. */
  cellPx: () => number;
  /** Returns false when gestures should be ignored (not playing). */
  enabled: () => boolean;
  onTap: () => void;
  onStep: (dir: -1 | 1) => void;
  onSoftDrop: (down: boolean) => void;
  onHardDrop: () => void;
  onSwipeUp?: () => void;
};

/**
 * Falling-block gestures: tap rotates, horizontal drag steps one column per
 * cell travelled, a slow downward drag soft-drops and a fast downward flick
 * hard-drops. An upward flick is optional (hold).
 */
export const bindGridGestures = (el: HTMLElement, opts: GridGestureOptions) => {
  let g: {
    id: number; x0: number; y0: number; lastX: number; t0: number;
    moved: boolean; soft: boolean; samples: { y: number; t: number }[];
  } | null = null;

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || isControl(e.target) || g || !opts.enabled()) return;
    e.preventDefault();
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX, t0: performance.now(), moved: false, soft: false, samples: [{ y: e.clientY, t: performance.now() }] };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers cannot be captured.
    }
  };

  const onMove = (e: PointerEvent) => {
    if (!g || g.id !== e.pointerId) return;
    const cell = Math.max(12, opts.cellPx());
    const dx = e.clientX - g.lastX;
    const totalX = e.clientX - g.x0;
    const totalY = e.clientY - g.y0;
    const now = performance.now();
    g.samples.push({ y: e.clientY, t: now });
    if (g.samples.length > 6) g.samples.shift();
    if (Math.abs(totalX) > 8 || Math.abs(totalY) > 8) g.moved = true;

    // Horizontal stepping is suppressed once the gesture is clearly a drop.
    if (!g.soft && Math.abs(dx) >= cell * 0.9) {
      const steps = Math.trunc(dx / (cell * 0.9));
      for (let i = 0; i < Math.abs(steps); i++) opts.onStep(steps < 0 ? -1 : 1);
      g.lastX += steps * cell * 0.9;
    }
    const wantSoft = totalY > cell * 1.4 && totalY > Math.abs(totalX) * 1.2;
    if (wantSoft !== g.soft) {
      g.soft = wantSoft;
      opts.onSoftDrop(wantSoft);
    }
  };

  const finish = (e: PointerEvent, cancelled: boolean) => {
    if (!g || g.id !== e.pointerId) return;
    const cur = g;
    g = null;
    if (cur.soft) opts.onSoftDrop(false);
    if (cancelled || !opts.enabled()) return;
    const now = performance.now();
    const totalX = e.clientX - cur.x0;
    const totalY = e.clientY - cur.y0;
    const first = cur.samples[0];
    const vy = (e.clientY - first.y) / Math.max(1, now - first.t); // px per ms
    if (!cur.moved && now - cur.t0 < 350) {
      opts.onTap();
    } else if (totalY > 40 && vy > 0.9 && Math.abs(totalY) > Math.abs(totalX)) {
      opts.onHardDrop();
    } else if (totalY < -40 && vy < -0.6 && Math.abs(totalY) > Math.abs(totalX)) {
      opts.onSwipeUp?.();
    }
  };

  const onUp = (e: PointerEvent) => finish(e, false);
  const onCancel = (e: PointerEvent) => finish(e, true);
  const onContext = (e: Event) => e.preventDefault();

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  el.addEventListener('contextmenu', onContext);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    el.removeEventListener('contextmenu', onContext);
  };
};

type SplitControlsOptions = {
  /** Returns false when touches should pass through to overlays/buttons. */
  enabled: () => boolean;
  /** Direction along which the right-half slide triggers the secondary action. */
  rightSlide: 'up' | 'down';
  /** Left-half horizontal slide output: -1 left, 0 neutral, 1 right. */
  onSteer: (dir: -1 | 0 | 1) => void;
  /** Right-half hold output: 'primary' on touch, 'secondary' when slid, 'none' on release. */
  onRight: (mode: 'none' | 'primary' | 'secondary') => void;
};

/**
 * Eyes-free split-screen landscape controls:
 * - Left half: self-centering horizontal thumb slider from wherever your thumb lands.
 * - Right half: touch and hold anywhere for primary action (GAS / FIRE), slide vertically for secondary (BRK / THRUST).
 */
export const bindSplitControls = (el: HTMLElement, opts: SplitControlsOptions) => {
  const RADIUS = 26;
  const DEADZONE = 8;
  const SLIDE_PX = 20;

  let leftTouch: { id: number; anchorX: number } | null = null;
  let rightTouch: { id: number; anchorY: number } | null = null;
  let steer: -1 | 0 | 1 = 0;
  let rightMode: 'none' | 'primary' | 'secondary' = 'none';

  const setSteer = (next: -1 | 0 | 1) => {
    if (next === steer) return;
    steer = next;
    opts.onSteer(next);
  };

  const setRight = (next: 'none' | 'primary' | 'secondary') => {
    if (next === rightMode) return;
    rightMode = next;
    opts.onRight(next);
  };

  const releaseAll = () => {
    leftTouch = null;
    rightTouch = null;
    setSteer(0);
    setRight('none');
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || isControl(e.target) || !opts.enabled()) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const isLeft = e.clientX - rect.left < rect.width * 0.5;
    if (isLeft && !leftTouch) {
      leftTouch = { id: e.pointerId, anchorX: e.clientX };
    } else if (!isLeft && !rightTouch) {
      rightTouch = { id: e.pointerId, anchorY: e.clientY };
      setRight('primary');
    } else {
      return;
    }
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers cannot be captured.
    }
  };

  const onMove = (e: PointerEvent) => {
    if (!opts.enabled()) {
      releaseAll();
      return;
    }
    if (leftTouch && e.pointerId === leftTouch.id) {
      let dx = e.clientX - leftTouch.anchorX;
      if (dx > RADIUS) {
        leftTouch.anchorX = e.clientX - RADIUS;
        dx = RADIUS;
      } else if (dx < -RADIUS) {
        leftTouch.anchorX = e.clientX + RADIUS;
        dx = -RADIUS;
      }
      setSteer(dx <= -DEADZONE ? -1 : dx >= DEADZONE ? 1 : 0);
    } else if (rightTouch && e.pointerId === rightTouch.id) {
      let dy = e.clientY - rightTouch.anchorY;
      if (opts.rightSlide === 'down') {
        if (dy < -16) {
          rightTouch.anchorY = e.clientY + 16;
          dy = -16;
        } else if (dy > 36) {
          rightTouch.anchorY = e.clientY - 36;
          dy = 36;
        }
        setRight(dy >= SLIDE_PX ? 'secondary' : 'primary');
      } else {
        if (dy > 16) {
          rightTouch.anchorY = e.clientY - 16;
          dy = 16;
        } else if (dy < -36) {
          rightTouch.anchorY = e.clientY + 36;
          dy = -36;
        }
        setRight(dy <= -SLIDE_PX ? 'secondary' : 'primary');
      }
    }
  };

  const onUp = (e: PointerEvent) => {
    if (leftTouch && e.pointerId === leftTouch.id) {
      leftTouch = null;
      setSteer(0);
    } else if (rightTouch && e.pointerId === rightTouch.id) {
      rightTouch = null;
      setRight('none');
    }
  };

  const onContext = (e: Event) => e.preventDefault();

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('contextmenu', onContext);
  window.addEventListener(ARCADE_PAUSE_EVENT, releaseAll);
  return () => {
    releaseAll();
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    el.removeEventListener('contextmenu', onContext);
    window.removeEventListener(ARCADE_PAUSE_EVENT, releaseAll);
  };
};

