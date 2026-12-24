# Plan: "Cabinet" play layout. Give games the screen without hiding anything

Audience: an implementer model working in `/home/vijay/Projects/arcade`.
Do the phases **in order**. Finish each phase's checklist before you start the next one.
Do not redesign anything this plan does not mention.

---

## 1. Problem (measured at 1280×720)

The play page stacks every piece of chrome **vertically** above and below the game:

| Layer | Source | Height |
|---|---|---|
| Shell padding + top bar (← LOBBY, title, long controls string) | `components/arcade/GameShell.tsx` | ~58px |
| Description paragraph | `GameShell.tsx` `<p className={styles.gameDesc}>` | 17–34px |
| Per-game HUD (stats + 3–7 buttons, often 2 rows on phones) | each `games/<id>/<Name>.tsx` `.hud` | 45–90px |
| Per-game notice row (freecell, spider, pipemania, rushhour, 2048) | each game | 24–32px |
| Footer (© … github) | `GameShell.tsx` | ~45px |

Laptops are **wide and short**. Height is the scarce dimension, but all chrome eats height, while width sits empty:
- The shell is capped at `max-width: 1040px`, so 240px of width is unused at 1280 and 400px at 1440.
- Tall games (Tetris, Dr. Mario, the shooters) leave even more width unused: the Tetris board is only ~260px wide on a 1280px screen.

## 2. Design

### 2.1 Core idea
**Put chrome where the screen has spare room: the side on landscape screens, a slim bar plus drawer on portrait screens.** Nothing is removed. Every stat, button, description, control hint, and the footer stays reachable, and on laptops it all stays **visible**.

There is one shared **Game Panel** with this content:

```
┌ Game Panel ─────────────────┐
│ ← LOBBY                 [⇤] │  header: back link, hide-panel button
│ 03 // TETRIS                │
│ Stack to survive · PUZZLE   │  tagline + genre chip
├─────────────────────────────┤
│ SCORE 1200   LINES 14       │  LIVE: every stat, 2-column grid
│ LEVEL 2      BEST  9800     │
│ ┌ status line (2 lines) ──┐ │  game notices / hint text
│ └─────────────────────────┘ │
│ [ HINT          H ]         │  primary actions: big, with key chips
│ [ PAUSE         P ]         │
│ [NEW] [SOUND:ON]            │  secondary actions: small
├─────────────────────────────┤
│ HOW TO PLAY            ▾    │  description + keyboard list + touch list
│ ← → move   W rotate  …      │
├─────────────────────────────┤
│ © 2026 Vijay G Meena github │  footer (pinned to bottom)
└─────────────────────────────┘
```

CSS places it in one of two ways. No JS layout detection is involved.

| Mode | When | What it looks like |
|---|---|---|
| **Rail** | landscape **and** height ≥ 560px **and** width ≥ 900px (tall/square games) or ≥ 1200px (wide games) | The panel is a permanent left column (`clamp(232px, 19vw, 288px)`). The game fills the rest of the screen at full height. There is no top bar. |
| **Bar** | everything else (phones, portrait tablets, small or short windows) **or** the user hid the rail | A 40px top bar (34px in phone landscape): `[←] key stats · 2 primary actions [⋯]`. `⋯` slides the **same panel** in from the left as a drawer, which holds everything else. |

Laptop users can press `⇤` to hide the rail. That switches to Bar mode and gives the game more width; the choice is remembered. In Bar mode on rail-capable screens, a `⇥` button brings the rail back.

### 2.2 Optional Phase 5: "split cabinet" for tall/square games
On wide screens (≥ 1280px) a tall game (Tetris, Dr. Mario, Snake, 2048 …) still leaves big empty margins on both sides. In split mode the panel's two halves sit on either side of the game, like an arcade cabinet bezel:

```
[ INFO: title, how to play, footer ] [   GAME   ] [ LIVE: stats, status, actions ]
```

This is pure CSS (`display: contents` + grid areas, §8).

### 2.3 Why not the alternatives
- **Hide everything in a `⋯` menu:** the previous plan did this. The user wants this information visible.
- **HUD overlaid on the playfield:** this covers board cells in puzzle and card games.
- **Auto-hiding chrome during play:** surprising, and it causes layout motion.
- **Bottom bar:** it still costs height, the scarce dimension on laptops.

### 2.4 Expected gain (1280×720)
- The rail replaces ~150–250px of vertical chrome. The playfield now gets nearly the full 720px of height.
- Wide games keep about the same width as today: the 1040px shell cap already wasted ~240px, which the rail now uses.
- A mockup confirmed it (the existing DOM moved into a 260px left rail in a live browser). Playfield container sizes at 1280×720:

  | Game | Today | Rail mockup |
  |---|---|---|
  | tetris | 560×518 | 560×684 (+32%) |
  | spider | 1005×415 | 992×578 (+39%) |
  | chess | 731×529 | 718×700 (+32%) |
  | 2048 | 720×471 | 720×670 (+42%) |
  | freecell | 1005×503 | 992×673 (+34%) |

  Width stays the same and height grows 32–42%, with all information still on screen.

## 3. Global rules for the implementer

- Do **not** touch `logic.ts`, `ai.ts`, `physics.ts`, `levels.ts`, or any test files. This is a layout-only change.
- Every keyboard shortcut keeps working, and every button that exists today stays reachable (rail, bar, or drawer).
- Keep each game's existing `useLayoutEffect`/`ResizeObserver` board measurement; it keeps CLS at 0. The board container changes size, and the existing code adapts on its own.
- Every panel/bar button calls `event.currentTarget.blur()` after its action. Several games ignore Space/Enter when focus is inside a `<button>` (e.g. `games/pipemania/PipeMania.tsx` `onKeyDown`).
- Add no dependencies. Use CSS modules. In a module file, use `:global(...)` for `html[...]` selectors.
- `AGENTS.md`: read `node_modules/next/dist/docs/` before Next-specific changes (custom document: `node_modules/next/dist/docs/pages/building-your-application/routing/custom-document.md`). If `rg` is missing, use `grep`.
- After **every** phase, run `npm test && npx tsc && npm run lint && npm run build` and `node scripts/layout-audit.mjs` (§10). All must pass.

## 4. Phase 1: Game metadata

In `data/games.ts`, add `shape: 'tall' | 'square' | 'wide'` to `GameDef` and to every entry:

| shape | games |
|---|---|
| tall | pong, tetris, flappy, breakout, invaders, galaga, centipede, defender, drmario, pinball, wordle |
| square | snake, 2048, rushhour, pipemania |
| wide | asteroids, racer, solitaire, cookieclicker, spider, pvz, freecell, blackjack, chess |

Also append Wordle's footer legend to its `description`: `"… Green = right letter, right spot; gold = right letter, wrong spot."`

Checklist: `npx tsc` passes.

## 5. Phase 2: Shared building blocks

### 5.1 Files to create
```
components/arcade/hud.tsx           # HudSlotContext + <GameHud>
components/arcade/Hud.module.css
components/arcade/GamePanel.tsx     # panel markup (header, live slot, how-to, footer)
components/arcade/GamePanel.module.css
```

### 5.2 `<GameHud>`: the only API games use
Games **declare** their HUD. The shell decides where it renders. GameHud portals into whichever slots the shell provides. Both the rail panel and the bar are always in the DOM, and CSS hides the inactive one, so rendering into both is correct and needs no layout state.

```tsx
// components/arcade/hud.tsx
import { createContext, useContext, type ReactNode, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import styles from './Hud.module.css';

export type HudStat = {
  id: string;
  label: string;            // 'SCORE'
  value: ReactNode;
  /** Bar mode only: 1 = always in bar, 2 = in bar ≥ 600px wide, 3 = drawer only. Rail always shows all. */
  priority?: 1 | 2 | 3;
};
export type HudAction = {
  id: string;
  label: string;            // 'HINT' / 'SOUND: ON'
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;         // toggled-on style (FAST:ON, current suit count …)
  shortcut?: string;        // 'H' – shown as <kbd>
};
export type HudStatus = { message: string; tone?: 'info' | 'hint' | 'warn' | 'success' };

export type HudSlots = {
  panelLive: HTMLElement | null;   // inside GamePanel (rail + drawer)
  barLive: HTMLElement | null;     // inside the top bar
  toast: HTMLElement | null;       // bottom-centre overlay of .gameArea (bar mode only)
};
export const HudSlotContext = createContext<HudSlots>({ panelLive: null, barLive: null, toast: null });

const act = (a: HudAction) => (e: MouseEvent<HTMLButtonElement>) => { a.onClick(); e.currentTarget.blur(); };

export const GameHud = ({ stats = [], primary = [], secondary = [], status }: {
  stats?: HudStat[]; primary?: HudAction[]; secondary?: HudAction[]; status?: HudStatus | null;
}) => {
  const { panelLive, barLive, toast } = useContext(HudSlotContext);
  return (
    <>
      {panelLive && createPortal(
        <div className={styles.live}>
          {stats.length > 0 && (
            <dl className={styles.statGrid}>
              {stats.map((s) => <div key={s.id} className={styles.statCard}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}
            </dl>
          )}
          {status !== undefined && (
            <p className={styles.status} data-tone={status?.tone ?? 'info'} role="status" aria-live="polite">{status?.message ?? ''}</p>
          )}
          {primary.length > 0 && (
            <div className={styles.primary}>
              {primary.map((a) => (
                <button key={a.id} type="button" className={styles.bigBtn} disabled={a.disabled} data-active={a.active || undefined} onClick={act(a)}>
                  <span>{a.label}</span>{a.shortcut && <kbd>{a.shortcut}</kbd>}
                </button>
              ))}
            </div>
          )}
          {secondary.length > 0 && (
            <div className={styles.secondary}>
              {secondary.map((a) => (
                <button key={a.id} type="button" className={styles.smallBtn} disabled={a.disabled} data-active={a.active || undefined}
                  title={a.shortcut ? `${a.label} (${a.shortcut})` : a.label} onClick={act(a)}>{a.label}</button>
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
              <span key={s.id} className={styles.barStat} data-priority={s.priority ?? 1}><i>{s.label}</i><b>{s.value}</b></span>
            ))}
          </div>
          <div className={styles.barActions}>
            {primary.slice(0, 2).map((a) => (
              <button key={a.id} type="button" className={styles.barBtn} disabled={a.disabled} data-active={a.active || undefined}
                title={a.shortcut ? `${a.label} (${a.shortcut})` : a.label} onClick={act(a)}>{a.label}</button>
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
```

Rules:
- `primary`: the actions players use during play (HINT, UNDO, PAUSE, DEAL…). The rail shows all of them as big buttons. The bar shows the **first two**, and the drawer shows all.
- `secondary`: settings and rare actions (NEW, SOUND, RULES, size/suit pickers). These appear in the panel only.
- `status`: pass it (even as `null`) only for games that have a notice/status line today. That reserves the status box so the panel doesn't jump. Omit it for other games.

### 5.3 `Hud.module.css`: required behaviour
- `.live`: flex column, gap 12px.
- `.statGrid`: `display:grid; grid-template-columns: 1fr 1fr; gap:6px; margin:0`.
  - `.statCard`: panel background, 1px `var(--line)` border, padding 6px 8px.
  - `dt`: mono 0.56rem, letter-spacing 0.16em, `var(--muted)`.
  - `dd`: margin 0; 1rem, weight 700, `var(--accent)`, `tabular-nums`, `white-space:nowrap; overflow:hidden; text-overflow:ellipsis`.
- `.status`: **fixed** `height: 3.2em` (2 lines), `overflow:hidden`, line-clamp 2. Mono 0.68rem, 1px border, left accent bar coloured by `data-tone`. A fixed height means a changing message never moves the controls below it (CLS = 0).
- `.bigBtn`: full width, height 34px, flex `space-between`, label left, `kbd` right. Border `color-mix(in srgb, var(--accent) 40%, transparent)`. `[data-active]` = accent fill, `:disabled` = opacity .4.
- `.secondary`: `display:flex; flex-wrap:wrap; gap:6px`. `.smallBtn`: height 28px, padding 0 9px, mono 0.62rem.
- `.bar`: `display:flex; align-items:center; justify-content:space-between; gap:12px; flex:1 1 0; min-width:0; height:100%`.
  - `.barStats`: flex, gap 14px, nowrap, overflow hidden.
  - `.barStat i`: normal style, 0.56rem muted, margin-right 5px.
  - `.barStat b`: 0.82rem accent, tabular-nums, `display:inline-block; min-width:2ch`.
- `@media (max-width: 599px) { .barStat[data-priority="2"] { display:none } }`
- `.barBtn`: height 28px (26px in phone landscape), padding 0 10px, mono 0.64rem bold.
- `.toast`: `position:absolute; left:50%; bottom:10px; transform:translateX(-50%); max-width:min(92%,34rem); pointer-events:none; z-index:6;` background `rgba(8,17,32,.9)`, 1px accent border, mono 0.68rem, padding 6px 12px, single line with ellipsis.

### 5.4 `GamePanel.tsx`
Props: `{ game: GameDef; onHide: () => void; onClose: () => void; setLiveSlot: (el: HTMLElement | null) => void }`. Markup (two wrapper divs are **required** for split mode in Phase 5):

```tsx
<aside className={styles.panel} id="game-panel" aria-label={`${game.title} panel`}>
  <div className={styles.panelInfo}>
    <div className={styles.head}>
      <Link href="/" className={styles.back}>← LOBBY</Link>
      <button className={styles.hideBtn} onClick={onHide} aria-label="Hide panel" title="Hide panel">⇤</button>   {/* rail only (CSS) */}
      <button className={styles.closeBtn} onClick={onClose} aria-label="Close panel">✕</button>                  {/* drawer only (CSS) */}
    </div>
    <div className={styles.title}>{game.index} // {game.title}</div>
    <div className={styles.tagline}>{game.tagline} <span className={styles.genre}>{game.genre}</span></div>
    <details className={styles.howTo} open>
      <summary>HOW TO PLAY</summary>
      <p>{game.description}</p>
      <ul className={styles.keys}>{game.controls.split(' · ').map((c) => <li key={c}>{c}</li>)}</ul>
      <p className={styles.touch}>TOUCH: {game.touchControls}</p>
    </details>
    <footer className={styles.credit}>© {year} Vijay G Meena · <a href="https://github.com/VijayMeena701" target="_blank" rel="noopener noreferrer">github</a></footer>
  </div>
  <div className={styles.panelLive} ref={setLiveSlot} />
</aside>
```

Visual order in **Rail** and **Drawer**: `.panel` is a flex column with `overflow-y:auto`. Use CSS `order` so the result reads: head, title, tagline → **live slot** → how-to → footer pinned to the bottom (`margin-top:auto`). Do this by giving `.panelInfo` `display:contents` in these modes, then `order` on its children: head 1, title 2, tagline 3, live 4, howTo 5, credit 6.

Other styling:
- Keyboard list items render as small bordered chips.
- `.touch` shows only on `(pointer: coarse)`.
- Panel padding 14px 16px. Background `rgba(10,20,32,.6)`, right border `var(--line)`.
- Keep the year rendering with `suppressHydrationWarning`, as the current footer does.

Checklist: the files compile. Nothing uses them yet.

## 6. Phase 3: Shell rewrite

### 6.1 Layout preference without a flash: `pages/_document.tsx` (new file)
Use the standard Document from the docs. Inside `<Head>`, add an inline script that runs before first paint:
```tsx
<script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('arcade-layout')==='bar')document.documentElement.dataset.arcadeLayout='bar'}catch(e){}" }} />
```

### 6.2 `GameShell.tsx`
- State:
  - `const [panelLive, setPanelLive] = useState<HTMLElement | null>(null)`
  - `barLive` and `toast` the same way
  - `const [drawerOpen, setDrawerOpen] = useState(false)`
- Helpers:
  - `setLayout(mode: 'auto' | 'bar')`: write `localStorage['arcade-layout']`; set or delete `document.documentElement.dataset.arcadeLayout`; dispatch `new Event('resize')`.
  - `hidePanel = () => setLayout('bar')`
  - `showPanel = () => { setLayout('auto'); setDrawerOpen(false); }`
- Root: `<div className={styles.shell} data-shape={game.shape} data-phone={phone} style={{ '--accent': game.accent }}>`
- Children, in order:
  1. `<CornerMarks/>`, `<div className={styles.bgGrid}/>`. Keep both.
  2. `<GamePanel game={game} onHide={hidePanel} onClose={() => setDrawerOpen(false)} setLiveSlot={setPanelLive} />`, wrapped in a div with `data-open={drawerOpen || undefined}` and class `styles.panelHost`.
  3. A drawer backdrop `<div className={styles.backdrop} hidden={!drawerOpen} onClick={() => setDrawerOpen(false)} />`.
  4. `<header className={styles.bar}>`:
     - `<Link href="/" aria-label="Back to lobby">←</Link>`
     - `<span className={styles.barTitle}>{index} // {title}</span>` (≥ 900px only)
     - `<div ref={setBarLive} className={styles.barSlot}/>` (flex:1)
     - `<button className={styles.showRail} onClick={showPanel} title="Show panel">⇥</button>` (CSS: visible only on rail-capable screens)
     - `<button onClick={() => setDrawerOpen(true)} aria-label="Open panel" aria-expanded={drawerOpen}>⋯</button>`
     - the existing fullscreen button (now shown on all devices when `fullscreenable`)
  5. `<main className={styles.gameArea}>` containing `<HudSlotContext.Provider value={{ panelLive, barLive, toast }}><Game/></HudSlotContext.Provider>` and `<div ref={setToast} className={styles.toastSlot} />`. Delete the old description `<p>` and the old `<footer>`.
  6. `RotateGate` as today.
- Drawer behaviour:
  - On open: call `requestArcadePause()`.
  - While open: add a **capture-phase** window `keydown` listener that calls `stopImmediatePropagation()` on every key and closes the drawer on `Escape`.
  - Move focus to the panel's close button on open, and back to `⋯` on close.
- `?` key (window listener; ignore when focus is in input/textarea):
  - In bar mode: open the drawer.
  - In rail mode: toggle the How-to `<details>`.
  - Detect rail mode with `window.matchMedia(<rail query for this shape>)` and the `data-arcade-layout` attribute. Write the query string once, as a constant shared with the CSS comments.

### 6.3 `Arcade.module.css`
Delete: `.gameDesc` (and its media overrides), `.topBarControls`, `.topBarTouch`, the old `.shell .topBar` rules, and play-page `.footer` rules (keep `.footer` only if `pages/index.tsx` uses it; check with grep).

Bar mode is the default:
```css
.shell { width:100%; max-width:none; height:100dvh; display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr);
         padding:0 env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px); position:relative; z-index:1; }
.bar { grid-row:1; height:40px; display:flex; align-items:center; gap:10px; padding:0 10px; border-bottom:1px solid var(--line); }
.gameArea { grid-row:2; min-height:0; position:relative; display:flex; flex-direction:column; align-items:center;
            padding:6px 10px max(6px, env(safe-area-inset-bottom,0px)); container-type:size; container-name:play; }
.toastSlot { position:absolute; inset:auto 0 0 0; height:0; z-index:6; }  /* toast is absolutely positioned above it */
.panelHost { position:fixed; inset:0 auto 0 0; width:min(320px, 88vw); z-index:50; transform:translateX(-102%); transition:transform .2s ease; }
.panelHost[data-open] { transform:none; }
.backdrop { position:fixed; inset:0; z-index:49; background:rgba(4,8,14,.55); }
.showRail { display:none; }
@media (max-height:520px) and (orientation:landscape) { .bar { height:34px; } }
```

Rail mode is opt-in through two media blocks, one per shape group, with identical bodies:
```css
/* RAIL_QUERY_TALL  = (orientation: landscape) and (min-height: 560px) and (min-width: 900px)  */
/* RAIL_QUERY_WIDE  = (orientation: landscape) and (min-height: 560px) and (min-width: 1200px) */
@media (orientation: landscape) and (min-height: 560px) and (min-width: 900px) {
  :global(html:not([data-arcade-layout='bar'])) .shell:is([data-shape='tall'], [data-shape='square']) { /* RAIL BODY */ }
  :global(html[data-arcade-layout='bar']) .shell:is([data-shape='tall'], [data-shape='square']) .showRail { display:inline-flex; }
}
@media (orientation: landscape) and (min-height: 560px) and (min-width: 1200px) {
  :global(html:not([data-arcade-layout='bar'])) .shell[data-shape='wide'] { /* RAIL BODY */ }
  :global(html[data-arcade-layout='bar']) .shell[data-shape='wide'] .showRail { display:inline-flex; }
}
```

`RAIL BODY` (repeat it in both blocks, applied to the matching `.shell` and its descendants):
- the shell: `grid-template-columns: clamp(232px, 19vw, 288px) minmax(0,1fr); grid-template-rows: minmax(0,1fr);`
- `.bar`: `display:none`
- `.backdrop`: `display:none`
- `.panelHost`: `position:static; transform:none; width:auto; grid-column:1; grid-row:1; min-height:0;`
- `.gameArea`: `grid-column:2; grid-row:1; padding:10px 14px;`
- toasts are **not** used in rail mode, because the status shows in the panel: `.toastSlot { display:none }`
- the panel's close button (`✕`) is hidden in rail mode; the hide button (`⇤`) shows only in rail mode. Pass a `data-mode` attribute or use these same selectors in `GamePanel.module.css` through `:global(...)`.

`gameArea` stays `align-items:center`, so games keep centering themselves in the larger area.

Optional, dev only: if the Next dev badge overlaps the bar corner, add `next.config.ts` with `devIndicators: { position: 'bottom-left' }` (docs: `node_modules/next/dist/docs/app/api-reference/config/next-config-js/devIndicators.md`).

### Phase 3 checklist
- [ ] 1280×720: every game shows a left rail with back link, title, tagline, how-to, and footer. The old per-game HUD still renders inside the game (it moves in Phase 4).
- [ ] 390×780: a 40px bar. `⋯` opens the drawer with the same panel. Escape and the backdrop close it, and the game pauses while it is open.
- [ ] `⇤` hides the rail and switches to bar mode. A reload keeps bar mode with **no flash**. `⇥` restores the rail.
- [ ] Layout audit: CLS 0 everywhere.

## 7. Phase 4: Migrate each game (one at a time)

For **each** game:
1. Import `GameHud`. Replace the old HUD JSX (`className={styles.hud}`, or Wordle's `styles.header`) with `<GameHud stats primary secondary status />`, following the table below. Reuse the exact existing handlers, `disabled` conditions, and values. Read the old JSX first.
2. Delete the unused HUD CSS from the game's module: `.hud`, `.stats`/`.stat`, `.actions`, `.hudButtons`, `.hudActions`, `.soundBtn`, and their media overrides. Grep `styles.<name>` before deleting anything.
3. If the table says **status**, delete the old notice row (`.notice`, `.floatingNotice`) and pass its text as `status`. Pass `null` when there is no text, so the status box stays reserved.
4. Apply the **root cap** change.
5. Make the game root `width:100%; height:100%; min-height:0; display:flex; flex-direction:column`, with the board wrapper `flex:1; min-height:0`, so the existing measurement code sees the new space. Remove padding that existed only for the old HUD.
6. Sound button label everywhere: `SOUND: ON` / `SOUND: OFF` (secondary, shortcut `M` where the game supports it).
7. Run `node scripts/layout-audit.mjs <id>`. Check the screenshots (rail at 1280×720, bar at 390×780) and that CLS is 0. Then go to the next game.

Legend: stats are listed with their **bar** priority in parentheses. The rail always shows all stats.

| # | Game (file) | Stats | Primary | Secondary | Status | Root cap / notes |
|---|---|---|---|---|---|---|
| 01 | snake `SnakeGame.tsx` | SCORE(1) BEST(1) LEN(2) TICK(3) | PAUSE | SOUND | – | – |
| 02 | pong `Pong.tsx` | YOU(1) CPU(1) RALLY(2) BEST(2) | PAUSE | SOUND | – | – |
| 03 | tetris `Tetris.tsx` | SCORE(1) LINES(1) LEVEL(2) BEST(2) | HINT H, PAUSE P | SOUND M | – | Keep in-game `.side` HOLD/NEXT. |
| 04 | flappy | SCORE(1) BEST(1) | PAUSE | SOUND | – | – |
| 05 | breakout | SCORE(1) LIVES(1) LEVEL(2) BEST(2) | PAUSE | SOUND | – | – |
| 06 | invaders | SCORE(1) LIVES(1) HI-SCORE(2) WAVE(2) | PAUSE | SOUND | – | – |
| 07 | galaga | SCORE(1) LIVES(1) HI-SCORE(2) STAGE(2) | PAUSE | SOUND | – | – |
| 08 | asteroids | SCORE(1) LIVES(1) HI-SCORE(2) WAVE(2) | PAUSE | SOUND | – | Keep touch controls. |
| 09 | centipede | SCORE(1) LIVES(1) HI-SCORE(2) WAVE(2) | PAUSE | SOUND | – | – |
| 10 | defender | SCORE(1) LIVES(1) BOMBS(1) WAVE(2) HI-SCORE(3) | PAUSE | SOUND | – | Keep the BOMB touch button. |
| 11 | drmario | SCORE(1) LEVEL(1) HI-SCORE(2) | HINT H, PAUSE P | SOUND M | – | The in-canvas hint pill stays. |
| 12 | racer | POS(1) LAP(1) TIME(2) SCORE(2) TRACK(3) HI(3) | PAUSE | SOUND | – | Keep touch controls. |
| 13 | solitaire | SCORE(1) TIME(1) MOVES(2) HI(3) | UNDO Z, AUTO (always rendered, disabled when unavailable) | DRAW: 1 / DRAW: 3 toggle, NEW, SOUND | – | Raise root and board `max-width: 820px` to `1280px`. |
| 14 | cookieclicker | – | – | – | – | No GameHud. Root `height:100%; overflow-y:auto`, so it scrolls inside `.gameArea`. |
| 15 | wordle | STREAK(1) WIN %(2) PLAYED(3) | HINT | STATS (opens existing modal), NEXT WORD (only when the round is finished) | existing `toast` text → `status` | Delete the internal `<header>` (the title duplicates the panel) and the `<footer>` legend (now in the description, Phase 1). Re-anchor `.resultBanner` to the top of the game root (`position:relative`). Raise the board cap so tiles grow with height. |
| 16 | spider | SCORE(1) TIME(1) MOVES(2) BEST(3) | UNDO Z, DEAL Space | 1 SUIT / 2 SUITS / 4 SUITS (`active` = current), NEW, PAUSE | `.notice` / `.floatingNotice` text | Root cap 1120 → `none`. |
| 17 | pvz | – (sun box and seed packets stay in-game) | existing `.hudBtn` actions except mute (see ~line 1480) | SOUND | – | Root cap 1080 → `1400px`. |
| 18 | freecell | SCORE(1) TIME(1) MOVES(2) BEST(3) | HINT H, UNDO Z | AUTO A, NEW N, PAUSE | `.notice` / `.floatingNotice` text (hint explanations!) | Root cap 1120 → `none`. |
| 19 | blackjack | BANK(1) BET(1) BEST(3) SHOE(3) COUNT(3, only when shown today) | HINT Q | RULES, STATS, SOUND | – | Keep the `.dock` (chips and actions are gameplay) and its min-heights. Root cap 1040 → `1280px`. |
| 20 | chess | RATING(1) MODE(2) BEST(3) W/D/L(3) | HINT H, UNDO Z | FLIP F, SETUP, NEW N, SOUND | – | Keep the player bars, move list side panel, and status box. Root cap 1040 → `1400px`. |
| 21 | 2048 | SCORE(1) BEST(1) MOVES(2) MAX(3) | HINT H, UNDO Z | 3×3 / 4×4 / 5×5 (`active`), NEW N, SOUND M | `.notice` text | Remove root `max-width: 720px`. Raise the board cap in `Game2048.tsx` (~line 179) from `496` to `760`. Keep `.scorePop` absolute. |
| 22 | pinball | SCORE(1) BALL(1) BONUS(2) BEST(2) | PAUSE | NEW, SOUND | – | Keep `.padBar` (touch). Root cap 680 → `none`. |
| 23 | rushhour | MOVES(1) PUZZLE(1) STARS(2) BEST(3) TIER(3) | HINT H, UNDO Z | RESET R, LEVELS L, RANDOM, SOUND | `.notice` text | Raise the board cap in `RushHour.tsx` (~line 321) from `480` to `760`. Root cap 980 → `none`. |
| 24 | pipemania | SCORE(1) FLOW(1) LEVEL(2) BEST(3) | HINT H, FAST F (`active` when on) | PAUSE P, NEW N, SOUND M | `hintText \|\| banner` (tone `hint` when `hintText`) | Keep the queue panel. Root cap 1020 → `none`. The cell cap `68` in resize may rise to `84`. |

The games' start/pause/game-over overlays stay inside the board, unchanged.

### Phase 4 checklist (per game)
- [ ] Rail shows every stat and action. Bar shows priority stats and the first two primary actions. The drawer shows everything.
- [ ] All keyboard shortcuts work. After clicking a panel button, Space and arrows still control the game.
- [ ] No old HUD CSS remains (`grep -n "styles.hud" games/<id>/*.tsx` is empty, apart from sub-classes you intentionally kept).
- [ ] The board is bigger than its baseline (§10.3). CLS is 0 in both modes.

## 8. Phase 5 (optional): Split cabinet for tall/square games at ≥ 1280px

Inside the tall/square rail media block, add a nested `@media (min-width: 1280px)` rule:
```css
.shell:is([data-shape='tall'],[data-shape='square']) {
  grid-template-columns: clamp(232px, 19vw, 288px) minmax(0,1fr) clamp(232px, 19vw, 288px);
  grid-template-areas: "info play live";
}
/* the panel host and the panel dissolve so the two halves become grid items */
.panelHost, .panel { display: contents; }
.panelInfo { grid-area: info; display:flex; flex-direction:column; overflow-y:auto; padding:14px 16px; border-right:1px solid var(--line); }
.panelLive { grid-area: live; overflow-y:auto; padding:14px 16px; border-left:1px solid var(--line); }
.gameArea  { grid-area: play; }
```
Respect the `html:not([data-arcade-layout='bar'])` guard, exactly as the rail blocks do. Selectors on `.panel`, `.panelInfo`, and `.panelLive` live in `GamePanel.module.css`, so either:
- forward a `data-split` attribute, or
- write those rules in `GamePanel.module.css` under the same media query, using `:global(...)` ancestor selectors.

Checklist: Tetris at 1440×900 shows info on the left, the board in the middle, and live stats/actions on the right. CLS is 0. The `⇤` button still collapses to bar mode.

## 9. Phase 6: Polish
1. Phone landscape (844×390) is bar mode: a 34px bar, no horizontal overflow, priority-1 stats only.
2. Narrow phone (360×740): no bar overflow. If one game overflows, lower that game's stat priorities.
3. 1024×768 tablet landscape: tall games use the rail; wide games use bar mode (their breakpoint is 1200).
4. Keyboard: Tab order is bar or panel → board. In the drawer, Tab stays inside it, and Escape closes it and returns focus.
5. Delete dead CSS in `Arcade.module.css` after grep-confirming nothing references it.
6. In README, note that controls and descriptions live in the panel (`?` toggles How to play).

## 10. Verification

### 10.1 Every phase
```
npm test && npx tsc && npm run lint && npm run build
```

### 10.2 Layout audit (already in the repo: `scripts/layout-audit.mjs`)
Start `npm run dev` (port 3000), then:
```
node scripts/layout-audit.mjs              # all games × 5 viewports
node scripts/layout-audit.mjs tetris 2048  # selected games
```
It prints these columns per viewport (desktop 1280×720, wide 1920×1080, phone 390×780, phoneL 844×390, narrow 360×740):
- `bar`: the `<header>` height, which is 0 in rail mode because the bar is hidden
- `above` / `below`: px outside `<main>`
- `board`: the largest board/canvas element
- `cls`
- `overflow`: whether the bar overflows horizontally

It saves screenshots to `/tmp/layout/<viewport>-<game>.png` and exits non-zero on CLS > 0.001 or bar overflow. **Look at the screenshots** after every phase.

### 10.3 Baseline (today, 1280×720) and targets

| Game | Board today | Target (rail mode) |
|---|---|---|
| tetris | 518px tall | ≥ 660px |
| chess | ~430px board | ≥ 580px |
| spider | ~330px tableau height | ≥ 450px |
| 2048 | 471px (cap 496) | ≥ 640px |
| wordle | 348px | ≥ 480px |
| pipemania | 505px | ≥ 620px |

Acceptance for the whole plan:
- [ ] Rail mode (desktop/wide): `above` ≤ 12px and `below` ≤ 12px for every game except Cookie Clicker.
- [ ] Bar mode (phones): `above` ≤ 48px (portrait) and ≤ 40px (landscape).
- [ ] CLS ≤ 0.001 for every game on every viewport, in both modes.
- [ ] No bar overflow on any viewport.
- [ ] Every old HUD button, the description, the controls, and the footer are reachable. On laptops they are all **visible** without opening anything.
- [ ] `npm test`, `npx tsc`, `npm run lint`, and `npm run build` pass.

## 11. Suggested commits
1. `Add shape metadata to games`
2. `Add GameHud and GamePanel building blocks`
3. `Cabinet play shell: side rail on laptops, bar + drawer on phones`
4. One commit per 4–6 migrated games
5. `Split cabinet layout for tall games on wide screens` (optional)
6. `Polish play layout across viewports`

## 12. Out of scope
Game rules, scoring, hint engines, saved-state formats, the lobby page, themes, and fonts.
