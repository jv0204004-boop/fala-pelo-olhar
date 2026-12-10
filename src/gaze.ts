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

/** Posição da cabeça na imagem, para avisar quando ela sai do lugar da calibração. */
export interface Head { x: number; y: number; w: number }

function eye(lm: Point[], e: typeof EYE_A): { h: number; v: number; open: number; up: number; down: number } {
  const o = lm[e.outer], i = lm[e.inner], c = lm[e.iris], t = lm[e.top], b = lm[e.bottom];
  const dx = i.x - o.x, dy = i.y - o.y;
  const len2 = dx * dx + dy * dy || 1e-6;
  const len = Math.sqrt(len2);
  // Horizontal: projeção da íris no eixo do olho. Vertical: distância da íris
  // até a linha dos cantos, perpendicular ao eixo (não depende da pálpebra).
  const h = ((c.x - o.x) * dx + (c.y - o.y) * dy) / len2;
  const v = ((c.y - o.y) * dx - (c.x - o.x) * dy) / len2;
  const open = Math.hypot(b.x - t.x, b.y - t.y) / len;
  // Distância da íris até cada pálpebra. Olhando para baixo, a pálpebra de cima desce junto
  // e cobre a íris; essas distâncias continuam mudando quando a íris some em parte.
  const up = Math.hypot(c.x - t.x, c.y - t.y) / len;
  const down = Math.hypot(c.x - b.x, c.y - b.y) / len;
  return { h, v, open, up, down };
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

export function headOf(lm: Point[]): Head {
  return {
    x: lm[NOSE].x,
    y: lm[NOSE].y,
    w: Math.abs(lm[RIGHT_CHEEK].x - lm[LEFT_CHEEK].x),
  };
}

/**
 * Vetor de sinais de um quadro: posição da íris nos dois olhos, abertura dos olhos
 * (olhar para baixo fecha um pouco a pálpebra), direção estimada pelo MediaPipe e
 * posição/rotação da cabeça.
 */
export function features(lm: Point[], bs: Record<string, number>, matrix?: number[]): number[] {
  const a = eye(lm, EYE_A);
  const b = eye(lm, EYE_B);
  const g = (k: string) => bs[k] ?? 0;
  const lookH = g('eyeLookOutLeft') + g('eyeLookInRight') - g('eyeLookInLeft') - g('eyeLookOutRight');
  const lookV = g('eyeLookUpLeft') + g('eyeLookUpRight') - g('eyeLookDownLeft') - g('eyeLookDownRight');
  const head = headOf(lm);
  const faceW = head.w || 1e-6;
  const midX = (lm[RIGHT_CHEEK].x + lm[LEFT_CHEEK].x) / 2;
  let yaw = (head.x - midX) / faceW;
  let pitch = 0;
  if (matrix && matrix.length === 16) {
    // Matriz 4x4 em ordem de colunas.
    yaw = Math.atan2(matrix[8], matrix[10]);
    pitch = Math.asin(Math.max(-1, Math.min(1, -matrix[9])));
  }
  // Nariz em relação ao próprio rosto (não à imagem): sentar um pouco mais para o lado,
  // mais perto ou mais longe não muda esses valores; virar a cabeça muda.
  const eyeMidY = (lm[EYE_A.outer].y + lm[EYE_A.inner].y + lm[EYE_B.outer].y + lm[EYE_B.inner].y) / 4;
  return [
    (a.h + (1 - b.h)) / 2, // os cantos do olho B estão espelhados
    (a.v - b.v) / 2,
    (a.open + b.open) / 2,
    lookH,
    lookV,
    yaw,
    pitch,
    (head.x - midX) / faceW,
    (head.y - eyeMidY) / faceW,
    (a.up + b.up) / 2,
    (a.down + b.down) / 2,
  ];
}

/** Quantos sinais tem cada quadro. Calibrações com outro número são descartadas. */
export const FEATURE_DIM = 11;
/** Versão dos sinais: muda quando o significado de algum muda (calibrações antigas são descartadas). */
export const FEATURE_VERSION = 2;
/** Sinais da posição da cabeça (virada e nariz), que mudam quando a pessoa se acomoda de outro jeito. */
export const HEAD_DIMS = [5, 6, 7, 8];

/**
 * Filtro 1 euro (Casiez et al., CHI 2012): suaviza muito com o olhar parado e quase
 * não atrasa num movimento rápido. A velocidade é medida em "larguras entre cantos"
 * por segundo, para valer igual em todos os sinais.
 */
export class OneEuro {
  private x: number[] | null = null;
  private dx: number[] = [];
  private t = 0;
  constructor(public minCutoff = 1.5, public beta = 1, public dCutoff = 1) {}
  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filter(v: number[], now: number, scale?: number[]): number[] {
    if (!this.x || now <= this.t) {
      this.x = [...v]; this.dx = v.map(() => 0); this.t = now;
      return [...v];
    }
    const dt = Math.min(0.5, (now - this.t) / 1000);
    this.t = now;
    const ad = OneEuro.alpha(this.dCutoff, dt);
    this.x = v.map((val, i) => {
      const prev = this.x![i];
      const d = (val - prev) / dt;
      this.dx[i] = this.dx[i] + ad * (d - this.dx[i]);
      const s = scale?.[i] || 1;
      const cutoff = this.minCutoff + this.beta * Math.abs(this.dx[i]) / s;
      return prev + OneEuro.alpha(cutoff, dt) * (val - prev);
    });
    return [...this.x];
  }
  reset(): void { this.x = null; }
}

/** Distância entre o canto mais alto e o mais baixo de cada sinal (escala do filtro). */
export function featureScale(m: Model | null | undefined): number[] | undefined {
  if (!m) return undefined;
  return m.centroids[0].map((_, d) => {
    const vals = m.centroids.map((c) => c[d]);
    return Math.max(...vals) - Math.min(...vals) || 1;
  });
}

export interface Model {
  /** Centro médio de cada classe. */
  centroids: number[][];
  /** Inversa da covariância comum às classes (distância de Mahalanobis). */
  inv: number[][];
  /** Distância máxima aceita; além disso, o olhar fica sem alvo. */
  maxDist: number;
  /** Posição da cabeça durante a calibração. */
  head?: Head;
  /** Nível normal de "pálpebra baixa" olhando para cada classe (olhar para baixo abaixa a pálpebra). */
  blinkBase?: number[];
  /** Ajuste por classe, descontado da distância: puxa a decisão a favor de um canto que o modelo erra. */
  bias?: number[];
  /** Quantas escolhas já ajustaram este modelo durante o uso. */
  adapted?: number;
  /** Acerto por canto (%) no fim da calibração: sup. esq., sup. dir., inf. esq., inf. dir., centro. */
  summary?: number[];
  /** Versão dos sinais (FEATURE_VERSION). */
  fv?: number;
}

/** Mediana simples. */
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const a = [...xs].sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/**
 * Limite para considerar os olhos fechados, olhando para a classe k.
 * Olhando para baixo a pálpebra já desce um pouco: o limite sobe junto, para o canto de baixo
 * não ser confundido com piscada.
 */
export function closeThreshold(m: Model | null | undefined, k: number | null): number {
  const base = m?.blinkBase?.[k ?? CENTER] ?? 0;
  return Math.min(0.85, Math.max(0.5, base + 0.3));
}

function mean(rows: number[][]): number[] {
  const m = new Array(rows[0].length).fill(0);
  for (const r of rows) for (let d = 0; d < m.length; d++) m[d] += r[d] / rows.length;
  return m;
}

/** Inversa por Gauss-Jordan (matrizes pequenas, já regularizadas). */
export function invert(m: number[][]): number[][] {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const pv = a[c][c] || 1e-12;
    for (let j = 0; j < 2 * n; j++) a[c][j] /= pv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c];
      if (f) for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j];
    }
  }
  return a.map((row) => row.slice(n));
}

/** Tira as amostras mais distantes da mediana de cada sinal (olhares fora do ponto). */
export function trim(rows: number[][], keep = 0.8): number[][] {
  if (rows.length < 6) return rows;
  const dim = rows[0].length;
  const med = Array.from({ length: dim }, (_, d) => {
    const s = rows.map((r) => r[d]).sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)];
  });
  const mad = Array.from({ length: dim }, (_, d) => {
    const s = rows.map((r) => Math.abs(r[d] - med[d])).sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)] || 1e-6;
  });
  const score = (r: number[]) => r.reduce((acc, v, d) => acc + ((v - med[d]) / mad[d]) ** 2, 0);
  return [...rows].sort((x, y) => score(x) - score(y)).slice(0, Math.max(5, Math.round(rows.length * keep)));
}

/**
 * Treina a classificação por canto com análise discriminante linear: centro de cada
 * classe e covariância comum, encolhida em direção à diagonal para ficar estável com
 * poucas amostras. Sinais correlacionados (íris e direção do MediaPipe) deixam de
 * contar em dobro, e os que separam melhor os cantos pesam mais.
 */
export function train(samples: number[][][], head?: Head): Model {
  if (samples.length !== N_CLASSES || samples.some((s) => s.length < 5)) {
    throw new Error('Calibração incompleta');
  }
  const clean = samples.map((s) => trim(s));
  const dim = clean[0][0].length;
  const centroids = clean.map(mean);
  const cov = Array.from({ length: dim }, () => new Array(dim).fill(0));
  let n = 0;
  clean.forEach((s, k) => {
    for (const v of s) {
      for (let i = 0; i < dim; i++) {
        const di = v[i] - centroids[k][i];
        for (let j = 0; j < dim; j++) cov[i][j] += di * (v[j] - centroids[k][j]);
      }
      n++;
    }
  });
  // Encolhimento: 70% covariância, 30% diagonal, com piso relativo à distância entre cantos.
  const spread = Array.from({ length: dim }, (_, d) => {
    const vals = centroids.map((c) => c[d]);
    return Math.max(...vals) - Math.min(...vals);
  });
  for (let i = 0; i < dim; i++) {
    for (let j = 0; j < dim; j++) {
      cov[i][j] /= n;
      if (i !== j) cov[i][j] *= 0.7;
    }
    cov[i][i] = Math.max(cov[i][i], (spread[i] * 0.05) ** 2, 1e-8);
  }
  const model: Model = { centroids, inv: invert(cov), maxDist: Infinity, head, fv: FEATURE_VERSION };
  const own: number[] = [];
  clean.forEach((s, k) => s.forEach((v) => own.push(distance(model, v, k))));
  own.sort((a, b) => a - b);
  const p90 = own[Math.floor(own.length * 0.9)] ?? 1;
  model.maxDist = Math.max(4, p90 * 3);
  return model;
}

export function distance(m: Model, v: number[], k: number): number {
  const c = m.centroids[k];
  const d = v.map((x, i) => x - c[i]);
  let s = 0;
  for (let i = 0; i < d.length; i++) {
    let row = 0;
    for (let j = 0; j < d.length; j++) row += m.inv[i][j] * d[j];
    s += d[i] * row;
  }
  return Math.sqrt(Math.max(0, s));
}

/** Classe mais próxima (0 a 3 canto, 4 centro) ou null se o olhar estiver longe de todas. */
export function classify(m: Model, v: number[]): number | null {
  let best = -1, bestS = Infinity, bestD = Infinity;
  for (let k = 0; k < m.centroids.length; k++) {
    const d = distance(m, v, k);
    const s = d - (m.bias?.[k] ?? 0);
    if (s < bestS) { bestS = s; bestD = d; best = k; }
  }
  return bestD <= m.maxDist ? best : null;
}

/** Acerto por classe nas amostras da calibração. */
export function recalls(m: Model, samples: number[][][]): number[] {
  return samples.map((s, k) => (s.length ? s.filter((v) => classify(m, v) === k).length / s.length : 1));
}

/**
 * Equilibra os cantos: procura um ajuste por classe que aumente o acerto do canto mais
 * fraco (quase sempre o de baixo à esquerda) sem estragar os outros.
 * Nota = média dos acertos + metade do pior acerto.
 */
export function tuneBias(m: Model, samples: number[][][]): number[] {
  const bias = new Array(m.centroids.length).fill(0);
  const score = () => {
    const r = recalls({ ...m, bias }, samples);
    return r.reduce((a, b) => a + b, 0) / r.length + 0.5 * Math.min(...r);
  };
  let best = score();
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < bias.length; k++) {
      const start = bias[k];
      let keep = start;
      for (const step of [-1, -0.5, -0.25, 0.25, 0.5, 1]) {
        const b = start + step;
        if (Math.abs(b) > 2) continue;
        bias[k] = b;
        const s = score();
        if (s > best + 1e-9) { best = s; keep = b; }
      }
      bias[k] = keep;
    }
  }
  return bias;
}

/** A cabeça saiu do lugar da calibração? Devolve um aviso ou ''. */
export function headWarning(ref: Head | undefined, now: Head): string {
  if (!ref || !ref.w) return '';
  const dx = (now.x - ref.x) / ref.w;
  const dy = (now.y - ref.y) / ref.w;
  const scale = now.w / ref.w;
  if (scale < 0.8) return 'Aproxime um pouco o celular do rosto.';
  if (scale > 1.25) return 'Afaste um pouco o celular do rosto.';
  if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) return 'Volte o rosto para a posição da calibração.';
  return '';
}

/**
 * Suaviza o sinal e só troca de alvo depois de o olhar ficar no mesmo canto por um tempo.
 * Antes da média, uma mediana dos últimos quadros corta saltos de um quadro só, como os
 * causados por reflexo de luz nas lentes dos óculos.
 */
export class GazeSmoother {
  private ema: number[] | null = null;
  private recent: number[][] = [];
  private spikes: boolean[] = [];
  private candidate: number | null = null;
  private since = 0;
  private stable: number | null = null;

  private euro = new OneEuro();
  /** Escala dos sinais (da calibração) para o filtro 1 euro. */
  scale: number[] | undefined;

  constructor(private alpha = 0.35, private confirmMs = 180, private window = 5) {}

  /** Com o horário do quadro usa o filtro 1 euro; sem ele, a média exponencial fixa. */
  smooth(v: number[], now?: number): number[] {
    this.recent.push(v);
    if (this.recent.length > this.window) this.recent.shift();
    const med = v.map((_, i) => median(this.recent.map((r) => r[i])));
    // Salto: a íris pulou muito em relação à mediana (só conta com janela cheia).
    if (this.recent.length === this.window) {
      const dev = (i: number) => {
        const col = this.recent.map((r) => r[i]);
        const mad = median(col.map((x) => Math.abs(x - med[i])));
        return Math.abs(v[i] - med[i]) > Math.max(6 * mad, 0.02);
      };
      this.spikes.push(dev(0) || dev(1));
      if (this.spikes.length > 90) this.spikes.shift();
    }
    if (now !== undefined) {
      this.ema = this.euro.filter(med, now, this.scale);
      return this.ema;
    }
    this.ema = this.ema ? this.ema.map((e, i) => e + this.alpha * (med[i] - e)) : [...med];
    return this.ema;
  }

  /** Fração recente de quadros com salto (0 a 1). Alta indica reflexo ou imagem ruim. */
  get jitter(): number {
    if (this.spikes.length < 60) return 0;
    return this.spikes.filter(Boolean).length / this.spikes.length;
  }

  /** Recebe a classe bruta do quadro e devolve o canto estável (null = centro ou nenhum). */
  push(cls: number | null, now: number): number | null {
    const target = cls === CENTER ? null : cls;
    if (target !== this.candidate) { this.candidate = target; this.since = now; }
    if (now - this.since >= this.confirmMs) this.stable = this.candidate;
    return this.stable;
  }

  reset(): void {
    this.ema = null; this.recent = []; this.spikes = []; this.candidate = null; this.since = 0; this.stable = null;
    this.euro.reset();
  }
}

/**
 * Compensa a cabeça fora do lugar da calibração (sentou de outro jeito, voltou de outra posição).
 * Cada sinal de cabeça pode andar livre dentro da faixa vista na calibração (com folga);
 * o que passar disso é tratado como mudança de posição e descontado na hora. Assim o olhar
 * volta a funcionar assim que a pessoa olha para a tela, sem precisar achar a posição exata.
 */
export class HeadDrift {
  offset: number[] = [];
  private model: Model | null = null;

  apply(v: number[], m: Model | null | undefined): number[] {
    if (!m) return v;
    if (m !== this.model) { this.model = m; this.offset = []; }
    const out = [...v];
    for (const d of HEAD_DIMS) {
      const vals = m.centroids.map((c) => c[d]);
      const lo0 = Math.min(...vals), hi0 = Math.max(...vals);
      const pad = Math.max((hi0 - lo0) * 0.5, 1e-3);
      const lo = lo0 - pad, hi = hi0 + pad;
      const o = this.offset[d] ?? 0;
      const x = v[d] - o;
      if (x > hi) this.offset[d] = v[d] - hi;
      else if (x < lo) this.offset[d] = v[d] - lo;
      else this.offset[d] = o;
      out[d] = v[d] - this.offset[d];
    }
    return out;
  }

  /** Quanto a cabeça está fora do lugar (maior desconto, em faixas da calibração). */
  get moved(): boolean {
    return this.offset.some((o) => Math.abs(o ?? 0) > 0);
  }

  reset(): void { this.offset = []; this.model = null; }
}

/** Piscada longa: olhos fechados por pelo menos longMs. Dispara uma vez por fechamento. */
export class BlinkDetector {
  closed = false;
  private since = 0;
  private fired = false;
  private openAt = 0.3;

  constructor(public longMs = 800) {}

  reset(): void { this.closed = false; this.fired = false; }

  update(score: number, now: number, closeAt = 0.5): { closed: boolean; progress: number; long: boolean } {
    if (!this.closed && score >= closeAt) {
      this.closed = true; this.since = now; this.fired = false; this.openAt = closeAt - 0.2;
    } else if (this.closed && score <= Math.max(this.openAt, closeAt - 0.2)) {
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

/** Fração das amostras de um ponto que o modelo reconhece como a classe certa. */
export function pointAccuracy(m: Model, samples: number[][], k: number): number {
  if (!samples.length) return 0;
  return samples.filter((v) => classify(m, v) === k).length / samples.length;
}

/** Regra de aceite de um ponto da calibração. */
export function acceptPoint(
  samples: number[][],
  k: number,
  model: Model | null,
  minSamples = 18,
  minAccuracy = 0.6,
): { ok: boolean; reason: 'poucas' | 'errado' | null; accuracy: number | null } {
  if (samples.length < minSamples) return { ok: false, reason: 'poucas', accuracy: null };
  if (!model) return { ok: true, reason: null, accuracy: null };
  const accuracy = pointAccuracy(model, samples, k);
  return accuracy >= minAccuracy ? { ok: true, reason: null, accuracy } : { ok: false, reason: 'errado', accuracy };
}

/**
 * Piscadas de comando (modo piscada): 1 piscada firme escolhe, 2 seguidas apagam ou voltam.
 * - Piscada natural (curta, menos de minMs) é ignorada.
 * - Olhos fechados por mais de maxMs (descanso) são ignorados e zeram a contagem.
 * - Uma piscada firme só vale como "1" depois de gapMs sem uma segunda.
 */
export type BlinkEvent = 'single' | 'double' | null;

export class BlinkGesture {
  closed = false;
  /** Momento em que os olhos começaram a fechar (para saber o que estava em foco). */
  closedAt = 0;
  private count = 0;
  private lastEnd = 0;

  constructor(
    public minMs = 400,
    public maxMs = 2000,
    public gapMs = 900,
  ) {}

  private openAt = 0.3;

  update(score: number, now: number, closeAt = 0.5): { event: BlinkEvent; closed: boolean; progress: number; started: boolean } {
    let started = false;
    if (!this.closed && score >= closeAt) {
      this.closed = true;
      this.closedAt = now;
      this.openAt = closeAt - 0.2;
      started = true;
    } else if (this.closed && score <= Math.max(this.openAt, closeAt - 0.2)) {
      this.closed = false;
      const dur = now - this.closedAt;
      if (dur >= this.minMs && dur <= this.maxMs) {
        this.count++;
        this.lastEnd = now;
        if (this.count >= 2) {
          this.count = 0;
          return { event: 'double', closed: false, progress: 0, started };
        }
      } else if (dur > this.maxMs) {
        this.count = 0;
      }
    }
    if (!this.closed && this.count === 1 && now - this.lastEnd > this.gapMs) {
      this.count = 0;
      return { event: 'single', closed: false, progress: 0, started };
    }
    // Progresso até a piscada ficar "firme" (para mostrar no olho do centro).
    const progress = this.closed ? Math.min(1, (now - this.closedAt) / this.minMs) : 0;
    return { event: null, closed: this.closed, progress, started };
  }

  /** Há uma piscada esperando para ver se vem a segunda. */
  get pending(): boolean {
    return this.count > 0;
  }

  reset(): void {
    this.closed = false; this.count = 0;
  }
}

/**
 * Recalibração durante o uso: move um pouco o centro de um canto na direção do olhar
 * registrado numa escolha que a pessoa não corrigiu. Devolve um modelo novo, ou o mesmo
 * se as amostras parecerem lixo (longe demais de tudo).
 */
export function adaptModel(m: Model, k: number, samples: number[][], rate = 0.08): Model {
  if (samples.length < 3 || k < 0 || k >= m.centroids.length) return m;
  const dim = m.centroids[k].length;
  const avg = Array.from({ length: dim }, (_, d) => median(samples.map((s) => s[d])));
  if (!(distance(m, avg, k) <= m.maxDist)) return m;
  const centroids = m.centroids.map((c, j) => (j === k ? c.map((x, d) => x + rate * (avg[d] - x)) : c));
  return { ...m, centroids, adapted: (m.adapted ?? 0) + 1 };
}
