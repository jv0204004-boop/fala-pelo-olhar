import { describe, expect, it } from 'vitest';
import { FEATURE_DIM, OneEuro, adaptModel, features, train } from '../src/gaze';
import { confusionLines, emptyTest, emptyUsage, testLines, usageLines } from '../src/stats';

describe('filtro 1 euro', () => {
  it('olhar parado: tira o tremor', () => {
    const f = new OneEuro();
    let out = [0];
    let maxDev = 0;
    for (let i = 0; i < 90; i++) {
      out = f.filter([0.5 + (i % 2 ? 0.01 : -0.01)], i * 33, [0.2]);
      if (i > 30) maxDev = Math.max(maxDev, Math.abs(out[0] - 0.5));
    }
    expect(maxDev).toBeLessThan(0.006);
  });
  it('olhar muda de canto: chega rápido', () => {
    const f = new OneEuro();
    for (let i = 0; i < 30; i++) f.filter([0.4], i * 33, [0.2]);
    let out = [0];
    for (let i = 30; i < 36; i++) out = f.filter([0.6], i * 33, [0.2]); // 200 ms depois
    expect(out[0]).toBeGreaterThan(0.55);
  });
});

describe('sinais do olho', () => {
  it('tem as distâncias da íris até as pálpebras', () => {
    const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    Object.assign(lm[33], { x: 0.40, y: 0.50 }); Object.assign(lm[133], { x: 0.46, y: 0.50 });
    Object.assign(lm[159], { x: 0.43, y: 0.48 }); Object.assign(lm[145], { x: 0.43, y: 0.52 });
    Object.assign(lm[468], { x: 0.43, y: 0.51 });
    Object.assign(lm[263], { x: 0.60, y: 0.50 }); Object.assign(lm[362], { x: 0.54, y: 0.50 });
    Object.assign(lm[386], { x: 0.57, y: 0.48 }); Object.assign(lm[374], { x: 0.57, y: 0.52 });
    Object.assign(lm[473], { x: 0.57, y: 0.51 });
    const v = features(lm, {});
    expect(v.length).toBe(FEATURE_DIM);
    // íris mais perto da pálpebra de baixo: up > down
    expect(v[9]).toBeGreaterThan(v[10]);
  });
});

describe('recalibração com o uso', () => {
  let seed = 3;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const cls = (cx: number, cy: number) => Array.from({ length: 40 }, () => [cx + 0.2 * r(), cy + 0.2 * r()]);
  const m = train([cls(-1, -1), cls(1, -1), cls(-1, 1), cls(1, 1), cls(0, 0)]);
  it('move o canto um pouco na direção das escolhas', () => {
    const before = m.centroids[2][1];
    const m2 = adaptModel(m, 2, [[-1, 0.8], [-1, 0.82], [-1, 0.78]]);
    expect(m2.centroids[2][1]).toBeLessThan(before);
    expect(m2.centroids[2][1]).toBeGreaterThan(0.8);
    expect(m2.adapted).toBe(1);
    expect(m2.centroids[0]).toEqual(m.centroids[0]);
  });
  it('ignora amostras absurdas ou poucas', () => {
    expect(adaptModel(m, 2, [[50, 50], [50, 50], [50, 50]])).toBe(m);
    expect(adaptModel(m, 2, [[-1, 1]])).toBe(m);
  });
});

describe('relatório de precisão', () => {
  it('linhas por canto', () => {
    const t = emptyTest();
    t.total = [5, 5, 5, 5]; t.hits = [5, 4, 2, 5];
    t.confusion[2] = [0, 0, 2, 0, 3];
    expect(testLines(t)[2]).toBe('inf. esq.: 2/5 (40%)');
    expect(confusionLines(t)).toEqual(['inf. esq. → nenhum 3']);
    const u = emptyUsage(); u.chosen = [10, 0, 4, 0]; u.corrected = [1, 0, 2, 0];
    expect(usageLines(u)[2]).toBe('inf. esq.: 4 escolhas, 2 corrigidas (50%)');
  });
});

