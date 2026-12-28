import { CATEGORIES, DEFAULT_PHRASES, Phrases } from './model';
import { FEATURE_DIM, FEATURE_VERSION, type Model } from './gaze';
import type { AiModel } from './ai';
import type { ElevenModel } from './eleven';

/**
 * mouse: mouse parado ou toque direto; scan: varredura; gaze: olhar pela câmera;
 * tobii: olhar lido por um rastreador Tobii, que move o cursor do Windows (Mouse Emulation).
 */
export type InputMode = 'mouse' | 'scan' | 'gaze' | 'tobii';
/** quad: quatro cantos; duo: só esquerda e direita. */
export type Layout = 'quad' | 'duo';
/** Como confirmar no modo olhar: dwell = olhar parado enche o botão; blink = piscada firme. */
export type Confirm = 'dwell' | 'blink';

export interface Settings {
  phrases: Phrases;
  voiceURI: string;
  dwellMs: number;
  scanMs: number;
  inputMode: InputMode;
  layout: Layout;
  confirm: Confirm;
  /** false: piscada normal basta; true: precisa fechar os olhos uns 0,4 s. */
  blinkFirm: boolean;
  /** Chave da API da Anthropic colada pelo cuidador (vazia = sem IA). Fica só neste aparelho. */
  aiKey: string;
  aiModel: AiModel;
  /** freq: letras mais usadas primeiro (2 olhadas); abc: grupos em ordem alfabética (3 olhadas). */
  writeLayout: 'freq' | 'abc';
  /** Voz da ElevenLabs: chave (vazia = voz do aparelho), voz e modelo. */
  elKey: string;
  elVoice: string;
  elModel: ElevenModel;
  blinkMs: number;
  /** Usar a piscada longa como escolha (precisa da câmera). */
  blinkSelect: boolean;
  /** Calibração em uso (a do perfil escolhido). */
  gazeModel: Model | null;
  /** A pessoa está de óculos? Cada caso tem a sua calibração. */
  glasses: boolean;
  /** Calibrações por perfil: sem/com óculos, em pé (v) ou deitado (h). */
  gazeModels: Record<string, Model | null>;
  /** Celular deitado (paisagem) no momento. Não é guardado. */
  landscape?: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  phrases: DEFAULT_PHRASES,
  voiceURI: '',
  dwellMs: 1500,
  scanMs: 2000,
  inputMode: 'gaze',
  layout: 'quad',
  confirm: 'blink',
  blinkFirm: false,
  aiKey: '',
  aiModel: 'claude-opus-5-5',
  writeLayout: 'freq',
  elKey: '',
  elVoice: '',
  elModel: 'eleven_flash_v2_5',
  blinkMs: 800,
  blinkSelect: true,
  gazeModel: null,
  glasses: false,
  gazeModels: {},
};

export const KEY = 'olhar.ajustes.v1';

export const LIMITS = {
  dwellMs: { min: 500, max: 5000 },
  scanMs: { min: 700, max: 6000 },
  blinkMs: { min: 400, max: 3000 },
};

const clamp = (n: unknown, min: number, max: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;

/** Junta o que foi salvo com os padrões, descartando valores inválidos. */
export function normalize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const phrases = structuredClone(DEFAULT_PHRASES);
  const rp = (r.phrases && typeof r.phrases === 'object' ? r.phrases : {}) as Record<string, unknown>;
  for (const cat of CATEGORIES) {
    const list = rp[cat];
    if (Array.isArray(list)) {
      for (let i = 0; i < 3; i++) {
        const t = list[i];
        if (typeof t === 'string' && t.trim()) phrases[cat][i] = t.trim();
      }
    }
  }
  return {
    phrases,
    voiceURI: typeof r.voiceURI === 'string' ? r.voiceURI : '',
    dwellMs: clamp(r.dwellMs, LIMITS.dwellMs.min, LIMITS.dwellMs.max, DEFAULT_SETTINGS.dwellMs),
    scanMs: clamp(r.scanMs, LIMITS.scanMs.min, LIMITS.scanMs.max, DEFAULT_SETTINGS.scanMs),
    inputMode: r.inputMode === 'scan' || r.inputMode === 'mouse' || r.inputMode === 'tobii' ? r.inputMode : 'gaze',
    layout: r.layout === 'duo' ? 'duo' : 'quad',
    confirm: r.confirm === 'dwell' ? 'dwell' : 'blink',
    blinkFirm: r.blinkFirm === true,
    aiKey: typeof r.aiKey === 'string' ? r.aiKey.trim() : '',
    aiModel: r.aiModel === 'claude-haiku-5-5' ? 'claude-haiku-5-5' : 'claude-opus-5-5',
    writeLayout: r.writeLayout === 'abc' ? 'abc' : 'freq',
    elKey: typeof r.elKey === 'string' ? r.elKey.trim() : '',
    elVoice: typeof r.elVoice === 'string' ? r.elVoice : '',
    elModel: r.elModel === 'eleven_multilingual_v2' ? 'eleven_multilingual_v2' : 'eleven_flash_v2_5',
    blinkMs: clamp(r.blinkMs, LIMITS.blinkMs.min, LIMITS.blinkMs.max, DEFAULT_SETTINGS.blinkMs),
    blinkSelect: r.blinkSelect !== false,
    ...models(r),
  };
}

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage quando disponível; senão, memória (os ajustes somem ao fechar). */
export function openStore(): { store: Store; persistent: boolean } {
  try {
    const ls = window.localStorage;
    const probe = '__olhar_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { store: ls, persistent: true };
  } catch {
    const mem = new Map<string, string>();
    return {
      store: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) },
      persistent: false,
    };
  }
}

export function loadSettings(store: Store): Settings {
  try {
    const raw = store.getItem(KEY);
    return normalize(raw ? JSON.parse(raw) : {});
  } catch {
    return normalize({});
  }
}

export function saveSettings(store: Store, s: Settings): void {
  try {
    const { landscape: _l, ...keep } = s;
    void _l;
    store.setItem(KEY, JSON.stringify(keep));
  } catch {
    /* sem espaço ou bloqueado: segue só em memória */
  }
}

function validModel(m: unknown): Model | null {
  if (!m || typeof m !== 'object') return null;
  const o = m as Model;
  const okArr = (a: unknown): a is number[] => Array.isArray(a) && a.every((x) => typeof x === 'number' && Number.isFinite(x));
  if (!Array.isArray(o.centroids) || o.centroids.length !== 5 || !o.centroids.every(okArr)) return null;
  const dim = o.centroids[0].length;
  // Calibração feita com outros sinais (versão antiga do app): precisa calibrar de novo.
  if (dim !== FEATURE_DIM || o.fv !== FEATURE_VERSION) return null;
  if (!o.centroids.every((c) => c.length === dim)) return null;
  if (!Array.isArray(o.inv) || o.inv.length !== dim || !o.inv.every((r) => okArr(r) && r.length === dim)) return null;
  const maxDist = typeof o.maxDist === 'number' && o.maxDist > 0 ? o.maxDist : 4;
  const h = o.head;
  const head = h && [h.x, h.y, h.w].every((x) => typeof x === 'number' && Number.isFinite(x)) ? { x: h.x, y: h.y, w: h.w } : undefined;
  const blinkBase = Array.isArray(o.blinkBase) && o.blinkBase.length === 5 && okArr(o.blinkBase) ? o.blinkBase : undefined;
  const bias = Array.isArray(o.bias) && o.bias.length === 5 && okArr(o.bias) ? o.bias : undefined;
  const adapted = typeof o.adapted === 'number' && o.adapted >= 0 ? Math.floor(o.adapted) : undefined;
  const summary = Array.isArray(o.summary) && o.summary.length === 5 && okArr(o.summary) ? o.summary : undefined;
  return { centroids: o.centroids, inv: o.inv, maxDist, head, blinkBase, bias, adapted, summary, fv: FEATURE_VERSION };
}

export function profileKey(glasses: boolean, landscape: boolean): string {
  return (glasses ? 'com' : 'sem') + (landscape ? '-h' : '');
}

/** Calibrações por perfil. A calibração antiga (de antes dos perfis) vira a do perfil atual. */
function models(r: Partial<Record<keyof Settings, unknown>>): Pick<Settings, 'gazeModel' | 'glasses' | 'gazeModels' | 'landscape'> {
  const glasses = r.glasses === true;
  const landscape = r.landscape === true;
  const raw = (r.gazeModels && typeof r.gazeModels === 'object' ? r.gazeModels : {}) as Record<string, unknown>;
  const gazeModels: Record<string, Model | null> = {};
  for (const k of ['sem', 'com', 'sem-h', 'com-h']) gazeModels[k] = validModel(raw[k]);
  const legacy = validModel(r.gazeModel);
  const key = profileKey(glasses, landscape);
  if (legacy && !r.gazeModels) gazeModels[profileKey(glasses, false)] = legacy;
  return { glasses, landscape, gazeModels, gazeModel: gazeModels[key] };
}

/** Troca com/sem óculos ou em pé/deitado, já apontando para a calibração certa. */
export function setProfile(s: Settings, glasses: boolean, landscape = s.landscape === true): Settings {
  return { ...s, glasses, landscape, gazeModel: s.gazeModels[profileKey(glasses, landscape)] ?? null };
}

export const setGlasses = (s: Settings, glasses: boolean): Settings => setProfile(s, glasses);

/** Guarda a calibração nova no perfil atual. */
export function storeModel(s: Settings, model: Model): Settings {
  const gazeModels = { ...s.gazeModels, [profileKey(s.glasses, s.landscape === true)]: model };
  return { ...s, gazeModels, gazeModel: model };
}
