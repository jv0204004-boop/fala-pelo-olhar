import { describe, expect, it } from 'vitest';
import { BlinkDetector, CENTER, GazeSmoother, classify, train } from '../src/gaze';
import { normalize } from '../src/settings';

// Gera amostras simuladas: cada canto desloca os sinais numa direção, com ruído.
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
}
const MEANS = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]];
function sample(k: number, r: () => number, noise = 0.25): number[] {
  const [h, v] = MEANS[k];
  return [0.5 + 0.1 * h + 0.1 * noise * r(), 0.5 + 0.05 * v + 0.05 * noise * r(), h + noise * r(), v + noise * r(), 0.02 * r(), 0.02 * r(), 0.5, 0.5];
}

describe('calibração do olhar', () => {
  const r = rng(7);
  const model = train(MEANS.map((_, k) => Array.from({ length: 40 }, () => sample(k, r))));

  it('acerta pelo menos 18 de 20 cantos simulados', () => {
    let hits = 0;
    for (let t = 0; t < 20; t++) {
      const k = t % 4;
      if (classify(model, sample(k, r)) === k) hits++;
    }
    expect(hits).toBeGreaterThanOrEqual(18);
  });

  it('reconhece o centro como descanso', () => {
    expect(classify(model, sample(CENTER, r, 0.05))).toBe(CENTER);
  });

  it('olhar muito fora da tela fica sem alvo', () => {
    expect(classify(model, [5, 5, 20, 20, 3, 3, 0.9, 0.9])).toBeNull();
  });

  it('recusa calibração sem amostras suficientes', () => {
    expect(() => train([[[1]], [], [], [], []])).toThrow();
  });

  it('o modelo sobrevive a guardar e ler', () => {
    const back = normalize(JSON.parse(JSON.stringify({ gazeModel: model }))).gazeModel;
    expect(back).toEqual(model);
  });
});

describe('suavização', () => {
  it('só troca de alvo depois de três quadros iguais', () => {
    const s = new GazeSmoother(0.4, 3);
    expect(s.push(1)).toBeNull();
    expect(s.push(1)).toBeNull();
    expect(s.push(1)).toBe(1);
    expect(s.push(2)).toBe(1);
    expect(s.push(CENTER)).toBe(1);
    s.push(CENTER); s.push(CENTER);
    expect(s.push(CENTER)).toBeNull();
  });
});

describe('piscada longa', () => {
  it('piscadas normais não acionam', () => {
    const b = new BlinkDetector(800);
    let fired = 0;
    for (let t = 0; t < 5 * 60_000; t += 33) {
      const closed = t % 4000 < 250; // piscada de 250 ms a cada 4 s
      if (b.update(closed ? 0.9 : 0.05, t).long) fired++;
    }
    expect(fired).toBe(0);
  });

  it('olhos fechados por 0,8 s acionam uma única vez', () => {
    const b = new BlinkDetector(800);
    let fired = 0;
    for (let t = 0; t <= 3000; t += 33) if (b.update(0.9, t).long) fired++;
    expect(fired).toBe(1);
    b.update(0.05, 3100);
    for (let t = 3200; t <= 4100; t += 33) if (b.update(0.9, t).long) fired++;
    expect(fired).toBe(2);
  });
});
