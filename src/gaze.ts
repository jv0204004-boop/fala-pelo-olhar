// Leitura do olhar: extração de sinais, calibração por canto e piscada longa.
// Puro: não depende do MediaPipe nem do DOM, para poder ser testado.

export interface Point { x: number; y: number; z?: number }
export interface Category { categoryName: string; score: number }

/** Classes da calibração: 0 a 3 são os cantos, 4 é o centro (descanso). */
export const CENTER = 4;
export const N_CLASSES = 5;

// Índices de pontos do MediaPipe Face Mesh (com íris).
const EYE_A = { outer: 33, inner: 133, top: 159, bottom: 145, iris: 468 };
const EYE_B = { outer: 263, inner: 362, top: 386, bottom: 374, iris: 473 };
const NOSE = 1;
const LEFT_CHEEK = 234;
const RIGHT_CHEEK = 454;

function irisRatio(lm: Point[], e: typeof EYE_A): [number, number] {
  const o = lm[e.outer], i = lm[e.inner], c = lm[e.iris], t = lm[e.top], b = lm[e.bottom];
  const dx = i.x - o.x, dy = i.y - o.y;
  const len2 = dx * dx + dy * dy || 1e-6;
  const h = ((c.x - o.x) * dx + (c.y - o.y) * dy) / len2;
  const span = b.y - t.y;
  const v = Math.abs(span) < 1e-6 ? 0.5 : (c.y - t.y) / span;
  return [h, v];
}

export function blendshapeMap(cats: Category[] | undefined): Record<string, number> {
  const m: Record<string, number> = {};
  for (const c of cats ?? []) m[c.categoryName] = c.score;
  return m;
}

/** Valor de piscada: o menor dos dois olhos, para não confundir com piscar um olho só. */
export function blinkScore(bs: Record<string, number>): number {
  return Math.min(bs.eyeBlinkLeft ?? 0, bs.eyeBlinkRight ?? 0);
}

/**
 * Vetor de sinais de um quadro: posição da íris nos dois olhos, direção do olhar
 * estimada pelo MediaPipe e posição/rotação da cabeça.
 */
export function features(lm: Point[], bs: Record<string, number>, matrix?: number[]): number[] {
  const [ha, va] = irisRatio(lm, EYE_A);
  const [hb, vb] = irisRatio(lm, EYE_B);
  const g = (k: string) => bs[k] ?? 0;
  const lookH = g('eyeLookOutLeft') + g('eyeLookInRight') - g('eyeLookInLeft') - g('eyeLookOutRight');
  const lookV = g('eyeLookUpLeft') + g('eyeLookUpRight') - g('eyeLookDownLeft') - g('eyeLookDownRight');
  const faceW = Math.abs(lm[RIGHT_CHEEK].x - lm[LEFT_CHEEK].x) || 1e-6;
  const nose = lm[NOSE];
  const midX = (lm[RIGHT_CHEEK].x + lm[LEFT_CHEEK].x) / 2;
  let yaw = (nose.x - midX) / faceW;
  let pitch = 0;
  if (matrix && matrix.length === 16) {
    // Matriz 4x4 em ordem de colunas.
    yaw = Math.atan2(matrix[8], matrix[10]);
    pitch = Math.asin(Math.max(-1, Math.min(1, -matrix[9])));
  }
  return [(ha + hb) / 2, (va + vb) / 2, lookH, lookV, yaw, pitch, nose.x, nose.y];
}

export interface Model {
  centroids: number[][];
  scale: number[];
  /** Distância máxima aceita; além disso, o olhar fica sem alvo. */
  maxDist: number;
}

/**
 * Treina a classificação por canto: centro médio de cada classe e escala de cada
 * sinal pela variação dentro das classes. Sinais que mudam muito entre os cantos e
 * pouco quando a pessoa olha para o mesmo ponto pesam mais.
 */
export function train(samples: number[][][]): Model {
  if (samples.length !== N_CLASSES || samples.some((s) => s.length < 3)) {
    throw new Error('Calibração incompleta');
  }
  const dim = samples[0][0].length;
  const centroids = samples.map((s) => {
    const c = new Array(dim).fill(0);
    for (const v of s) for (let d = 0; d < dim; d++) c[d] += v[d] / s.length;
    return c;
  });
  const variance = new Array(dim).fill(0);
  let n = 0;
  samples.forEach((s, k) => {
    for (const v of s) {
      for (let d = 0; d < dim; d++) variance[d] += (v[d] - centroids[k][d]) ** 2;
      n++;
    }
  });
  // Piso relativo evita que um sinal quase parado domine a distância.
  const spread = centroids[0].map((_, d) => {
    const vals = centroids.map((c) => c[d]);
    return Math.max(...vals) - Math.min(...vals);
  });
  const scale = variance.map((v, d) => Math.max(Math.sqrt(v / n), spread[d] * 0.08, 1e-4));
  const model: Model = { centroids, scale, maxDist: Infinity };
  // Distância típica das amostras ao próprio centro, para rejeitar olhares fora da tela.
  const own: number[] = [];
  samples.forEach((s, k) => s.forEach((v) => own.push(dist(model, v, k))));
  own.sort((a, b) => a - b);
  const p90 = own[Math.floor(own.length * 0.9)] ?? 1;
  model.maxDist = Math.max(3, p90 * 2.5);
  return model;
}

function dist(m: Model, v: number[], k: number): number {
  let s = 0;
  for (let d = 0; d < v.length; d++) s += ((v[d] - m.centroids[k][d]) / m.scale[d]) ** 2;
  return Math.sqrt(s);
}

/** Classe mais próxima (0 a 3 canto, 4 centro) ou null se o olhar estiver longe de todas. */
export function classify(m: Model, v: number[]): number | null {
  let best = -1, bestD = Infinity;
  for (let k = 0; k < m.centroids.length; k++) {
    const d = dist(m, v, k);
    if (d < bestD) { bestD = d; best = k; }
  }
  return bestD <= m.maxDist ? best : null;
}

/** Suaviza o sinal e só troca de alvo depois de alguns quadros seguidos. */
export class GazeSmoother {
  private ema: number[] | null = null;
  private candidate: number | null = null;
  private count = 0;
  private stable: number | null = null;

  constructor(private alpha = 0.4, private confirmFrames = 3) {}

  smooth(v: number[]): number[] {
    this.ema = this.ema ? this.ema.map((e, i) => e + this.alpha * (v[i] - e)) : [...v];
    return this.ema;
  }

  /** Recebe a classe bruta do quadro e devolve o canto estável (null = centro ou nenhum). */
  push(cls: number | null): number | null {
    const target = cls === CENTER ? null : cls;
    if (target === this.candidate) this.count++;
    else { this.candidate = target; this.count = 1; }
    if (this.count >= this.confirmFrames) this.stable = this.candidate;
    return this.stable;
  }

  reset(): void {
    this.ema = null; this.candidate = null; this.count = 0; this.stable = null;
  }
}

/** Piscada longa: olhos fechados por pelo menos longMs. Dispara uma vez por fechamento. */
export class BlinkDetector {
  closed = false;
  private since = 0;
  private fired = false;

  constructor(public longMs = 800, private closeAt = 0.5, private openAt = 0.3) {}

  update(score: number, now: number): { closed: boolean; progress: number; long: boolean } {
    if (!this.closed && score >= this.closeAt) {
      this.closed = true; this.since = now; this.fired = false;
    } else if (this.closed && score <= this.openAt) {
      this.closed = false;
    }
    if (!this.closed) return { closed: false, progress: 0, long: false };
    const progress = Math.min(1, (now - this.since) / this.longMs);
    if (progress >= 1 && !this.fired) {
      this.fired = true;
      return { closed: true, progress: 1, long: true };
    }
    return { closed: true, progress: this.fired ? 0 : progress, long: false };
  }
}
