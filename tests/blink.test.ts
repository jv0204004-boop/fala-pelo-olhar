import { describe, expect, it } from 'vitest';
import { BlinkGesture } from '../src/gaze';
import { initialState, reduce } from '../src/model';

/** Simula quadros a cada 33 ms: aberto, fechado por closedMs, aberto até endAt. */
function run(g: BlinkGesture, blinks: [number, number][], endAt: number) {
  const events: { t: number; e: string }[] = [];
  for (let t = 0; t <= endAt; t += 33) {
    const closed = blinks.some(([a, d]) => t >= a && t < a + d);
    const r = g.update(closed ? 0.9 : 0.05, t);
    if (r.event) events.push({ t, e: r.event });
  }
  return events;
}

describe('BlinkGesture', () => {
  it('ignora piscadas naturais (curtas)', () => {
    expect(run(new BlinkGesture(), [[100, 150], [1000, 200], [2000, 250]], 4000)).toEqual([]);
  });
  it('uma piscada firme vira escolha depois da pausa', () => {
    const ev = run(new BlinkGesture(), [[100, 600]], 3000);
    expect(ev.map((e) => e.e)).toEqual(['single']);
    expect(ev[0].t).toBeGreaterThan(700 + 900 - 40);
  });
  it('duas piscadas firmes seguidas viram correção, sem escolha', () => {
    expect(run(new BlinkGesture(), [[100, 550], [1000, 550]], 4000).map((e) => e.e)).toEqual(['double']);
  });
  it('olhos fechados para descansar não contam', () => {
    expect(run(new BlinkGesture(), [[100, 5000]], 8000)).toEqual([]);
  });
  it('piscada natural entre firmes não atrapalha', () => {
    expect(run(new BlinkGesture(), [[100, 600], [900, 120]], 3000).map((e) => e.e)).toEqual(['single']);
  });
});

describe('undo (duas piscadas)', () => {
  it('na escrita apaga a última letra', () => {
    const s = { ...initialState(), screen: { name: 'write' as const }, text: 'OI' };
    expect(reduce(s, { type: 'undo' }).state.text).toBe('O');
  });
  it('volta uma tela', () => {
    const at = (screen: any) => reduce({ ...initialState(), screen }, { type: 'undo' }).state.screen;
    expect(at({ name: 'trio', group: 1, trio: 2 })).toEqual({ name: 'group', group: 1 });
    expect(at({ name: 'group', group: 1 })).toEqual({ name: 'write' });
    expect(at({ name: 'menu' })).toEqual({ name: 'write' });
    expect(at({ name: 'category', cat: 'conversa' })).toEqual({ name: 'home' });
    expect(at({ name: 'yesno' })).toEqual({ name: 'extras' });
    expect(at({ name: 'extras' })).toEqual({ name: 'home' });
  });
  it('no chamado, para o alarme', () => {
    const r = reduce({ ...initialState(), screen: { name: 'call' } }, { type: 'undo' });
    expect(r.state.screen).toEqual({ name: 'home' });
    expect(r.effects).toEqual([{ type: 'alarmStop' }]);
  });
});

describe('BlinkGesture com piscada normal', () => {
  it('piscada normal e curta escolhe', () => {
    expect(run(new BlinkGesture(0, 2000, 650), [[100, 150]], 2000).map((e) => e.e)).toEqual(['single']);
  });
  it('duas piscadas normais seguidas corrigem', () => {
    expect(run(new BlinkGesture(0, 2000, 650), [[100, 150], [500, 150]], 2000).map((e) => e.e)).toEqual(['double']);
  });
  it('descanso de olhos fechados continua sem contar', () => {
    expect(run(new BlinkGesture(0, 2000, 650), [[100, 4000]], 6000)).toEqual([]);
  });
});

import { BlinkDetector, closeThreshold } from '../src/gaze';

describe('limite de piscada conforme o olhar', () => {
  const model = { centroids: [], inv: [], maxDist: 4, blinkBase: [0.1, 0.1, 0.5, 0.45, 0.1] } as any;
  it('sobe para os cantos de baixo', () => {
    expect(closeThreshold(model, 4)).toBe(0.5);
    expect(closeThreshold(model, 2)).toBeCloseTo(0.8);
    expect(closeThreshold(null, 2)).toBe(0.5);
  });
  it('olhar para baixo (pálpebra a 0,55) não é olho fechado', () => {
    const d = new BlinkDetector();
    expect(d.update(0.55, 0, closeThreshold(model, 2)).closed).toBe(false);
    expect(d.update(0.95, 33, closeThreshold(model, 2)).closed).toBe(true);
    expect(d.update(0.55, 200, closeThreshold(model, 2)).closed).toBe(false);
  });
  it('se o limite sobe com os olhos já "fechados", eles abrem', () => {
    const d = new BlinkDetector();
    expect(d.update(0.55, 0, 0.5).closed).toBe(true);
    expect(d.update(0.55, 33, 0.85).closed).toBe(false);
  });
});
