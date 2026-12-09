import { describe, expect, it } from 'vitest';
import { BlinkDetector, CENTER, GazeSmoother, acceptPoint, classify, headWarning, invert, pointAccuracy, train, trim } from '../src/gaze';
import { normalize } from '../src/settings';

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
}
const MEANS = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]];

/**
 * Amostras simuladas parecidas com as de um celular: o sinal vertical é fraco e o
 * movimento da cabeça soma o mesmo ruído na íris e na direção do MediaPipe
 * (sinais correlacionados).
 */
function sample(k: number, r: () => number, noise = 1): number[] {
  const [h, v] = MEANS[k];
  const headX = 0.03 * noise * r();
  const headY = 0.03 * noise * r();
  return [
    0.5 + 0.06 * h + headX + 0.01 * noise * r(),
    0.02 * v + headY + 0.004 * noise * r(),
    0.3 - 0.01 * v + 0.003 * noise * r(),
    0.6 * h + 10 * headX + 0.08 * noise * r(),
    0.3 * v + 10 * headY + 0.08 * noise * r(),
    headX * 2, headY * 2, 0.5 + headX, 0.5 + headY,
  ];
}

function accuracy(seed: number): number {
  const r = rng(seed);
  const model = train(MEANS.map((_, k) => Array.from({ length: 75 }, () => sample(k, r))));
  let hits = 0;
  for (let t = 0; t < 200; t++) if (classify(model, sample(t % 4, r)) === t % 4) hits++;
  return hits / 200;
}

describe('calibração do olhar', () => {
  it('acerta pelo menos 90% dos cantos com ruído de cabeça', () => {
    for (const seed of [3, 7, 11, 19]) expect(accuracy(seed)).toBeGreaterThanOrEqual(0.9);
  });

  it('reconhece o centro como descanso', () => {
    const r = rng(5);
    const model = train(MEANS.map((_, k) => Array.from({ length: 50 }, () => sample(k, r))));
    expect(classify(model, sample(CENTER, r, 0.1))).toBe(CENTER);
  });

  it('olhar muito fora da tela fica sem alvo', () => {
    const r = rng(5);
    const model = train(MEANS.map((_, k) => Array.from({ length: 50 }, () => sample(k, r))));
    expect(classify(model, [2, 2, 2, 20, 20, 3, 3, 0.9, 0.9])).toBeNull();
  });

  it('recusa calibração sem amostras suficientes', () => {
    expect(() => train([[[1]], [], [], [], []])).toThrow();
  });

  it('o modelo sobrevive a guardar e ler', () => {
    const r = rng(9);
    // Completa até o número de sinais do app (as calibrações de outro tamanho são descartadas).
    const pad = (v: number[]) => [...v, ...Array.from({ length: 11 - v.length }, () => 0.5 + 0.01 * r())];
    const model = train(MEANS.map((_, k) => Array.from({ length: 30 }, () => pad(sample(k, r)))), { x: 0.5, y: 0.5, w: 0.3 });
    const back = normalize(JSON.parse(JSON.stringify({ gazeModel: model }))).gazeModel;
    expect(back).toEqual(model);
  });

  it('calibração antiga, em outro formato, é descartada', () => {
    const old = { centroids: [[1], [2], [3], [4], [5]], scale: [1], maxDist: 3 };
    expect(normalize({ gazeModel: old }).gazeModel).toBeNull();
  });

  it('inverte matrizes', () => {
    const m = [[4, 1, 0], [1, 3, 1], [0, 1, 2]];
    const inv = invert(m);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const v = m[i].reduce((a, x, k) => a + x * inv[k][j], 0);
      expect(v).toBeCloseTo(i === j ? 1 : 0, 9);
    }
  });

  it('descarta amostras de quando a pessoa desviou o olhar', () => {
    const rows = [...Array.from({ length: 20 }, () => [1, 1]), [50, -40], [30, 30]];
    expect(trim(rows).some((r) => r[0] > 10)).toBe(false);
  });
});

describe('posição da cabeça', () => {
  const ref = { x: 0.5, y: 0.5, w: 0.3 };
  it('sem aviso na posição da calibração', () => {
    expect(headWarning(ref, { x: 0.52, y: 0.49, w: 0.31 })).toBe('');
  });
  it('avisa quando o rosto fica longe, perto ou deslocado', () => {
    expect(headWarning(ref, { x: 0.5, y: 0.5, w: 0.2 })).toMatch(/Aproxime/);
    expect(headWarning(ref, { x: 0.5, y: 0.5, w: 0.45 })).toMatch(/Afaste/);
    expect(headWarning(ref, { x: 0.65, y: 0.5, w: 0.3 })).toMatch(/posição/);
  });
});

describe('suavização', () => {
  it('só troca de alvo depois de 180 ms no mesmo canto', () => {
    const s = new GazeSmoother(0.4, 180);
    expect(s.push(1, 0)).toBeNull();
    expect(s.push(1, 100)).toBeNull();
    expect(s.push(1, 200)).toBe(1);
    expect(s.push(2, 230)).toBe(1); // tremida rápida não muda o alvo
    expect(s.push(1, 260)).toBe(1);
    s.push(CENTER, 300);
    expect(s.push(CENTER, 400)).toBe(1);
    expect(s.push(CENTER, 500)).toBeNull();
  });
});

describe('piscada longa', () => {
  it('piscadas normais não acionam em cinco minutos', () => {
    const b = new BlinkDetector(800);
    let fired = 0;
    for (let t = 0; t < 5 * 60_000; t += 33) {
      const closed = t % 4000 < 250;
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

describe('verificação de cada ponto da calibração', () => {
  const r = rng(13);
  const model = train(MEANS.map((_, k) => Array.from({ length: 50 }, () => sample(k, r))));
  it('aceita um ponto bem captado', () => {
    const got = Array.from({ length: 25 }, () => sample(1, r));
    expect(acceptPoint(got, 1, model).ok).toBe(true);
  });
  it('recusa um ponto com poucas amostras (rosto sumiu)', () => {
    expect(acceptPoint([sample(1, r)], 1, model)).toMatchObject({ ok: false, reason: 'poucas' });
  });
  it('recusa um ponto em que a pessoa olhou para outro canto', () => {
    const got = Array.from({ length: 25 }, () => sample(2, r));
    expect(acceptPoint(got, 1, model)).toMatchObject({ ok: false, reason: 'errado' });
  });
  it('na primeira volta, sem modelo, só confere a quantidade', () => {
    const got = Array.from({ length: 25 }, () => sample(2, r));
    expect(acceptPoint(got, 1, null).ok).toBe(true);
  });
  it('mede o acerto de um ponto', () => {
    expect(pointAccuracy(model, Array.from({ length: 20 }, () => sample(3, r)), 3)).toBeGreaterThan(0.9);
  });
});

describe('óculos', () => {
  it('um salto de um quadro (reflexo) quase não mexe no sinal', () => {
    const s = new GazeSmoother(1, 0); // sem média, para ver só a mediana
    let out: number[] = [];
    for (let i = 0; i < 6; i++) out = s.smooth([0.5, 0, 0]);
    out = s.smooth([0.9, 0.3, 0]); // reflexo
    expect(out[0]).toBeCloseTo(0.5, 5);
    expect(out[1]).toBeCloseTo(0, 5);
  });

  it('muitos saltos indicam reflexo', () => {
    const s = new GazeSmoother();
    for (let i = 0; i < 120; i++) s.smooth(i % 3 === 0 ? [0.9, 0.3, 0] : [0.5, 0, 0]);
    expect(s.jitter).toBeGreaterThan(0.25);
    const calm = new GazeSmoother();
    for (let i = 0; i < 120; i++) calm.smooth([0.5 + (i % 2) * 0.001, 0, 0]);
    expect(calm.jitter).toBe(0);
  });
});

import { recalls, tuneBias, train as train2 } from '../src/gaze';

describe('equilíbrio dos cantos', () => {
  // Dados sintéticos: o canto 2 (baixo à esquerda) fica colado no centro, como no iPhone.
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const cloud = (cx: number, cy: number, sd: number, n = 60) => Array.from({ length: n }, () => [cx + rnd() * sd, cy + rnd() * sd, rnd() * 0.01]);
  const samples = [cloud(-1, -1, 1), cloud(1, -1, 1), cloud(-0.35, 0.25, 1.3), cloud(1, 1, 1), cloud(0, 0, 1)];
  it('melhora o pior canto sem derrubar a média', () => {
    const m = train2(samples);
    const before = recalls(m, samples);
    const bias = tuneBias(m, samples);
    const after = recalls({ ...m, bias }, samples);
    const mean = (r: number[]) => r.reduce((a, b) => a + b, 0) / r.length;
    expect(Math.min(...after)).toBeGreaterThanOrEqual(Math.min(...before));
    expect(mean(after) + 0.5 * Math.min(...after)).toBeGreaterThanOrEqual(mean(before) + 0.5 * Math.min(...before));
    expect(bias.every((b) => Math.abs(b) <= 2)).toBe(true);
  });
});
