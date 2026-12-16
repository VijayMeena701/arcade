export type SpriteKey =
  | 'sunflower'
  | 'peashooter'
  | 'wallnut'
  | 'wallnut_cracked1'
  | 'wallnut_cracked2'
  | 'snowpea'
  | 'cherrybomb'
  | 'repeater'
  | 'zombie_basic'
  | 'zombie_vaulter'
  | 'zombie_football'
  | 'armor_cone'
  | 'armor_bucket'
  | 'armor_football'
  | 'lawnmower'
  | 'sun'
  | 'shovel';

export type SpriteVariant = 'normal' | 'flash' | 'chill';

const SPRITE_KEYS: SpriteKey[] = [
  'sunflower',
  'peashooter',
  'wallnut',
  'wallnut_cracked1',
  'wallnut_cracked2',
  'snowpea',
  'cherrybomb',
  'repeater',
  'zombie_basic',
  'zombie_vaulter',
  'zombie_football',
  'armor_cone',
  'armor_bucket',
  'armor_football',
  'lawnmower',
  'sun',
  'shovel',
];

const TINT_KEYS = new Set<SpriteKey>([
  'zombie_basic',
  'zombie_vaulter',
  'zombie_football',
  'armor_cone',
  'armor_bucket',
  'armor_football',
]);

const BAKE_SIZE = 192;

const bakeTinted = (src: HTMLCanvasElement, color: string, alpha: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = BAKE_SIZE;
  c.height = BAKE_SIZE;
  const g = c.getContext('2d');
  if (!g) return c;
  g.drawImage(src, 0, 0, BAKE_SIZE, BAKE_SIZE);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fillRect(0, 0, BAKE_SIZE, BAKE_SIZE);
  return c;
};

export interface SpriteBank {
  get: (key: SpriteKey, variant?: SpriteVariant) => HTMLCanvasElement | null;
}

export const createSpriteBank = (): { bank: SpriteBank; cancel: () => void } => {
  const cache = new Map<string, HTMLCanvasElement>();
  let cancelled = false;

  for (const key of SPRITE_KEYS) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      const base = document.createElement('canvas');
      base.width = BAKE_SIZE;
      base.height = BAKE_SIZE;
      const g = base.getContext('2d');
      if (!g) return;
      g.drawImage(img, 0, 0, BAKE_SIZE, BAKE_SIZE);
      cache.set(`${key}:normal`, base);
      if (TINT_KEYS.has(key)) {
        cache.set(`${key}:flash`, bakeTinted(base, '#ffffff', 0.92));
        cache.set(`${key}:chill`, bakeTinted(base, '#38bdf8', 0.45));
      }
    };
    img.src = `/sprites/pvz/${key}.svg`;
  }

  return {
    bank: {
      get: (key, variant = 'normal') =>
        cache.get(`${key}:${variant}`) ?? cache.get(`${key}:normal`) ?? null,
    },
    cancel: () => {
      cancelled = true;
    },
  };
};

/** Pre-bakes a lush textured grass tile (even or odd checkerboard) for crisp 60fps blitting. */
export const createGrassTile = (even: boolean): HTMLCanvasElement => {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;

  const grad = g.createLinearGradient(0, 0, 0, size);
  if (even) {
    grad.addColorStop(0, '#368a48');
    grad.addColorStop(1, '#2b753b');
  } else {
    grad.addColorStop(0, '#2c773d');
    grad.addColorStop(1, '#226130');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);

  // Subtle top bevel & bottom shade
  g.fillStyle = 'rgba(255, 255, 220, 0.08)';
  g.fillRect(0, 0, size, 3);
  g.fillStyle = 'rgba(0, 20, 8, 0.1)';
  g.fillRect(0, size - 3, size, 3);

  // Deterministic grass blade clusters & clover specks
  const seed = even ? 17 : 53;
  for (let i = 0; i < 16; i++) {
    const px = ((i * 47 + seed * 13) % (size - 20)) + 10;
    const py = ((i * 71 + seed * 29) % (size - 20)) + 12;
    g.strokeStyle = i % 2 === 0 ? 'rgba(134, 239, 172, 0.22)' : 'rgba(14, 52, 24, 0.28)';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(px - 3, py - 7);
    g.moveTo(px + 4, py + 1);
    g.lineTo(px + 7, py - 6);
    g.stroke();
  }

  return c;
};
