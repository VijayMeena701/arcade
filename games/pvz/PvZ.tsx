import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onArcadePause } from '@/components/arcade/mobile';
import { createGrassTile, createSpriteBank, type SpriteKey } from './sprites';
import styles from './PvZ.module.css';

type Status = 'ready' | 'playing' | 'paused' | 'won' | 'over';
type PlantType = 'sunflower' | 'peashooter' | 'wallnut' | 'snowpea' | 'cherrybomb' | 'repeater';
type ZombieType = 'basic' | 'cone' | 'bucket' | 'vaulter' | 'football';
type Tool = PlantType | 'shovel' | null;

const COLS = 9;
const ROWS = 5;
const BEST_KEY = 'arcade-best-pvz';
const STARTING_SUN = 150;

interface SeedDef {
  type: PlantType;
  name: string;
  cost: number;
  cooldown: number;
  hp: number;
  accent: string;
}

const SEEDS: SeedDef[] = [
  { type: 'sunflower', name: 'SUNFLOWER', cost: 50, cooldown: 5.0, hp: 320, accent: '#ffd54f' },
  { type: 'peashooter', name: 'PEASHOOTER', cost: 100, cooldown: 5.0, hp: 320, accent: '#7ee068' },
  { type: 'wallnut', name: 'WALL-NUT', cost: 50, cooldown: 14.0, hp: 2600, accent: '#d89a5b' },
  { type: 'snowpea', name: 'SNOW PEA', cost: 175, cooldown: 6.0, hp: 320, accent: '#7dd3fc' },
  { type: 'cherrybomb', name: 'CHERRY', cost: 150, cooldown: 20.0, hp: 320, accent: '#ff6b6b' },
  { type: 'repeater', name: 'REPEATER', cost: 200, cooldown: 6.0, hp: 320, accent: '#4ade80' },
];

const SEED_BY_TYPE = Object.fromEntries(SEEDS.map((s) => [s.type, s])) as Record<PlantType, SeedDef>;

interface Plant {
  id: number;
  type: PlantType;
  col: number;
  row: number;
  hp: number;
  maxHp: number;
  timer: number;
  burstLeft: number;
  burstDelay: number;
  recoil: number;
  fuse: number; // for cherrybomb
  glow: number; // sunflower pre-sun glow
}

interface Zombie {
  id: number;
  type: ZombieType;
  row: number;
  x: number; // in grid cols (9.2 -> -0.65)
  hp: number;
  armor: number;
  maxArmor: number;
  speed: number;
  chillTimer: number;
  flash: number;
  eating: boolean;
  biteTimer: number;
  hasPole: boolean;
  vaultTime: number; // >0 while mid-vault
  vaultStartX: number;
  bobPhase: number;
}

interface Pea {
  x: number;
  row: number;
  dmg: number;
  icy: boolean;
}

interface Sun {
  id: number;
  x: number;
  y: number;
  targetY: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  value: number;
}

interface FlyingSun {
  x: number;
  y: number;
  t: number;
}

interface Mower {
  row: number;
  x: number;
  active: boolean;
  used: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Explosion {
  x: number;
  y: number;
  t: number;
}

interface SpawnEvent {
  time: number;
  type: ZombieType;
  row: number;
  banner?: string;
}

interface Metrics {
  W: number;
  H: number;
  leftPad: number;
  rightPad: number;
  topPad: number;
  botPad: number;
  cellW: number;
  cellH: number;
  u: number;
}

interface SimState {
  level: number;
  sun: number;
  score: number;
  elapsed: number;
  skySunTimer: number;
  cooldowns: Record<PlantType, number>;
  plants: Plant[];
  zombies: Zombie[];
  peas: Pea[];
  suns: Sun[];
  flyingSuns: FlyingSun[];
  mowers: Mower[];
  particles: Particle[];
  explosions: Explosion[];
  schedule: SpawnEvent[];
  spawnCursor: number;
  totalSpawns: number;
  bannerText: string;
  bannerTimer: number;
  nextId: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const ZOMBIE_STATS: Record<ZombieType, { hp: number; armor: number; speed: number; score: number }> = {
  basic: { hp: 160, armor: 0, speed: 0.165, score: 50 },
  cone: { hp: 160, armor: 240, speed: 0.165, score: 100 },
  bucket: { hp: 160, armor: 680, speed: 0.155, score: 175 },
  vaulter: { hp: 240, armor: 0, speed: 0.31, score: 150 },
  football: { hp: 220, armor: 780, speed: 0.27, score: 250 },
};

const pickBalancedRow = (counts: number[]) => {
  const minCount = Math.min(...counts);
  const candidates: number[] = [];
  for (let r = 0; r < ROWS; r++) {
    if (counts[r] <= minCount + 1) candidates.push(r);
  }
  const row = candidates[Math.floor(Math.random() * candidates.length)];
  counts[row] += 1;
  return row;
};

const buildSchedule = (level: number): SpawnEvent[] => {
  const events: SpawnEvent[] = [];
  const rowCounts = [0, 0, 0, 0, 0];
  let t = Math.max(8.5, 14.0 - level * 0.8);

  const pickType = (phase: number): ZombieType => {
    const r = Math.random();
    if (level === 1) {
      if (phase < 2) return 'basic';
      return r < 0.8 ? 'basic' : 'cone';
    }
    if (level === 2) {
      if (phase === 0) return 'basic';
      if (phase === 1) return r < 0.68 ? 'basic' : 'cone';
      return r < 0.45 ? 'basic' : r < 0.82 ? 'cone' : 'vaulter';
    }
    if (level === 3) {
      if (phase === 0) return r < 0.7 ? 'basic' : 'cone';
      if (phase === 1) return r < 0.42 ? 'basic' : r < 0.74 ? 'cone' : r < 0.9 ? 'vaulter' : 'bucket';
      return r < 0.28 ? 'basic' : r < 0.6 ? 'cone' : r < 0.8 ? 'vaulter' : 'bucket';
    }
    if (phase === 0) return r < 0.55 ? 'basic' : r < 0.85 ? 'cone' : 'vaulter';
    if (phase === 1) return r < 0.26 ? 'basic' : r < 0.56 ? 'cone' : r < 0.76 ? 'vaulter' : r < 0.92 ? 'bucket' : 'football';
    return r < 0.16 ? 'basic' : r < 0.44 ? 'cone' : r < 0.64 ? 'vaulter' : r < 0.86 ? 'bucket' : 'football';
  };

  // Phase 1: relaxed opening so players can build sunflowers comfortably
  const earlyCount = 2 + level;
  for (let i = 0; i < earlyCount; i++) {
    events.push({ time: t, type: pickType(0), row: pickBalancedRow(rowCounts) });
    t += Math.max(5.2, 8.8 - level * 0.55) + Math.random() * 1.8;
  }

  // Flag Wave 1
  const wave1Size = 3 + level * 2;
  for (let i = 0; i < wave1Size; i++) {
    events.push({
      time: t + i * 0.95,
      type: i === 0 && level >= 2 ? 'cone' : pickType(1),
      row: i < ROWS ? i : pickBalancedRow(rowCounts),
      banner: i === 0 ? 'A HUGE WAVE OF ZOMBIES IS APPROACHING!' : undefined,
    });
  }
  t += wave1Size * 0.95 + Math.max(9.0, 13.0 - level * 0.6);

  // Phase 2: steady breather + buildup
  const midCount = 3 + level * 2;
  for (let i = 0; i < midCount; i++) {
    events.push({ time: t, type: pickType(1), row: pickBalancedRow(rowCounts) });
    t += Math.max(3.4, 5.8 - level * 0.35) + Math.random() * 1.4;
  }

  // Final Wave
  const finalSize = 4 + level * 2;
  for (let i = 0; i < finalSize; i++) {
    const heavy: ZombieType = level >= 4 && i === 1
      ? 'football'
      : level >= 3 && i === 0
        ? 'bucket'
        : level === 1 && i === finalSize - 1
          ? 'cone'
          : pickType(2);
    events.push({
      time: t + i * 0.8,
      type: heavy,
      row: i < ROWS ? (i + 2) % ROWS : pickBalancedRow(rowCounts),
      banner: i === 0 ? 'FINAL WAVE!' : undefined,
    });
  }

  return events.sort((a, b) => a.time - b.time);
};

const createLevelSim = (level: number, carryScore: number): SimState => {
  const schedule = buildSchedule(level);
  return {
    level,
    sun: STARTING_SUN,
    score: carryScore,
    elapsed: 0,
    skySunTimer: 2.2,
    cooldowns: {
      sunflower: 0,
      peashooter: 0,
      wallnut: 0,
      snowpea: 0,
      cherrybomb: 0,
      repeater: 0,
    },
    plants: [],
    zombies: [],
    peas: [],
    suns: [],
    flyingSuns: [],
    mowers: Array.from({ length: ROWS }, (_, row) => ({ row, x: -0.36, active: false, used: false })),
    particles: [],
    explosions: [],
    schedule,
    spawnCursor: 0,
    totalSpawns: schedule.length,
    bannerText: `DAY ${level} — DEFEND THE LAWN`,
    bannerTimer: 2.6,
    nextId: 1,
  };
};

const SeedIcon = ({ type }: { type: PlantType }) => (
  /* eslint-disable-next-line @next/next/no-img-element -- static local SVG sprite cached directly */
  <img className={styles.seedImg} src={`/sprites/pvz/${type}.svg`} alt="" aria-hidden="true" />
);

const PvZ = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [status, setStatus] = useState<Status>('ready');
  const [level, setLevel] = useState(1);
  const [sun, setSun] = useState(STARTING_SUN);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  });
  const [wavePct, setWavePct] = useState(0);
  const [selectedTool, setSelectedTool] = useState<Tool>(null);
  const [fastForward, setFastForward] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cooldowns, setCooldowns] = useState<Record<PlantType, number>>({
    sunflower: 0, peashooter: 0, wallnut: 0, snowpea: 0, cherrybomb: 0, repeater: 0,
  });

  const statusRef = useRef<Status>('ready');
  const toolRef = useRef<Tool>(null);
  const fastRef = useRef(false);
  const mutedRef = useRef(false);
  const bestRef = useRef(best);
  const audioRef = useRef<AudioContext | null>(null);
  const hoverCellRef = useRef<{ col: number; row: number } | null>(null);
  const simRef = useRef<SimState>(createLevelSim(1, 0));
  const metricsRef = useRef<Metrics>({
    W: 0, H: 0, leftPad: 50, rightPad: 30, topPad: 10, botPad: 10, cellW: 60, cellH: 50, u: 300,
  });
  const dragSeedRef = useRef<{ type: PlantType; startX: number; startY: number; moved: boolean } | null>(null);
  const swipingSunRef = useRef<number | null>(null);

  const setToolSync = useCallback((tool: Tool) => {
    toolRef.current = tool;
    setSelectedTool(tool);
  }, []);

  const setStatusSync = useCallback((next: Status) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  // ---------- audio ----------
  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioRef.current = new Ctx();
    }
    if (audioRef.current.state === 'suspended') void audioRef.current.resume();
  }, []);

  const playTone = useCallback((freqA: number, freqB: number, duration: number, type: OscillatorType = 'triangle', volume = 0.04) => {
    const ctx = audioRef.current;
    if (!ctx || mutedRef.current) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, ctx.currentTime);
    if (freqB !== freqA) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }, []);

  const noiseBurst = useCallback((duration: number, volume = 0.05) => {
    const ctx = audioRef.current;
    if (!ctx || mutedRef.current) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    src.connect(gain).connect(ctx.destination);
    src.start();
  }, []);

  const recordBest = useCallback((nextScore: number) => {
    if (nextScore <= bestRef.current) return;
    bestRef.current = nextScore;
    setBest(nextScore);
    try { localStorage.setItem(BEST_KEY, String(nextScore)); } catch { /* ignore */ }
  }, []);

  const syncHudFromSim = useCallback((sim: SimState) => {
    setSun(sim.sun);
    setScore(sim.score);
    setLevel(sim.level);
    setCooldowns({ ...sim.cooldowns });
    const pct = sim.totalSpawns > 0 ? Math.min(100, Math.round((sim.spawnCursor / sim.totalSpawns) * 100)) : 0;
    setWavePct(pct);
  }, []);

  const startLevel = useCallback((nextLevel: number, carryScore: number) => {
    ensureAudio();
    const nextSim = createLevelSim(nextLevel, carryScore);
    simRef.current = nextSim;
    hoverCellRef.current = null;
    setToolSync(null);
    syncHudFromSim(nextSim);
    setStatusSync('playing');
    playTone(360, 720, 0.16, 'triangle', 0.05);
  }, [ensureAudio, playTone, setStatusSync, setToolSync, syncHudFromSim]);

  const togglePause = useCallback(() => {
    if (statusRef.current === 'playing') {
      setStatusSync('paused');
      playTone(320, 200, 0.09, 'sine', 0.04);
    } else if (statusRef.current === 'paused') {
      setStatusSync('playing');
      playTone(260, 460, 0.09, 'sine', 0.04);
    }
  }, [playTone, setStatusSync]);

  const toggleSpeed = useCallback(() => {
    fastRef.current = !fastRef.current;
    setFastForward(fastRef.current);
  }, []);

  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
  }, []);

  // ---------- grid helpers ----------
  const clientToGrid = useCallback((clientX: number, clientY: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    const m = metricsRef.current;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const gx = (x - m.leftPad) / m.cellW;
    const gy = (y - m.topPad) / m.cellH;
    return { gx, gy, col: Math.floor(gx), row: Math.floor(gy) };
  }, []);

  const collectSunsNear = useCallback((gx: number, gy: number): boolean => {
    const sim = simRef.current;
    let collected = false;
    for (let i = sim.suns.length - 1; i >= 0; i--) {
      const s = sim.suns[i];
      if (Math.hypot(s.x - gx, s.y - gy) <= 0.85) {
        sim.sun += s.value;
        sim.score += 5;
        sim.flyingSuns.push({ x: s.x, y: s.y, t: 0 });
        sim.suns.splice(i, 1);
        collected = true;
      }
    }
    if (collected) {
      setSun(sim.sun);
      setScore(sim.score);
      recordBest(sim.score);
      playTone(680, 1180, 0.12, 'sine', 0.05);
    }
    return collected;
  }, [playTone, recordBest]);

  const tryUseToolAt = useCallback((col: number, row: number, tool: Tool): boolean => {
    if (statusRef.current !== 'playing' || !tool) return false;
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    const sim = simRef.current;
    const existingIdx = sim.plants.findIndex((p) => p.col === col && p.row === row);

    if (tool === 'shovel') {
      if (existingIdx < 0) return false;
      const removed = sim.plants[existingIdx];
      sim.plants.splice(existingIdx, 1);
      if (removed.hp > removed.maxHp * 0.5 && removed.type !== 'cherrybomb') {
        const refund = Math.floor(SEED_BY_TYPE[removed.type].cost * 0.5);
        sim.sun += refund;
      }
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        sim.particles.push({
          x: col + 0.5, y: row + 0.5,
          vx: Math.cos(a) * (0.6 + Math.random() * 1.2),
          vy: Math.sin(a) * (0.6 + Math.random() * 1.2),
          life: 0.35, maxLife: 0.35, size: 3.5, color: '#9c7349',
        });
      }
      setToolSync(null);
      syncHudFromSim(sim);
      playTone(220, 140, 0.09, 'triangle', 0.05);
      return true;
    }

    if (existingIdx >= 0) return false;
    const def = SEED_BY_TYPE[tool];
    if (sim.sun < def.cost || sim.cooldowns[tool] > 0) return false;

    sim.sun -= def.cost;
    sim.cooldowns[tool] = def.cooldown;
    sim.plants.push({
      id: sim.nextId++,
      type: tool,
      col,
      row,
      hp: def.hp,
      maxHp: def.hp,
      timer: tool === 'sunflower' ? 4.0 : 0.35,
      burstLeft: 0,
      burstDelay: 0,
      recoil: 0,
      fuse: tool === 'cherrybomb' ? 0.85 : 0,
      glow: 0,
    });
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      sim.particles.push({
        x: col + 0.5, y: row + 0.65,
        vx: Math.cos(a) * (0.5 + Math.random() * 1.0),
        vy: Math.sin(a) * (0.4 + Math.random() * 0.8) - 0.3,
        life: 0.3, maxLife: 0.3, size: 3, color: def.accent,
      });
    }
    setToolSync(null);
    syncHudFromSim(sim);
    playTone(280, 420, 0.08, 'triangle', 0.05);
    return true;
  }, [playTone, setToolSync, syncHudFromSim]);

  // ---------- main simulation + canvas render ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { bank: sprites, cancel: cancelSprites } = createSpriteBank();
    const evenTile = createGrassTile(true);
    const oddTile = createGrassTile(false);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const leftPad = clamp(w * 0.082, 34, 78);
      const rightPad = clamp(w * 0.048, 20, 48);
      const topPad = clamp(h * 0.025, 4, 14);
      const botPad = clamp(h * 0.025, 4, 14);
      const cellW = Math.max(20, (w - leftPad - rightPad) / COLS);
      const cellH = Math.max(20, (h - topPad - botPad) / ROWS);
      metricsRef.current = { W: w, H: h, leftPad, rightPad, topPad, botPad, cellW, cellH, u: Math.min(w, h) };
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const spawnParticles = (sim: SimState, x: number, y: number, color: string, count: number, speed = 1.6) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = speed * (0.3 + Math.random() * 0.9);
        const life = 0.25 + Math.random() * 0.3;
        sim.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, maxLife: life, size: 2.5 + Math.random() * 2.5, color });
      }
    };

    const spawnZombie = (sim: SimState, type: ZombieType, row: number) => {
      const st = ZOMBIE_STATS[type];
      sim.zombies.push({
        id: sim.nextId++,
        type,
        row,
        x: 9.2 + Math.random() * 0.25,
        hp: st.hp,
        armor: st.armor,
        maxArmor: st.armor,
        speed: st.speed * (0.94 + Math.random() * 0.12),
        chillTimer: 0,
        flash: 0,
        eating: false,
        biteTimer: 0,
        hasPole: type === 'vaulter',
        vaultTime: 0,
        vaultStartX: 0,
        bobPhase: Math.random() * Math.PI * 2,
      });
    };

    const updateSim = (dt: number) => {
      const sim = simRef.current;
      sim.elapsed += dt;
      if (sim.bannerTimer > 0) sim.bannerTimer = Math.max(0, sim.bannerTimer - dt);

      // Cooldowns
      for (const seed of SEEDS) {
        if (sim.cooldowns[seed.type] > 0) {
          sim.cooldowns[seed.type] = Math.max(0, sim.cooldowns[seed.type] - dt);
        }
      }

      // Sky sun
      sim.skySunTimer -= dt;
      if (sim.skySunTimer <= 0) {
        sim.skySunTimer = 5.8 + Math.random() * 1.5;
        sim.suns.push({
          id: sim.nextId++,
          x: 0.7 + Math.random() * (COLS - 1.4),
          y: -0.35,
          targetY: 0.9 + Math.random() * (ROWS - 1.5),
          vx: 0,
          vy: 0.65,
          age: 0,
          life: 14,
          value: 25,
        });
      }

      // Scheduled zombie spawns
      while (sim.spawnCursor < sim.schedule.length && sim.elapsed >= sim.schedule[sim.spawnCursor].time) {
        const ev = sim.schedule[sim.spawnCursor++];
        spawnZombie(sim, ev.type, ev.row);
        if (ev.banner) {
          sim.bannerText = ev.banner;
          sim.bannerTimer = 2.8;
          playTone(170, 290, 0.32, 'sawtooth', 0.05);
        }
      }

      // Plants
      for (let i = sim.plants.length - 1; i >= 0; i--) {
        const p = sim.plants[i];
        p.recoil = Math.max(0, p.recoil - dt * 4);

        if (p.type === 'sunflower') {
          p.timer -= dt;
          p.glow = p.timer < 1.2 ? 1 - p.timer / 1.2 : 0;
          if (p.timer <= 0) {
            p.timer = 8.4 + Math.random() * 1.2;
            p.glow = 0;
            const offset = (Math.random() - 0.5) * 0.35;
            sim.suns.push({
              id: sim.nextId++,
              x: clamp(p.col + 0.5 + offset, 0.4, COLS - 0.4),
              y: p.row + 0.32,
              targetY: p.row + 0.65,
              vx: offset * 0.7,
              vy: -0.9,
              age: 0,
              life: 14,
              value: 25,
            });
          }
        } else if (p.type === 'cherrybomb') {
          p.fuse -= dt;
          if (p.fuse <= 0) {
            // 3x3 tile explosion
            for (let zi = sim.zombies.length - 1; zi >= 0; zi--) {
              const z = sim.zombies[zi];
              if (Math.abs(z.row - p.row) <= 1 && z.x >= p.col - 1.15 && z.x <= p.col + 2.15) {
                z.armor = 0;
                z.hp -= 1800;
                z.flash = 0.2;
                spawnParticles(sim, z.x, z.row + 0.5, '#ff7b54', 12, 2.5);
                if (z.hp <= 0) {
                  sim.score += ZOMBIE_STATS[z.type].score;
                  sim.zombies.splice(zi, 1);
                }
              }
            }
            sim.explosions.push({ x: p.col + 0.5, y: p.row + 0.5, t: 0 });
            spawnParticles(sim, p.col + 0.5, p.row + 0.5, '#ff5252', 28, 4.0);
            spawnParticles(sim, p.col + 0.5, p.row + 0.5, '#ffd54f', 18, 3.0);
            noiseBurst(0.35, 0.08);
            playTone(130, 42, 0.35, 'sawtooth', 0.07);
            sim.plants.splice(i, 1);
          }
        } else if (p.type === 'peashooter' || p.type === 'snowpea' || p.type === 'repeater') {
          const hasTarget = sim.zombies.some((z) => z.row === p.row && z.x >= p.col + 0.3 && z.x <= 9.2);
          if (p.burstLeft > 0) {
            p.burstDelay -= dt;
            if (p.burstDelay <= 0) {
              p.burstLeft -= 1;
              p.burstDelay = 0.16;
              p.recoil = 1;
              sim.peas.push({ x: p.col + 0.72, row: p.row, dmg: 22, icy: false });
              playTone(540, 320, 0.05, 'triangle', 0.025);
            }
          } else {
            p.timer -= dt;
            if (p.timer <= 0 && hasTarget) {
              p.timer = 1.38;
              p.recoil = 1;
              const icy = p.type === 'snowpea';
              sim.peas.push({ x: p.col + 0.72, row: p.row, dmg: 22, icy });
              if (p.type === 'repeater') {
                p.burstLeft = 1;
                p.burstDelay = 0.16;
              }
              playTone(icy ? 700 : 520, icy ? 960 : 300, 0.055, 'triangle', 0.028);
            } else if (p.timer < 0) {
              p.timer = 0.08;
            }
          }
        }
      }

      // Peas
      for (let i = sim.peas.length - 1; i >= 0; i--) {
        const pea = sim.peas[i];
        pea.x += 4.8 * dt;
        if (pea.x > 9.4) {
          sim.peas.splice(i, 1);
          continue;
        }
        let hitIdx = -1;
        let bestX = Infinity;
        for (let zi = 0; zi < sim.zombies.length; zi++) {
          const z = sim.zombies[zi];
          if (z.row !== pea.row || z.vaultTime > 0) continue;
          if (Math.abs(z.x - pea.x) <= 0.34 && z.x < bestX) {
            bestX = z.x;
            hitIdx = zi;
          }
        }
        if (hitIdx >= 0) {
          const z = sim.zombies[hitIdx];
          const hadArmor = z.armor > 0;
          if (z.armor > 0) {
            const absorbed = Math.min(z.armor, pea.dmg);
            z.armor -= absorbed;
            z.hp -= pea.dmg - absorbed;
          } else {
            z.hp -= pea.dmg;
          }
          if (pea.icy) z.chillTimer = 4.0;
          z.flash = 0.09;
          spawnParticles(sim, pea.x, pea.row + 0.42, pea.icy ? '#7dd3fc' : '#86efac', 5, 1.3);
          playTone(hadArmor && (z.type === 'bucket' || z.type === 'football') ? 820 : 280, 180, 0.04, 'square', 0.02);
          sim.peas.splice(i, 1);
          if (z.hp <= 0) {
            sim.score += ZOMBIE_STATS[z.type].score;
            spawnParticles(sim, z.x, z.row + 0.5, '#7ee068', 10, 1.6);
            sim.zombies.splice(hitIdx, 1);
          }
        }
      }

      // Zombies
      for (let zi = sim.zombies.length - 1; zi >= 0; zi--) {
        const z = sim.zombies[zi];
        z.flash = Math.max(0, z.flash - dt);
        z.chillTimer = Math.max(0, z.chillTimer - dt);
        const slow = z.chillTimer > 0 ? 0.5 : 1;
        z.bobPhase += dt * 7 * slow;

        if (z.vaultTime > 0) {
          z.vaultTime -= dt;
          const progress = 1 - Math.max(0, z.vaultTime) / 0.48;
          z.x = z.vaultStartX - progress * 0.95;
          continue;
        }

        // Find blocking plant in front of zombie
        let blocker: Plant | null = null;
        for (const p of sim.plants) {
          if (p.row === z.row && p.type !== 'cherrybomb') {
            const px = p.col + 0.52;
            if (z.x >= px - 0.16 && z.x <= px + 0.34) {
              blocker = p;
              break;
            }
          }
        }

        if (blocker) {
          if (z.hasPole) {
            z.hasPole = false;
            z.vaultTime = 0.48;
            z.vaultStartX = z.x;
            z.speed = 0.17;
            z.eating = false;
            playTone(340, 560, 0.12, 'triangle', 0.04);
            continue;
          }
          z.eating = true;
          blocker.hp -= 80 * slow * dt;
          z.biteTimer -= dt * slow;
          if (z.biteTimer <= 0) {
            z.biteTimer = 0.45;
            spawnParticles(sim, blocker.col + 0.5, blocker.row + 0.5, '#a3e635', 3, 0.9);
            playTone(150, 95, 0.045, 'sawtooth', 0.02);
          }
          if (blocker.hp <= 0) {
            const idx = sim.plants.indexOf(blocker);
            if (idx >= 0) sim.plants.splice(idx, 1);
            z.eating = false;
          }
        } else {
          z.eating = false;
          z.x -= z.speed * slow * dt;
        }

        // Check house breach / lawnmower
        const mower = sim.mowers[z.row];
        if (z.x <= 0.02 && mower && !mower.used && !mower.active) {
          mower.active = true;
          noiseBurst(0.28, 0.06);
          playTone(110, 260, 0.35, 'sawtooth', 0.06);
        } else if (z.x <= -0.62) {
          recordBest(sim.score);
          setStatusSync('over');
          playTone(220, 70, 0.55, 'sawtooth', 0.07);
          return;
        }
      }

      // Lawnmowers
      for (const m of sim.mowers) {
        if (!m.active) continue;
        m.x += 7.4 * dt;
        if (Math.random() < 0.7) spawnParticles(sim, m.x - 0.15, m.row + 0.7, '#4ade80', 1, 1.0);
        for (let zi = sim.zombies.length - 1; zi >= 0; zi--) {
          const z = sim.zombies[zi];
          if (z.row === m.row && Math.abs(z.x - m.x) < 0.45) {
            sim.score += ZOMBIE_STATS[z.type].score;
            spawnParticles(sim, z.x, z.row + 0.5, '#7ee068', 12, 2.0);
            sim.zombies.splice(zi, 1);
          }
        }
        if (m.x > 9.7) {
          m.active = false;
          m.used = true;
        }
      }

      // Suns
      for (let i = sim.suns.length - 1; i >= 0; i--) {
        const s = sim.suns[i];
        s.age += dt;
        if (s.y < s.targetY || s.vy < 0) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          if (s.vx !== 0) s.vy += 3.2 * dt;
          if (s.y >= s.targetY && s.vy > 0) {
            s.y = s.targetY;
            s.vx = 0;
            s.vy = 0;
          }
        }
        if (s.age >= s.life) sim.suns.splice(i, 1);
      }

      // Flying collected suns
      for (let i = sim.flyingSuns.length - 1; i >= 0; i--) {
        const fs = sim.flyingSuns[i];
        fs.t += dt * 2.8;
        if (fs.t >= 1) sim.flyingSuns.splice(i, 1);
      }

      // Particles
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const pt = sim.particles[i];
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.life <= 0) sim.particles.splice(i, 1);
      }

      // Explosion shockwaves
      for (let i = sim.explosions.length - 1; i >= 0; i--) {
        sim.explosions[i].t += dt * 1.9;
        if (sim.explosions[i].t >= 1) sim.explosions.splice(i, 1);
      }

      // Victory check
      if (
        sim.spawnCursor >= sim.schedule.length
        && sim.zombies.length === 0
        && sim.mowers.every((m) => !m.active)
      ) {
        const unusedMowers = sim.mowers.filter((m) => !m.used).length;
        sim.score += unusedMowers * 100 + sim.level * 200;
        recordBest(sim.score);
        syncHudFromSim(sim);
        setStatusSync('won');
        playTone(523, 523, 0.11, 'triangle', 0.06);
        setTimeout(() => playTone(659, 659, 0.11, 'triangle', 0.06), 110);
        setTimeout(() => playTone(784, 988, 0.28, 'triangle', 0.06), 220);
      }
    };

    // ---------- canvas drawing (sprite-based) ----------
    const drawShadow = (cx: number, cy: number, rx: number, ry: number) => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawPlant = (
      type: PlantType,
      cx: number,
      cy: number,
      size: number,
      sway: number,
      recoil: number,
      extra: { hpRatio?: number; glow?: number; fuse?: number; ghost?: boolean },
    ) => {
      let key: SpriteKey = type;
      if (type === 'wallnut') {
        const hp = extra.hpRatio ?? 1;
        if (hp < 0.33) key = 'wallnut_cracked2';
        else if (hp < 0.66) key = 'wallnut_cracked1';
      }
      const sprite = sprites.get(key);
      if (!sprite) return;

      const s = size * 0.92;
      ctx.save();
      if (extra.ghost) ctx.globalAlpha = 0.52;
      else drawShadow(cx, cy + s * 0.39, s * 0.3, s * 0.095);

      // Anchor sway/squash at the plant base
      ctx.translate(cx, cy + s * 0.38);

      if (type === 'sunflower' && (extra.glow ?? 0) > 0) {
        ctx.fillStyle = `rgba(255, 224, 102, ${(extra.glow ?? 0) * 0.45})`;
        ctx.beginPath();
        ctx.arc(0, -s * 0.48, s * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }

      if (type === 'cherrybomb' && extra.fuse !== undefined) {
        const fuseFrac = 1 - clamp(extra.fuse / 0.85, 0, 1);
        if (fuseFrac > 0.05) {
          ctx.fillStyle = `rgba(255, 82, 82, ${0.18 + fuseFrac * 0.4})`;
          ctx.beginPath();
          ctx.arc(0, -s * 0.32, s * (0.42 + fuseFrac * 0.25), 0, Math.PI * 2);
          ctx.fill();
        }
        const pulse = 1 + fuseFrac * 0.34;
        ctx.scale(pulse, pulse);
      } else {
        ctx.rotate(sway * (type === 'wallnut' ? 0.025 : 0.045));
        if (recoil > 0) {
          ctx.translate(-recoil * s * 0.07, 0);
          ctx.scale(1 - recoil * 0.05, 1 + recoil * 0.05);
        }
      }

      ctx.drawImage(sprite, -s / 2, -s * 0.88, s, s);

      if (recoil > 0.65 && (type === 'peashooter' || type === 'snowpea' || type === 'repeater')) {
        ctx.fillStyle = type === 'snowpea' ? 'rgba(186, 230, 253, 0.72)' : 'rgba(190, 242, 100, 0.72)';
        ctx.beginPath();
        ctx.arc(s * 0.42, -s * 0.56, s * 0.1 * recoil, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawZombie = (z: Zombie, m: Metrics) => {
      const unit = Math.min(m.cellW, m.cellH);
      const s = unit * 0.96;
      const cx = m.leftPad + z.x * m.cellW;
      const baseY = m.topPad + (z.row + 0.5) * m.cellH;
      const vaultArc = z.vaultTime > 0 ? Math.sin((1 - z.vaultTime / 0.48) * Math.PI) * m.cellH * 0.72 : 0;
      const stride = z.eating ? 0 : Math.sin(z.bobPhase);
      const bob = z.eating ? Math.sin(z.bobPhase * 2.2) * 2 : Math.abs(stride) * 3;
      const cy = baseY - vaultArc - bob;

      drawShadow(cx, baseY + s * 0.41, s * 0.28, s * 0.09);

      const variant = z.flash > 0 ? 'flash' : z.chillTimer > 0 ? 'chill' : 'normal';
      const bodyKey: SpriteKey = z.type === 'vaulter'
        ? 'zombie_vaulter'
        : z.type === 'football'
          ? 'zombie_football'
          : 'zombie_basic';
      const bodySprite = sprites.get(bodyKey, variant);
      if (!bodySprite) return;

      ctx.save();
      ctx.translate(cx, cy + s * 0.4);
      if (z.eating) {
        ctx.rotate(-0.09 + Math.sin(z.bobPhase * 2.6) * 0.065);
      } else if (z.vaultTime > 0) {
        ctx.rotate(-0.22);
      } else {
        ctx.rotate(stride * 0.055);
      }

      ctx.drawImage(bodySprite, -s / 2, -s * 0.9, s, s);

      // Removable headgear / armor sprite on top of head
      if (z.armor > 0) {
        const armorKey: SpriteKey | null = z.type === 'cone'
          ? 'armor_cone'
          : z.type === 'bucket'
            ? 'armor_bucket'
            : z.type === 'football'
              ? 'armor_football'
              : null;
        const armorSprite = armorKey ? sprites.get(armorKey, variant) : null;
        if (armorSprite) {
          const armorRatio = z.armor / Math.max(1, z.maxArmor);
          ctx.save();
          if (armorRatio < 0.5) ctx.rotate(0.11);
          ctx.drawImage(armorSprite, -s / 2, -s * 1.09, s, s);
          ctx.restore();
        }
      }

      // Striped pole for vaulter
      if (z.hasPole) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = Math.max(2.5, s * 0.045);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-s * 0.44, -s * 0.25);
        ctx.lineTo(s * 0.34, -s * 0.72);
        ctx.stroke();
        ctx.strokeStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(-s * 0.12, -s * 0.44);
        ctx.lineTo(s * 0.04, -s * 0.54);
        ctx.stroke();
      }

      // Health bar if damaged
      const maxTotal = ZOMBIE_STATS[z.type].hp + ZOMBIE_STATS[z.type].armor;
      const curTotal = Math.max(0, z.hp + z.armor);
      if (curTotal < maxTotal) {
        const bw = s * 0.52;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -s * 1.06, bw, 4, 2);
        ctx.fill();
        ctx.fillStyle = z.chillTimer > 0 ? '#38bdf8' : '#7ee068';
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -s * 1.06, bw * (curTotal / maxTotal), 4, 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const draw = () => {
      const m = metricsRef.current;
      const sim = simRef.current;
      if (!m.W || !m.H) return;

      const yardH = m.cellH * ROWS;
      const yardW = m.cellW * COLS;
      const unit = Math.min(m.cellW, m.cellH);

      // Garden margin backdrop
      ctx.fillStyle = '#17381f';
      ctx.fillRect(0, 0, m.W, m.H);

      // House stone & wood porch (left)
      const porchGrad = ctx.createLinearGradient(0, 0, m.leftPad, 0);
      porchGrad.addColorStop(0, '#4f3524');
      porchGrad.addColorStop(0.75, '#735039');
      porchGrad.addColorStop(1, '#473022');
      ctx.fillStyle = porchGrad;
      ctx.fillRect(0, m.topPad, m.leftPad - 3, yardH);
      for (let r = 0; r < ROWS; r++) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.fillRect(0, m.topPad + r * m.cellH, m.leftPad - 4, 1);
      }

      // Picket fence trim along porch edge
      ctx.fillStyle = '#e7dcc8';
      const postCount = ROWS * 2;
      for (let i = 0; i < postCount; i++) {
        const py = m.topPad + (i + 0.15) * (yardH / postCount);
        const ph = (yardH / postCount) * 0.66;
        ctx.fillRect(m.leftPad - 8, py, 5, ph);
      }

      // Concrete sidewalk / street curb (right)
      const curbX = m.leftPad + yardW;
      ctx.fillStyle = '#535b66';
      ctx.fillRect(curbX, m.topPad, m.W - curbX, yardH);
      ctx.fillStyle = '#757e8a';
      ctx.fillRect(curbX, m.topPad, 5, yardH);
      for (let r = 0; r < ROWS; r++) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fillRect(curbX + 5, m.topPad + r * m.cellH, m.W - curbX - 5, 1.5);
      }

      // Lush textured 5x9 grass tiles
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          const tile = (row + col) % 2 === 0 ? evenTile : oddTile;
          const x = m.leftPad + col * m.cellW;
          const y = m.topPad + row * m.cellH;
          ctx.drawImage(tile, x, y, m.cellW, m.cellH);
        }
      }

      // Hover / drag preview
      const hover = hoverCellRef.current;
      const tool = toolRef.current;
      if (hover && tool && statusRef.current === 'playing') {
        const { col, row } = hover;
        if (col >= 0 && col < COLS && row >= 0 && row < ROWS) {
          const hx = m.leftPad + col * m.cellW;
          const hy = m.topPad + row * m.cellH;
          const occupied = sim.plants.some((p) => p.col === col && p.row === row);
          if (tool === 'shovel') {
            ctx.fillStyle = occupied ? 'rgba(255, 107, 107, 0.34)' : 'rgba(255, 255, 255, 0.08)';
            ctx.fillRect(hx + 2, hy + 2, m.cellW - 4, m.cellH - 4);
            const shovelSprite = sprites.get('shovel');
            if (shovelSprite) {
              ctx.save();
              ctx.globalAlpha = 0.85;
              const ss = unit * 0.66;
              ctx.drawImage(shovelSprite, hx + m.cellW / 2 - ss / 2, hy + m.cellH / 2 - ss / 2, ss, ss);
              ctx.restore();
            }
          } else if (!occupied && sim.sun >= SEED_BY_TYPE[tool].cost && sim.cooldowns[tool] <= 0) {
            ctx.fillStyle = 'rgba(255, 235, 130, 0.18)';
            ctx.fillRect(hx + 2, hy + 2, m.cellW - 4, m.cellH - 4);
            drawPlant(tool, hx + m.cellW / 2, hy + m.cellH / 2, unit, 0, 0, { ghost: true });
          }
        }
      }

      // Lawnmowers
      const mowerSprite = sprites.get('lawnmower');
      for (const mower of sim.mowers) {
        if (mower.used || !mowerSprite) continue;
        const mx = m.leftPad + mower.x * m.cellW;
        const my = m.topPad + (mower.row + 0.56) * m.cellH;
        const ms = unit * 0.72;
        drawShadow(mx, my + ms * 0.32, ms * 0.35, ms * 0.1);
        ctx.save();
        ctx.translate(mx, my);
        if (mower.active) ctx.rotate(-0.07 + Math.sin(sim.elapsed * 40) * 0.03);
        ctx.drawImage(mowerSprite, -ms / 2, -ms / 2, ms, ms);
        ctx.restore();
      }

      // Plants
      for (const p of sim.plants) {
        const cx = m.leftPad + (p.col + 0.5) * m.cellW;
        const cy = m.topPad + (p.row + 0.5) * m.cellH;
        const sway = Math.sin(sim.elapsed * 2.5 + p.id);
        drawPlant(p.type, cx, cy, unit, sway, p.recoil, {
          hpRatio: p.hp / p.maxHp,
          glow: p.glow,
          fuse: p.fuse,
        });
      }

      // Peas with glossy specular shine & trail
      for (const pea of sim.peas) {
        const px = m.leftPad + pea.x * m.cellW;
        const py = m.topPad + (pea.row + 0.38) * m.cellH;
        const pr = Math.max(5, unit * 0.125);
        ctx.fillStyle = pea.icy ? 'rgba(125, 211, 252, 0.38)' : 'rgba(134, 239, 172, 0.38)';
        ctx.beginPath();
        ctx.ellipse(px - pr * 0.9, py, pr * 1.15, pr * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pea.icy ? '#7dd3fc' : '#86efac';
        ctx.strokeStyle = pea.icy ? '#0369a1' : '#14532d';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px - pr * 0.28, py - pr * 0.28, pr * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Zombies sorted back-to-front by row
      const sortedZombies = [...sim.zombies].sort((a, b) => a.row - b.row);
      for (const z of sortedZombies) drawZombie(z, m);

      // Explosion shockwaves (Cherry Bomb!)
      for (const ex of sim.explosions) {
        const exX = m.leftPad + ex.x * m.cellW;
        const exY = m.topPad + ex.y * m.cellH;
        const rad = unit * (0.7 + ex.t * 2.2);
        ctx.save();
        ctx.globalAlpha = 1 - ex.t;
        ctx.strokeStyle = '#ffd54f';
        ctx.lineWidth = Math.max(2.5, (1 - ex.t) * 7);
        ctx.beginPath();
        ctx.arc(exX, exY, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 82, 82, 0.28)';
        ctx.fill();
        ctx.restore();
      }

      // Particles
      for (const pt of sim.particles) {
        ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(m.leftPad + pt.x * m.cellW, m.topPad + pt.y * m.cellH, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Collectible Suns (sprite + soft golden aura)
      const sunSprite = sprites.get('sun');
      for (const s of sim.suns) {
        const sx = m.leftPad + s.x * m.cellW;
        const sy = m.topPad + s.y * m.cellH + Math.sin(sim.elapsed * 3.5 + s.id) * 2.5;
        const ss = Math.max(32, unit * 0.78);
        const expiring = s.life - s.age < 2.5;
        const alpha = expiring ? 0.45 + 0.55 * Math.abs(Math.sin(sim.elapsed * 9)) : 1;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(sx, sy);
        ctx.fillStyle = 'rgba(255, 224, 102, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, ss * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(Math.sin(sim.elapsed * 1.4 + s.id) * 0.14);
        if (sunSprite) {
          ctx.drawImage(sunSprite, -ss / 2, -ss / 2, ss, ss);
        }
        ctx.restore();
      }

      // Flying collected suns
      for (const fs of sim.flyingSuns) {
        const sx = m.leftPad + fs.x * m.cellW;
        const sy = m.topPad + fs.y * m.cellH;
        const cx = sx + (28 - sx) * fs.t;
        const cy = sy + (12 - sy) * fs.t;
        const fsSize = Math.max(20, unit * 0.52 * (1 - fs.t * 0.4));
        if (sunSprite) ctx.drawImage(sunSprite, cx - fsSize / 2, cy - fsSize / 2, fsSize, fsSize);
      }

      // Wave banner
      if (sim.bannerTimer > 0 && sim.bannerText && statusRef.current === 'playing') {
        const alpha = Math.min(1, sim.bannerTimer * 1.5);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `800 ${Math.max(13, Math.min(22, m.W * 0.025))}px ui-monospace, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(sim.bannerText).width + 28;
        ctx.fillStyle = 'rgba(12, 22, 16, 0.88)';
        ctx.beginPath();
        ctx.roundRect(m.W / 2 - tw / 2, m.H * 0.12 - 17, tw, 34, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 107, 107, 0.78)';
        ctx.stroke();
        ctx.fillStyle = '#ff9d7a';
        ctx.fillText(sim.bannerText, m.W / 2, m.H * 0.12);
        ctx.restore();
      }
    };
    let raf = 0;
    let last = performance.now();
    let hudSyncAcc = 0;
    const loop = (now: number) => {
      const rawDt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (statusRef.current === 'playing') {
        const mult = fastRef.current ? 2 : 1;
        updateSim(rawDt * mult);
        hudSyncAcc += rawDt;
        if (hudSyncAcc >= 0.1) {
          hudSyncAcc = 0;
          syncHudFromSim(simRef.current);
        }
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      cancelSprites();
      ro.disconnect();
    };
  }, [noiseBurst, playTone, recordBest, setStatusSync, syncHudFromSim]);

  // ---------- keyboard + visibility/pause ----------
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k >= '1' && k <= '6') {
        const idx = Number(k) - 1;
        const type = SEEDS[idx]?.type;
        if (type && statusRef.current === 'playing') {
          setToolSync(toolRef.current === type ? null : type);
        }
        return;
      }
      if (k === 'x') {
        if (statusRef.current === 'playing') setToolSync(toolRef.current === 'shovel' ? null : 'shovel');
      } else if (k === 'f') {
        toggleSpeed();
      } else if (k === 'm') {
        toggleMute();
      } else if (k === 'escape') {
        if (toolRef.current) setToolSync(null);
        else if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
      } else if (k === 'p' || k === ' ') {
        e.preventDefault();
        if (statusRef.current === 'playing' || statusRef.current === 'paused') togglePause();
        else if (statusRef.current === 'ready') startLevel(1, 0);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const offPause = onArcadePause(() => {
      if (statusRef.current === 'playing') togglePause();
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      offPause();
    };
  }, [setToolSync, startLevel, toggleMute, togglePause, toggleSpeed]);

  // ---------- drag-from-seed support ----------
  useEffect(() => {
    const onWindowMove = (e: PointerEvent) => {
      const d = dragSeedRef.current;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) >= 10) {
        d.moved = true;
      }
      if (d.moved) {
        const pos = clientToGrid(e.clientX, e.clientY);
        hoverCellRef.current = pos && pos.col >= 0 && pos.col < COLS && pos.row >= 0 && pos.row < ROWS
          ? { col: pos.col, row: pos.row }
          : null;
      }
    };

    const onWindowUp = (e: PointerEvent) => {
      const d = dragSeedRef.current;
      if (!d) return;
      dragSeedRef.current = null;
      if (!d.moved) return;
      const pos = clientToGrid(e.clientX, e.clientY);
      hoverCellRef.current = null;
      if (pos) tryUseToolAt(pos.col, pos.row, d.type);
    };

    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
    return () => {
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    };
  }, [clientToGrid, tryUseToolAt]);

  // ---------- canvas pointer handling ----------
  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (statusRef.current !== 'playing') return;
    ensureAudio();
    const pos = clientToGrid(e.clientX, e.clientY);
    if (!pos) return;

    if (collectSunsNear(pos.gx, pos.gy)) {
      swipingSunRef.current = e.pointerId;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      return;
    }

    if (toolRef.current) {
      tryUseToolAt(pos.col, pos.row, toolRef.current);
      hoverCellRef.current = null;
    }
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (statusRef.current !== 'playing') return;
    const pos = clientToGrid(e.clientX, e.clientY);
    if (!pos) return;

    if (swipingSunRef.current === e.pointerId) {
      collectSunsNear(pos.gx, pos.gy);
      return;
    }

    if (e.pointerType === 'mouse' && toolRef.current) {
      hoverCellRef.current = pos.col >= 0 && pos.col < COLS && pos.row >= 0 && pos.row < ROWS
        ? { col: pos.col, row: pos.row }
        : null;
    }
  };

  const onCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (swipingSunRef.current === e.pointerId) {
      swipingSunRef.current = null;
    }
  };

  const onSeedPointerDown = (type: PlantType, e: React.PointerEvent<HTMLButtonElement>) => {
    if (statusRef.current !== 'playing') return;
    ensureAudio();
    const def = SEED_BY_TYPE[type];
    const sim = simRef.current;
    if (sim.sun < def.cost || sim.cooldowns[type] > 0) return;
    e.preventDefault();
    const wasSelected = toolRef.current === type;
    dragSeedRef.current = { type, startX: e.clientX, startY: e.clientY, moved: false };
    setToolSync(wasSelected ? null : type);
  };

  return (
    <div className={styles.game}>
      <header className={styles.topStrip}>
        <div className={styles.sunBox} aria-label={`Sun ${sun}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG sprite */}
          <img className={styles.sunImg} src="/sprites/pvz/sun.svg" alt="" aria-hidden="true" />
          <strong className={styles.sunVal}>{sun}</strong>
        </div>

        <div className={styles.seeds} role="toolbar" aria-label="Plant seed packets">
          {SEEDS.map((seed) => {
            const cd = cooldowns[seed.type] ?? 0;
            const affordable = sun >= seed.cost;
            const selected = selectedTool === seed.type;
            const cdPct = Math.min(100, (cd / seed.cooldown) * 100);
            return (
              <button
                key={seed.type}
                type="button"
                aria-label={`${seed.name} ${seed.cost} sun`}
                aria-pressed={selected}
                className={`${styles.seedBtn} ${selected ? styles.seedBtnSelected : ''} ${!affordable ? styles.seedBtnUnaffordable : ''} ${cd > 0 ? styles.seedBtnCooldown : ''}`}
                onPointerDown={(e) => onSeedPointerDown(seed.type, e)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <SeedIcon type={seed.type} />
                <span className={styles.seedName}>{seed.name}</span>
                <span className={styles.seedCost}>{seed.cost}</span>
                {cd > 0 && <span className={styles.cooldownCurtain} style={{ height: `${cdPct}%` }} />}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Shovel"
          aria-pressed={selectedTool === 'shovel'}
          className={`${styles.shovelBtn} ${selectedTool === 'shovel' ? styles.shovelBtnActive : ''}`}
          disabled={status !== 'playing'}
          onClick={() => setToolSync(selectedTool === 'shovel' ? null : 'shovel')}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG sprite */}
          <img className={styles.shovelImg} src="/sprites/pvz/shovel.svg" alt="" aria-hidden="true" />
          <span>SHOVEL</span>
        </button>

        <div className={styles.rightMeta}>
          <div className={styles.waveInfo}>
            <div className={styles.waveTop}>
              <span>DAY {level}</span>
              <strong>{score}</strong>
            </div>
            <div className={styles.waveTrack} aria-label={`Wave progress ${wavePct}%`}>
              <div className={styles.waveFill} style={{ width: `${wavePct}%` }} />
            </div>
          </div>

          <button
            type="button"
            className={`${styles.hudBtn} ${fastForward ? styles.hudBtnFast : ''}`}
            disabled={status !== 'playing'}
            onClick={toggleSpeed}
          >
            {fastForward ? '2X' : '1X'}
          </button>
          <button
            type="button"
            className={styles.hudBtn}
            disabled={status !== 'playing' && status !== 'paused'}
            onClick={togglePause}
          >
            {status === 'paused' ? 'RES' : 'PAUSE'}
          </button>
          <button type="button" className={styles.hudBtn} onClick={toggleMute}>
            {muted ? 'MUTE' : 'SND'}
          </button>
        </div>
      </header>

      <div className={styles.wrap} ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          onPointerDown={onCanvasPointerDown}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onPointerCancel={onCanvasPointerUp}
          onPointerLeave={() => { hoverCellRef.current = null; }}
          onContextMenu={(e) => e.preventDefault()}
        />

        {status !== 'playing' && (
          <div className={styles.overlay}>
            {status === 'ready' && (
              <>
                <span className={styles.overlayKicker}>FIVE LANES · LAWN DEFENSE</span>
                <div className={styles.overlayTitle}>PLANTS VS ZOMBIES</div>
                <div className={styles.overlaySub}>
                  Plant Sunflowers for sunlight, block lanes with Wall-nuts, and stop zombies before they reach your house.
                </div>
                <div className={styles.overlayHint}>1–6 / CLICK SEED · CLICK LAWN TO PLANT · X SHOVEL · F 2X SPEED</div>
                <div className={styles.touchHint}>Tap or drag a seed onto the lawn · tap suns to collect</div>
                <div className={styles.overlayActions}>
                  <button className={styles.actionBtn} type="button" onClick={() => startLevel(1, 0)}>START DAY 1</button>
                </div>
              </>
            )}

            {status === 'paused' && (
              <>
                <span className={styles.overlayKicker}>LAWN PAUSED</span>
                <div className={styles.overlayTitle}>TAKE A BREATHER</div>
                <div className={styles.overlayActions}>
                  <button className={styles.actionBtn} type="button" onClick={togglePause}>RESUME</button>
                  <button className={styles.secondaryBtn} type="button" onClick={() => startLevel(1, 0)}>RESTART</button>
                </div>
              </>
            )}

            {status === 'won' && (
              <>
                <span className={styles.overlayKicker}>DAY {level} CLEARED</span>
                <div className={styles.overlayTitle}>LAWN DEFENDED</div>
                <div className={styles.overlaySub}>Score {score} · Best {Math.max(best, score)}</div>
                <div className={styles.overlayActions}>
                  <button className={styles.actionBtn} type="button" onClick={() => startLevel(level + 1, score)}>
                    START DAY {level + 1}
                  </button>
                  <button className={styles.secondaryBtn} type="button" onClick={() => startLevel(1, 0)}>DAY 1</button>
                </div>
              </>
            )}

            {status === 'over' && (
              <>
                <span className={styles.overlayKicker}>BREACH ON DAY {level}</span>
                <div className={styles.overlayTitle}>BRAINS EATEN</div>
                <div className={styles.overlaySub}>Score {score} · Best {Math.max(best, score)}</div>
                <div className={styles.overlayActions}>
                  <button className={styles.actionBtn} type="button" onClick={() => startLevel(level, Math.max(0, score - 200))}>
                    RETRY DAY {level}
                  </button>
                  <button className={styles.secondaryBtn} type="button" onClick={() => startLevel(1, 0)}>DAY 1</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PvZ;
