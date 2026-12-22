/**
 * Canvas-2D background effects: the dependency-free twin of the Vanta (WebGL) ones.
 *
 * A theme declares one as `--sd-bg-effect: canvas-<id>`. They need no WebGL and no
 * third-party code, so they work where the Vanta effects degrade (no GPU, blocked
 * WebGL, a lost context), and they cost almost nothing to load: this file is the whole
 * renderer.
 *
 * MIRRORS hugmesh-host-shell's `src/app/background/canvas-effects.ts` function for function. They are
 * one contract (`--sd-bg-effect`), and the same theme must animate the sign-in page and
 * the shell the same way: diff the other copy before editing this one.
 *
 * Everything that DECIDES something is a pure function of its inputs (counts, spawn,
 * advance, the seeded RNG), so it is unit-testable without a canvas; `createCanvasEffect`
 * only owns the loop. Every colour comes from the theme palette, and the drawing keeps
 * its alpha low on purpose: the effect sits behind the page's own text, which the theme
 * has already solved contrast for against the plain background.
 */
import { ThemePalette } from './theme-tokens';

export const CANVAS_EFFECT_IDS = [
  'stars',
  'bubbles',
  'hearts',
  'sparkles',
  'snow',
  'rain',
  'aurora',
  'grid',
] as const;

export type CanvasEffectId = (typeof CANVAS_EFFECT_IDS)[number];

export function isCanvasEffectId(value: unknown): value is CanvasEffectId {
  return typeof value === 'string' && (CANVAS_EFFECT_IDS as readonly string[]).includes(value);
}

/** A small, fast, seedable RNG (mulberry32), so a test can pin exactly what spawns. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Particle {
  x: number;
  y: number;
  /** Pixels per second. */
  vx: number;
  vy: number;
  /** Radius / half-size in CSS px. */
  r: number;
  /** Radians; drives twinkle and sway. */
  phase: number;
  /** Index into the palette colour list. */
  colour: number;
}

/** Particles per effect for a viewport; 0 for the two that are not particle systems. */
export function particleCount(id: CanvasEffectId, width: number, height: number): number {
  const area = Math.max(0, width) * Math.max(0, height);
  const per = (density: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round((area / 1_000_000) * density)));
  switch (id) {
    case 'stars':
      return per(160, 40, 260);
    case 'bubbles':
      return per(26, 10, 60);
    case 'hearts':
      return per(18, 8, 40);
    case 'sparkles':
      return per(40, 14, 90);
    case 'snow':
      return per(110, 40, 220);
    case 'rain':
      return per(120, 40, 240);
    default:
      return 0;
  }
}

/** The palette colours an effect cycles through. */
export function effectColours(palette: ThemePalette): string[] {
  return [palette.primary, palette.secondary, palette.accent, palette.accentSoft].filter(Boolean);
}

export function spawn(
  id: CanvasEffectId,
  rng: () => number,
  width: number,
  height: number,
  colours: number,
  /** True for the first fill: scatter over the whole viewport, not just the entry edge. */
  scatter = true,
): Particle {
  const x = rng() * width;
  const c = Math.floor(rng() * Math.max(1, colours));
  const phase = rng() * Math.PI * 2;
  const base = { x, y: scatter ? rng() * height : 0, vx: 0, vy: 0, r: 1, phase, colour: c };
  switch (id) {
    case 'stars':
      return { ...base, y: rng() * height, vx: 0, vy: 0, r: 0.5 + rng() * 1.6 };
    case 'bubbles':
      return {
        ...base,
        y: scatter ? rng() * height : height + 40,
        vy: -(10 + rng() * 26),
        vx: (rng() - 0.5) * 8,
        r: 6 + rng() * 26,
      };
    case 'hearts':
      return {
        ...base,
        y: scatter ? rng() * height : height + 30,
        vy: -(14 + rng() * 22),
        vx: (rng() - 0.5) * 10,
        r: 7 + rng() * 11,
      };
    case 'sparkles':
      return { ...base, y: rng() * height, r: 3 + rng() * 7 };
    case 'snow':
      return {
        ...base,
        y: scatter ? rng() * height : -10,
        vy: 24 + rng() * 40,
        vx: (rng() - 0.5) * 14,
        r: 1 + rng() * 2.6,
      };
    case 'rain':
      return {
        ...base,
        y: scatter ? rng() * height : -30,
        vy: 420 + rng() * 260,
        vx: -60,
        r: 8 + rng() * 14, // streak length
      };
    default:
      return base;
  }
}

/** Move a particle by `dt` seconds; returns false when it has left and should respawn. */
export function advance(id: CanvasEffectId, p: Particle, dt: number, width: number, height: number): boolean {
  p.phase += dt * (id === 'stars' || id === 'sparkles' ? 1.8 : 0.9);
  if (id === 'stars' || id === 'sparkles') return true;
  const sway = id === 'rain' ? 0 : Math.sin(p.phase) * 10;
  p.x += (p.vx + sway) * dt;
  p.y += p.vy * dt;
  if (p.vy < 0) return p.y > -p.r * 2;
  return p.y < height + p.r * 2 && p.x > -80 && p.x < width + 80;
}

/** Twinkle: 0..1, so a still frame (reduced motion) and a live one share the maths. */
export function twinkle(phase: number): number {
  return 0.5 + 0.5 * Math.sin(phase);
}

export interface CanvasEffectOptions {
  readonly reducedMotion: boolean;
  readonly rng?: () => number;
  readonly raf?: (cb: FrameRequestCallback) => number;
  readonly caf?: (id: number) => void;
  /** Device-pixel-ratio cap: the effect is soft, so more than 1.5 is wasted fill-rate. */
  readonly maxDpr?: number;
}

export interface CanvasEffectHandle {
  stop(): void;
  setPalette(palette: ThemePalette): void;
}

function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.5, y - s * 1.1, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.5, y - s * 1.1, x + s, y - s * 0.4, x, y + s * 0.35);
  ctx.closePath();
}

function sparklePath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const k = s * 0.22;
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x + k, y - k, x + s, y);
  ctx.quadraticCurveTo(x + k, y + k, x, y + s);
  ctx.quadraticCurveTo(x - k, y + k, x - s, y);
  ctx.quadraticCurveTo(x - k, y - k, x, y - s);
  ctx.closePath();
}

function withAlpha(ctx: CanvasRenderingContext2D, alpha: number, fn: () => void): void {
  const before = ctx.globalAlpha;
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  fn();
  ctx.globalAlpha = before;
}

function drawParticle(
  ctx: CanvasRenderingContext2D,
  id: CanvasEffectId,
  p: Particle,
  colours: string[],
): void {
  const colour = colours[p.colour % colours.length] ?? '#ffffff';
  switch (id) {
    case 'stars':
      withAlpha(ctx, 0.25 + 0.6 * twinkle(p.phase), () => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      return;
    case 'bubbles':
      withAlpha(ctx, 0.35, () => {
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha *= 0.25;
        ctx.fillStyle = colour;
        ctx.fill();
      });
      return;
    case 'hearts':
      withAlpha(ctx, 0.5, () => {
        ctx.fillStyle = colour;
        heartPath(ctx, p.x, p.y, p.r);
        ctx.fill();
      });
      return;
    case 'sparkles':
      withAlpha(ctx, 0.2 + 0.7 * twinkle(p.phase), () => {
        ctx.fillStyle = colour;
        sparklePath(ctx, p.x, p.y, p.r * (0.6 + 0.4 * twinkle(p.phase)));
        ctx.fill();
      });
      return;
    case 'snow':
      withAlpha(ctx, 0.7, () => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      return;
    case 'rain':
      withAlpha(ctx, 0.4, () => {
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.vx * 0.03, p.y - p.r);
        ctx.stroke();
      });
      return;
    default:
      return;
  }
}

function drawAurora(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  colours: string[],
): void {
  const bands = Math.min(3, colours.length);
  const step = 10;
  for (let b = 0; b < bands; b++) {
    const base = h * (0.28 + b * 0.13);
    const amp = h * (0.07 + b * 0.02);
    const grad = ctx.createLinearGradient(0, base - amp * 2, 0, base + amp * 3);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.45, colours[b]);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    withAlpha(ctx, 0.2, () => {
      ctx.fillStyle = grad;
      for (let x = 0; x < w; x += step) {
        const y =
          base +
          Math.sin(x * 0.006 + t * 0.35 + b * 1.7) * amp +
          Math.sin(x * 0.013 - t * 0.22 + b) * amp * 0.4;
        ctx.fillRect(x, y - amp * 2, step + 1, amp * 5);
      }
    });
  }
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  colours: string[],
): void {
  const horizon = h * 0.58;
  const colour = colours[0] ?? '#ffffff';
  const sun = ctx.createRadialGradient(w / 2, horizon, 0, w / 2, horizon, h * 0.3);
  sun.addColorStop(0, colours[1] ?? colour);
  sun.addColorStop(1, 'rgba(0,0,0,0)');
  withAlpha(ctx, 0.28, () => {
    ctx.fillStyle = sun;
    ctx.fillRect(0, horizon - h * 0.3, w, h * 0.3);
  });
  withAlpha(ctx, 0.35, () => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = -12; i <= 12; i++) {
      ctx.moveTo(w / 2 + i * 12, horizon);
      ctx.lineTo(w / 2 + i * w * 0.11, h);
    }
    const lines = 12;
    const scroll = (t * 0.25) % 1;
    for (let i = 0; i < lines; i++) {
      const f = (i + scroll) / lines;
      const y = horizon + (h - horizon) * f * f;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  });
}

/**
 * Start `id` on `canvas`. Under reduced motion one still frame is drawn and nothing
 * loops, so the theme still looks like itself.
 */
export function createCanvasEffect(
  id: CanvasEffectId,
  canvas: HTMLCanvasElement,
  initial: ThemePalette,
  options: CanvasEffectOptions,
): CanvasEffectHandle {
  const ctx = canvas.getContext('2d');
  const noop: CanvasEffectHandle = { stop() {}, setPalette() {} };
  if (!ctx) return noop;

  const rng = options.rng ?? Math.random;
  const raf = options.raf ?? ((cb) => requestAnimationFrame(cb));
  const caf = options.caf ?? ((n) => cancelAnimationFrame(n));
  const maxDpr = options.maxDpr ?? 1.5;
  let colours = effectColours(initial);
  let width = 0;
  let height = 0;
  let particles: Particle[] = [];
  let frame = 0;
  let last = 0;
  let clock = rng() * 100;
  let stopped = false;
  let observer: ResizeObserver | null = null;

  const resize = () => {
    const dpr = Math.min(maxDpr, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
    width = Math.max(1, canvas.clientWidth || canvas.width || 1);
    height = Math.max(1, canvas.clientHeight || canvas.height || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const want = particleCount(id, width, height);
    while (particles.length < want) {
      particles.push(spawn(id, rng, width, height, colours.length, true));
    }
    if (particles.length > want) particles = particles.slice(0, want);
  };

  const paint = () => {
    ctx.clearRect(0, 0, width, height);
    if (id === 'aurora') drawAurora(ctx, clock, width, height, colours);
    else if (id === 'grid') drawGrid(ctx, clock, width, height, colours);
    else for (const p of particles) drawParticle(ctx, id, p, colours);
  };

  const tick = (now: number) => {
    if (stopped) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    clock += dt;
    if (typeof document === 'undefined' || !document.hidden) {
      for (let i = 0; i < particles.length; i++) {
        if (!advance(id, particles[i], dt, width, height)) {
          particles[i] = spawn(id, rng, width, height, colours.length, false);
        }
      }
      paint();
    }
    frame = raf(tick);
  };

  resize();
  paint();
  if (typeof ResizeObserver === 'function' && typeof Element !== 'undefined' && canvas instanceof Element) {
    observer = new ResizeObserver(() => {
      resize();
      paint();
    });
    observer.observe(canvas);
  }
  if (!options.reducedMotion) frame = raf(tick);

  return {
    stop() {
      stopped = true;
      if (frame) caf(frame);
      observer?.disconnect();
      ctx.clearRect(0, 0, width, height);
    },
    setPalette(palette: ThemePalette) {
      colours = effectColours(palette);
      paint();
    },
  };
}
