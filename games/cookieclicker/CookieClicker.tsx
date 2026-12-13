import React, { useEffect, useReducer, useRef, useState } from 'react';
import styles from './CookieClicker.module.css';

type BuildingId = 'cursor' | 'grandma' | 'farm' | 'mine' | 'bakery' | 'factory' | 'bank';
type BuyMode = 1 | 10 | 'max';

interface Building {
  id: BuildingId;
  name: string;
  mark: string;
  description: string;
  baseCost: number;
  cookiesPerSecond: number;
}

type BuildingCounts = Record<BuildingId, number>;

interface GameState {
  cookies: number;
  totalBaked: number;
  clicks: number;
  clickLevel: number;
  ovenLevel: number;
  buildings: BuildingCounts;
  offlineGain: number;
}

interface SavedGame extends Omit<GameState, 'offlineGain'> {
  version: number;
  lastSavedAt: number;
}

type GameAction =
  | { type: 'click' }
  | { type: 'tick'; seconds: number }
  | { type: 'buy-building'; id: BuildingId; mode: BuyMode }
  | { type: 'buy-click-upgrade' }
  | { type: 'buy-oven-upgrade' }
  | { type: 'dismiss-offline' }
  | { type: 'reset'; state: GameState };

interface PurchaseQuote {
  quantity: number;
  cost: number;
  nextCost: number;
  affordable: boolean;
}

const SAVE_KEY = 'arcade-cookie-clicker-save-v1';
const SAVE_VERSION = 1;
const PRICE_GROWTH = 1.15;
const MAX_COOKIES = 1e300;
const MAX_OFFLINE_SECONDS = 8 * 60 * 60;
const MAX_BUY_QUANTITY = 5000;
const MAX_CLICK_LEVEL = 100;
const MAX_OVEN_LEVEL = 30;
const MILESTONES = [100, 1000, 10000, 100000, 1000000];

const BUILDINGS: Building[] = [
  {
    id: 'cursor',
    name: 'Cursor',
    mark: '01',
    description: 'A tiny hand that never gets tired.',
    baseCost: 15,
    cookiesPerSecond: 0.1,
  },
  {
    id: 'grandma',
    name: 'Grandma',
    mark: 'GM',
    description: 'Bakes a fresh batch every few seconds.',
    baseCost: 100,
    cookiesPerSecond: 1,
  },
  {
    id: 'farm',
    name: 'Cookie farm',
    mark: 'FM',
    description: 'Rows of dough-ready cookie plants.',
    baseCost: 1100,
    cookiesPerSecond: 8,
  },
  {
    id: 'mine',
    name: 'Cocoa mine',
    mark: 'MN',
    description: 'Extracts chocolate chips at scale.',
    baseCost: 12000,
    cookiesPerSecond: 47,
  },
  {
    id: 'bakery',
    name: 'Bakery',
    mark: 'BK',
    description: 'A neighborhood oven with big plans.',
    baseCost: 130000,
    cookiesPerSecond: 260,
  },
  {
    id: 'factory',
    name: 'Factory',
    mark: 'FX',
    description: 'Precision-baked, around the clock.',
    baseCost: 1400000,
    cookiesPerSecond: 1400,
  },
  {
    id: 'bank',
    name: 'Cookie bank',
    mark: 'BN',
    description: 'Compounds every crumb into capital.',
    baseCost: 20000000,
    cookiesPerSecond: 7800,
  },
];

const freshGame = (): GameState => ({
  cookies: 0,
  totalBaked: 0,
  clicks: 0,
  clickLevel: 0,
  ovenLevel: 0,
  buildings: {
    cursor: 0,
    grandma: 0,
    farm: 0,
    mine: 0,
    bakery: 0,
    factory: 0,
    bank: 0,
  },
  offlineGain: 0,
});

const clampAmount = (value: number): number => {
  if (Number.isNaN(value) || value < 0) return 0;
  return Number.isFinite(value) ? Math.min(MAX_COOKIES, value) : MAX_COOKIES;
};

const safeCount = (value: unknown, limit = 1_000_000): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(limit, Math.max(0, Math.floor(value)))
    : 0;

const cookiesPerClick = (state: GameState): number => 2 ** state.clickLevel;

const productionMultiplier = (state: GameState): number => 2 ** state.ovenLevel;

const cookiesPerSecond = (state: GameState): number =>
  BUILDINGS.reduce(
    (total, building) => total + building.cookiesPerSecond * state.buildings[building.id],
    0,
  ) * productionMultiplier(state);

const buildingPrice = (building: Building, owned: number): number =>
  Math.floor(building.baseCost * PRICE_GROWTH ** owned);

const clickUpgradePrice = (level: number): number => Math.floor(100 * 4 ** level);

const ovenUpgradePrice = (level: number): number => Math.floor(1500 * 10 ** level);

const purchaseQuote = (
  state: GameState,
  building: Building,
  mode: BuyMode,
): PurchaseQuote => {
  const owned = state.buildings[building.id];
  const nextCost = buildingPrice(building, owned);

  if (mode !== 'max') {
    let cost = 0;
    for (let index = 0; index < mode; index++) {
      cost += buildingPrice(building, owned + index);
    }
    return {
      quantity: mode,
      cost,
      nextCost,
      affordable: Number.isFinite(cost) && state.cookies >= cost,
    };
  }

  let quantity = 0;
  let cost = 0;
  while (quantity < MAX_BUY_QUANTITY) {
    const next = buildingPrice(building, owned + quantity);
    if (!Number.isFinite(next) || cost + next > state.cookies) break;
    cost += next;
    quantity++;
  }

  return {
    quantity,
    cost,
    nextCost: buildingPrice(building, owned + quantity),
    affordable: quantity > 0,
  };
};

function loadSavedGame(): GameState {
  const fallback = freshGame();
  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;

    const saved = JSON.parse(raw) as Partial<SavedGame>;
    if (saved.version !== SAVE_VERSION) return fallback;

    const savedBuildings =
      typeof saved.buildings === 'object' && saved.buildings !== null
        ? saved.buildings as Partial<BuildingCounts>
        : {};
    const game: GameState = {
      cookies: clampAmount(typeof saved.cookies === 'number' ? saved.cookies : 0),
      totalBaked: clampAmount(typeof saved.totalBaked === 'number' ? saved.totalBaked : 0),
      clicks: safeCount(saved.clicks, Number.MAX_SAFE_INTEGER),
      clickLevel: safeCount(saved.clickLevel, MAX_CLICK_LEVEL),
      ovenLevel: safeCount(saved.ovenLevel, MAX_OVEN_LEVEL),
      buildings: {
        cursor: safeCount(savedBuildings.cursor),
        grandma: safeCount(savedBuildings.grandma),
        farm: safeCount(savedBuildings.farm),
        mine: safeCount(savedBuildings.mine),
        bakery: safeCount(savedBuildings.bakery),
        factory: safeCount(savedBuildings.factory),
        bank: safeCount(savedBuildings.bank),
      },
      offlineGain: 0,
    };

    if (typeof saved.lastSavedAt !== 'number' || !Number.isFinite(saved.lastSavedAt)) {
      return game;
    }

    const elapsed = Math.min(
      MAX_OFFLINE_SECONDS,
      Math.max(0, (Date.now() - saved.lastSavedAt) / 1000),
    );
    const offlineGain = clampAmount(cookiesPerSecond(game) * elapsed);
    return {
      ...game,
      cookies: clampAmount(game.cookies + offlineGain),
      totalBaked: clampAmount(game.totalBaked + offlineGain),
      offlineGain,
    };
  } catch {
    return fallback;
  }
}

const gameReducer = (state: GameState, action: GameAction): GameState => {
  switch (action.type) {
    case 'click': {
      const baked = cookiesPerClick(state);
      return {
        ...state,
        cookies: clampAmount(state.cookies + baked),
        totalBaked: clampAmount(state.totalBaked + baked),
        clicks: Math.min(Number.MAX_SAFE_INTEGER, state.clicks + 1),
      };
    }
    case 'tick': {
      const earned = cookiesPerSecond(state) * action.seconds;
      if (!Number.isFinite(earned) || earned <= 0) return state;
      return {
        ...state,
        cookies: clampAmount(state.cookies + earned),
        totalBaked: clampAmount(state.totalBaked + earned),
      };
    }
    case 'buy-building': {
      const building = BUILDINGS.find((item) => item.id === action.id);
      if (!building) return state;
      const quote = purchaseQuote(state, building, action.mode);
      if (!quote.affordable) return state;
      return {
        ...state,
        cookies: Math.max(0, state.cookies - quote.cost),
        buildings: {
          ...state.buildings,
          [building.id]: state.buildings[building.id] + quote.quantity,
        },
      };
    }
    case 'buy-click-upgrade': {
      const cost = clickUpgradePrice(state.clickLevel);
      if (state.clickLevel >= MAX_CLICK_LEVEL || state.cookies < cost) return state;
      return {
        ...state,
        cookies: Math.max(0, state.cookies - cost),
        clickLevel: state.clickLevel + 1,
      };
    }
    case 'buy-oven-upgrade': {
      const cost = ovenUpgradePrice(state.ovenLevel);
      if (state.ovenLevel >= MAX_OVEN_LEVEL || state.cookies < cost) return state;
      return {
        ...state,
        cookies: Math.max(0, state.cookies - cost),
        ovenLevel: state.ovenLevel + 1,
      };
    }
    case 'dismiss-offline':
      return state.offlineGain === 0 ? state : { ...state, offlineGain: 0 };
    case 'reset':
      return action.state;
    default:
      return state;
  }
};

const formatCookies = (value: number): string => {
  if (!Number.isFinite(value)) return '∞';
  if (value < 1000) {
    if (value > 0 && value < 10 && !Number.isInteger(value)) return value.toFixed(1);
    return Math.floor(value).toLocaleString('en-US');
  }

  const units = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  const tier = Math.floor(Math.log10(value) / 3);
  if (tier >= units.length) return value.toExponential(2);
  const amount = value / 1000 ** tier;
  const rounded = amount < 10 ? amount.toFixed(1) : Math.round(amount).toString();
  return `${rounded} ${units[tier]}`;
};

const COOKIE_CHIPS: [number, number, number, number, number][] = [
  [70, 69, 10, 7, -24],
  [126, 56, 9, 7, 25],
  [169, 87, 11, 7, -15],
  [54, 125, 9, 7, 15],
  [105, 111, 11, 8, -30],
  [151, 139, 10, 7, 20],
  [83, 169, 10, 7, 8],
  [127, 185, 8, 6, -25],
  [184, 151, 7, 5, 35],
];

const CookieIllustration = () => (
  <svg className={styles.cookieArt} viewBox="0 0 240 240" aria-hidden="true">
    <defs>
      <radialGradient id="cookie-dough" cx="32%" cy="26%" r="78%">
        <stop offset="0%" stopColor="#f8d58a" />
        <stop offset="58%" stopColor="#d99342" />
        <stop offset="100%" stopColor="#9c5429" />
      </radialGradient>
      <linearGradient id="cookie-rim" x1="0" x2="1" y1="0" y2="1">
        <stop offset="0%" stopColor="#ffe6a7" />
        <stop offset="100%" stopColor="#b76a32" />
      </linearGradient>
    </defs>
    <circle cx="120" cy="120" r="108" fill="#3a2013" />
    <circle cx="120" cy="116" r="101" fill="url(#cookie-rim)" />
    <circle cx="120" cy="113" r="94" fill="url(#cookie-dough)" />
    <path
      d="M53 83c19-27 42-39 72-39M178 176c-18 20-38 29-65 30"
      fill="none"
      stroke="#ffe6a7"
      strokeLinecap="round"
      strokeOpacity=".36"
      strokeWidth="5"
    />
    {COOKIE_CHIPS.map(([x, y, rx, ry, rotation], index) => (
      <g key={`${x}-${y}`} transform={`rotate(${rotation} ${x} ${y})`}>
        <ellipse cx={x} cy={y + 2} rx={rx} ry={ry} fill="#6c351f" opacity=".38" />
        <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={index % 3 === 0 ? '#4c2518' : '#63301c'} />
        <ellipse cx={x - 2} cy={y - 2} rx={rx * 0.4} ry={ry * 0.24} fill="#a65b32" opacity=".7" />
      </g>
    ))}
    <circle cx="91" cy="91" r="3" fill="#fff0c2" opacity=".75" />
    <circle cx="158" cy="103" r="2.5" fill="#fff0c2" opacity=".65" />
    <circle cx="111" cy="155" r="2.5" fill="#fff0c2" opacity=".6" />
    <circle cx="174" cy="130" r="2" fill="#fff0c2" opacity=".6" />
  </svg>
);

const CookieClicker = () => {
  const [game, dispatch] = useReducer(
    gameReducer,
    null,
    () => loadSavedGame(),
  );
  const [buyMode, setBuyMode] = useState<BuyMode>(1);
  const gameRef = useRef(game);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    let lastTick = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const seconds = Math.min(MAX_OFFLINE_SECONDS, Math.max(0, (now - lastTick) / 1000));
      lastTick = now;
      if (seconds > 0) dispatch({ type: 'tick', seconds });
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const save = () => {
      const current = gameRef.current;
      const saved: SavedGame = {
        version: SAVE_VERSION,
        lastSavedAt: Date.now(),
        cookies: current.cookies,
        totalBaked: current.totalBaked,
        clicks: current.clicks,
        clickLevel: current.clickLevel,
        ovenLevel: current.ovenLevel,
        buildings: current.buildings,
      };
      try {
        window.localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
      } catch {
        // Keep the bakery playable when browser storage is unavailable.
      }
    };
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') save();
    };
    const timer = window.setInterval(save, 5000);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', saveWhenHidden);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', saveWhenHidden);
    };
  }, []);

  const totalBuildings = BUILDINGS.reduce(
    (total, building) => total + game.buildings[building.id],
    0,
  );
  const cps = cookiesPerSecond(game);
  const clickPower = cookiesPerClick(game);
  const nextMilestone = MILESTONES.find(
    (milestone) => game.totalBaked < milestone,
  );
  const milestoneStart = nextMilestone === 100
    ? 0
    : MILESTONES.filter((milestone) => milestone < (nextMilestone ?? Infinity)).pop() ?? 0;
  const milestoneProgress = nextMilestone
    ? Math.min(100, ((game.totalBaked - milestoneStart) / (nextMilestone - milestoneStart)) * 100)
    : 100;
  const milestoneTitle = nextMilestone
    ? `${formatCookies(nextMilestone)} baked`
    : 'Master baker';

  const handleReset = () => {
    if (!window.confirm('Reset the bakery and erase its saved progress?')) return;
    try {
      window.localStorage.removeItem(SAVE_KEY);
    } catch {
      // Reset still works for the current session if storage is unavailable.
    }
    const fresh = freshGame();
    gameRef.current = fresh;
    dispatch({ type: 'reset', state: fresh });
    setBuyMode(1);
  };

  const clickUpgradeCost = clickUpgradePrice(game.clickLevel);
  const ovenUpgradeCost = ovenUpgradePrice(game.ovenLevel);

  return (
    <div className={styles.screen}>
      <header className={styles.masthead}>
        <div className={styles.brand}>
          <span className={styles.brandMark}>SUGAR / SYSTEMS</span>
          <span className={styles.brandTitle}>THE LITTLE BAKERY</span>
        </div>
        <div className={styles.saveTools}>
          <span className={styles.saveStatus}><i /> AUTO-SAVE ON</span>
          <button className={styles.resetButton} type="button" onClick={handleReset}>RESET</button>
        </div>
      </header>

      <div className={styles.readouts}>
        <div className={styles.readout}>
          <span>PRODUCTION</span>
          <strong>{formatCookies(cps)}<small> / SEC</small></strong>
        </div>
        <div className={styles.readout}>
          <span>CLICK STRENGTH</span>
          <strong>{formatCookies(clickPower)}<small> / TAP</small></strong>
        </div>
        <div className={styles.readout}>
          <span>BUILDINGS</span>
          <strong>{formatCookies(totalBuildings)}<small> OWNED</small></strong>
        </div>
      </div>

      {game.offlineGain > 0 && (
        <aside className={styles.offlineNotice}>
          <span className={styles.offlineSeal}>RESTED</span>
          <p><strong>Oven stayed warm.</strong> +{formatCookies(game.offlineGain)} cookies baked while you were away.</p>
          <button type="button" aria-label="Dismiss offline earnings" onClick={() => dispatch({ type: 'dismiss-offline' })}>×</button>
        </aside>
      )}

      <main className={styles.gameGrid}>
        <section className={styles.bakePanel} aria-label="Cookie bakery">
          <div className={styles.cookieBalance}>
            <span className={styles.sectionEyebrow}>COOKIE RESERVE</span>
            <div className={styles.cookieAmount}>{formatCookies(game.cookies)}</div>
            <span className={styles.cookieLabel}>cookies in the tin</span>
          </div>

          <div className={styles.cookieStage}>
            <div className={styles.cookieHalo} />
            <button
              className={styles.cookieButton}
              type="button"
              aria-label={`Bake ${formatCookies(clickPower)} cookies`}
              onClick={() => dispatch({ type: 'click' })}
            >
              <CookieIllustration />
            </button>
            <span className={styles.clickHint}>TAP TO BAKE</span>
          </div>

          <div className={styles.bakeFooter}>
            <span><b>ALL-TIME</b> {formatCookies(game.totalBaked)}</span>
            <span><b>CLICKS</b> {formatCookies(game.clicks)}</span>
          </div>
        </section>

        <section className={styles.shopPanel} aria-label="Bakery upgrades">
          <header className={styles.shopHeader}>
            <div>
              <span className={styles.sectionEyebrow}>EXPAND THE OPERATION</span>
              <h2>Production line</h2>
            </div>
            <div className={styles.buyModes} aria-label="Building purchase quantity">
              {([1, 10, 'max'] as BuyMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={buyMode === mode ? styles.buyModeActive : ''}
                  aria-pressed={buyMode === mode}
                  onClick={() => setBuyMode(mode)}
                >
                  {mode === 'max' ? 'MAX' : `×${mode}`}
                </button>
              ))}
            </div>
          </header>

          <div className={styles.shopScroll}>
            <section className={styles.upgradeSection}>
              <div className={styles.subhead}>
                <span>TEST KITCHEN</span>
                <span>PERMANENT UPGRADES</span>
              </div>
              <div className={styles.upgradeGrid}>
                <button
                  className={styles.upgradeCard}
                  type="button"
                  disabled={game.cookies < clickUpgradeCost || game.clickLevel >= MAX_CLICK_LEVEL}
                  onClick={() => dispatch({ type: 'buy-click-upgrade' })}
                >
                  <span className={styles.upgradeMark}>F</span>
                  <span className={styles.upgradeCopy}>
                    <strong>Stronger fingers</strong>
                    <small>Double cookies per click · LV {game.clickLevel}</small>
                  </span>
                  <span className={styles.upgradePrice}>{formatCookies(clickUpgradeCost)}</span>
                </button>
                <button
                  className={styles.upgradeCard}
                  type="button"
                  disabled={game.cookies < ovenUpgradeCost || game.ovenLevel >= MAX_OVEN_LEVEL}
                  onClick={() => dispatch({ type: 'buy-oven-upgrade' })}
                >
                  <span className={styles.upgradeMark}>O</span>
                  <span className={styles.upgradeCopy}>
                    <strong>Oven calibration</strong>
                    <small>Double building output · LV {game.ovenLevel}</small>
                  </span>
                  <span className={styles.upgradePrice}>{formatCookies(ovenUpgradeCost)}</span>
                </button>
              </div>
            </section>

            <section className={styles.buildingSection}>
              <div className={styles.subhead}>
                <span>BUILDINGS</span>
                <span>{BUILDINGS.length} AVAILABLE</span>
              </div>
              <div className={styles.buildingList}>
                {BUILDINGS.map((building) => {
                  const quote = purchaseQuote(game, building, buyMode);
                  const displayPrice = buyMode === 'max' && quote.quantity === 0
                    ? quote.nextCost
                    : quote.cost;
                  return (
                    <article
                      className={`${styles.buildingRow} ${quote.affordable ? styles.buildingAffordable : ''}`}
                      key={building.id}
                    >
                      <span className={styles.buildingMark} aria-hidden="true">{building.mark}</span>
                      <div className={styles.buildingInfo}>
                        <div className={styles.buildingName}>
                          <strong>{building.name}</strong>
                          <span>×{formatCookies(game.buildings[building.id])}</span>
                        </div>
                        <p>{building.description}</p>
                        <small>{formatCookies(building.cookiesPerSecond * productionMultiplier(game))} / SEC EACH</small>
                      </div>
                      <button
                        className={styles.buyButton}
                        type="button"
                        disabled={!quote.affordable}
                        aria-label={`Buy ${quote.quantity || (buyMode === 'max' ? 'maximum' : buyMode)} ${building.name}${quote.quantity === 1 ? '' : 's'} for ${formatCookies(displayPrice)} cookies`}
                        onClick={() => dispatch({ type: 'buy-building', id: building.id, mode: buyMode })}
                      >
                        <span>{buyMode === 'max' ? `BUY ${quote.quantity || 'MAX'}` : `BUY ×${buyMode}`}</span>
                        <small>{formatCookies(displayPrice)} cookies</small>
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        </section>
      </main>

      <footer className={styles.ledger}>
        <div className={styles.ledgerTitle}>
          <span>BAKER&apos;S LEDGER</span>
          <strong>{milestoneTitle}</strong>
        </div>
        <div
          className={styles.ledgerTrack}
          role="progressbar"
          aria-label="Progress to next baking milestone"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(milestoneProgress)}
        >
          <span style={{ width: `${milestoneProgress}%` }} />
        </div>
        <span className={styles.ledgerTotal}>{formatCookies(game.totalBaked)} TOTAL BAKED</span>
      </footer>
    </div>
  );
};

export default CookieClicker;
