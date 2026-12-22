import {
  CANVAS_EFFECT_IDS,
  CanvasEffectId,
  advance,
  createCanvasEffect,
  effectColours,
  isCanvasEffectId,
  mulberry32,
  particleCount,
  spawn,
  twinkle,
} from './canvas-effects';
import { isCanvasThemeEffect, parseThemeBackgroundEffect } from './background.types';
import { FALLBACK_PALETTE } from './theme-tokens';

/** A 2D context that records which drawing calls were made and accepts the rest. */
function fakeContext(): { ctx: CanvasRenderingContext2D; calls: string[] } {
  const calls: string[] = [];
  const grad = { addColorStop: () => undefined };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => grad;
      return (...args: unknown[]) => {
        calls.push(prop);
        return args;
      };
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function fakeCanvas(ctx: CanvasRenderingContext2D): HTMLCanvasElement {
  return {
    clientWidth: 800,
    clientHeight: 600,
    width: 0,
    height: 0,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
}

describe('canvas effects: the declaration', () => {
  it('every id parses from canvas-<id> and is recognised as a canvas effect', () => {
    for (const id of CANVAS_EFFECT_IDS) {
      const parsed = parseThemeBackgroundEffect(`canvas-${id}`);
      expect(parsed).toBe(`canvas-${id}`);
      expect(isCanvasThemeEffect(parsed)).toBeTrue();
    }
  });

  it('is tolerant of case, whitespace and quotes like the other declarations', () => {
    expect(parseThemeBackgroundEffect(' "Canvas-Hearts" ')).toBe('canvas-hearts');
  });

  it('degrades an effect this build has never heard of to the gradient (forward compatibility)', () => {
    expect(parseThemeBackgroundEffect('canvas-fireworks')).toBe('gradient');
    expect(isCanvasThemeEffect(parseThemeBackgroundEffect('canvas-fireworks'))).toBeFalse();
    expect(isCanvasEffectId('fireworks')).toBeFalse();
  });

  it('leaves the existing declarations alone', () => {
    expect(parseThemeBackgroundEffect('vanta-fog')).toBe('fog');
    expect(parseThemeBackgroundEffect('none')).toBe('gradient'); // login-ui collapses none into gradient
    expect(parseThemeBackgroundEffect('')).toBeNull();
  });
});

describe('canvas effects: the model', () => {
  it('scales the particle count with the viewport inside a floor and a ceiling', () => {
    for (const id of CANVAS_EFFECT_IDS.filter((i) => i !== 'aurora' && i !== 'grid')) {
      const small = particleCount(id, 320, 240);
      const huge = particleCount(id, 8000, 6000);
      expect(small).toBeGreaterThan(0);
      expect(huge).toBeGreaterThanOrEqual(small);
      expect(huge).toBeLessThanOrEqual(260);
    }
    expect(particleCount('aurora', 800, 600)).toBe(0);
    expect(particleCount('grid', 800, 600)).toBe(0);
  });

  it('is deterministic for a seed, so a test can pin what spawns', () => {
    const a = spawn('hearts', mulberry32(7), 800, 600, 4);
    const b = spawn('hearts', mulberry32(7), 800, 600, 4);
    expect(a).toEqual(b);
  });

  it('spawns every particle inside the viewport on the first fill and at an entry edge afterwards', () => {
    const rng = mulberry32(3);
    for (const id of ['bubbles', 'hearts', 'snow', 'rain'] as CanvasEffectId[]) {
      const first = spawn(id, rng, 800, 600, 4, true);
      expect(first.x).toBeGreaterThanOrEqual(0);
      expect(first.x).toBeLessThanOrEqual(800);
      expect(first.y).toBeGreaterThanOrEqual(0);
      expect(first.y).toBeLessThanOrEqual(600);
      const later = spawn(id, rng, 800, 600, 4, false);
      expect(later.y < 0 || later.y > 600).toBeTrue();
    }
  });

  it('rises bubbles and hearts, drops snow and rain, and reports when one has left', () => {
    const rng = mulberry32(11);
    const bubble = spawn('bubbles', rng, 800, 600, 4);
    const y0 = bubble.y;
    advance('bubbles', bubble, 0.5, 800, 600);
    expect(bubble.y).toBeLessThan(y0);
    const flake = spawn('snow', rng, 800, 600, 4);
    const f0 = flake.y;
    advance('snow', flake, 0.5, 800, 600);
    expect(flake.y).toBeGreaterThan(f0);
    flake.y = 5000;
    expect(advance('snow', flake, 0.1, 800, 600)).toBeFalse();
    bubble.y = -500;
    expect(advance('bubbles', bubble, 0.1, 800, 600)).toBeFalse();
  });

  it('never moves stars or sparkles, only twinkles them', () => {
    const star = spawn('stars', mulberry32(5), 800, 600, 4);
    const { x, y } = star;
    expect(advance('stars', star, 1, 800, 600)).toBeTrue();
    expect(star.x).toBe(x);
    expect(star.y).toBe(y);
    expect(twinkle(0)).toBe(0.5);
    expect(twinkle(Math.PI / 2)).toBe(1);
  });

  it('takes its colours from the theme palette', () => {
    const colours = effectColours({
      ...FALLBACK_PALETTE,
      primary: '#111111',
      secondary: '#222222',
      accent: '#333333',
      accentSoft: '#444444',
    });
    expect(colours).toEqual(['#111111', '#222222', '#333333', '#444444']);
  });
});

describe('canvas effects: the loop', () => {
  it('draws every effect without throwing, and a frame paints something', () => {
    for (const id of CANVAS_EFFECT_IDS) {
      const { ctx, calls } = fakeContext();
      const handle = createCanvasEffect(id, fakeCanvas(ctx), FALLBACK_PALETTE, {
        reducedMotion: true,
        rng: mulberry32(1),
      });
      expect(calls.length).withContext(id).toBeGreaterThan(0);
      handle.stop();
    }
  });

  it('under reduced motion draws one still frame and never schedules another', () => {
    const { ctx } = fakeContext();
    const raf = jasmine.createSpy('raf').and.returnValue(1);
    createCanvasEffect('stars', fakeCanvas(ctx), FALLBACK_PALETTE, {
      reducedMotion: true,
      rng: mulberry32(1),
      raf,
    });
    expect(raf).not.toHaveBeenCalled();
  });

  it('animates otherwise, and stop() cancels the pending frame', () => {
    const { ctx } = fakeContext();
    const raf = jasmine.createSpy('raf').and.returnValue(42);
    const caf = jasmine.createSpy('caf');
    const handle = createCanvasEffect('snow', fakeCanvas(ctx), FALLBACK_PALETTE, {
      reducedMotion: false,
      rng: mulberry32(1),
      raf,
      caf,
    });
    expect(raf).toHaveBeenCalledTimes(1);
    handle.stop();
    expect(caf).toHaveBeenCalledWith(42);
  });

  it('survives a canvas with no 2D context', () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
    const handle = createCanvasEffect('stars', canvas, FALLBACK_PALETTE, { reducedMotion: false });
    expect(() => handle.stop()).not.toThrow();
    expect(() => handle.setPalette(FALLBACK_PALETTE)).not.toThrow();
  });
});
