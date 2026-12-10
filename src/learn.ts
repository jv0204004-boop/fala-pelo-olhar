// Frases e palavras que a pessoa mais usa. Fica só neste celular.
// As telas com cantos fixos não mudam: o que aprende aparece em "Mais usadas" (Escrever > Menu,
// com o texto vazio), na palavra do canto e nas sugestões da escrita.
// "Mais usadas" muda devagar: cada frase fica no seu canto enquanto continuar entre as 3 mais usadas.
import type { Store } from './settings';
import { plain } from './words';

export interface Learned {
  /** Frases ditas (prontas e escritas), em maiúsculas, com quantas vezes. */
  phrases: Record<string, number>;
  /** Frases que vieram da escrita (só essas vão para "Mais usadas"). */
  written: Record<string, true>;
  /** Palavras escritas (3 letras ou mais), com quantas vezes. */
  words: Record<string, number>;
  /** Os 3 cantos de "Mais usadas" (vazio = livre). */
  slots: string[];
}

/** Vezes que uma frase escrita precisa ser dita para entrar em "Mais usadas". */
export const MIN_USES = 2;
const KEY = 'olhar.frases.v1';
const MAX_ENTRIES = 300;

export const emptyLearned = (): Learned => ({ phrases: {}, written: {}, words: {}, slots: [] });

const norm = (t: string) => t.trim().replace(/\s+/g, ' ').toUpperCase();

export function loadLearned(store: Store): Learned {
  try {
    const raw = JSON.parse(store.getItem(KEY) ?? 'null') as Partial<Learned> | null;
    if (!raw || typeof raw !== 'object') return emptyLearned();
    return {
      phrases: { ...(raw.phrases ?? {}) },
      written: { ...(raw.written ?? {}) },
      words: { ...(raw.words ?? {}) },
      slots: Array.isArray(raw.slots) ? raw.slots.filter((s) => typeof s === 'string').slice(0, 3) : [],
    };
  } catch {
    return emptyLearned();
  }
}

export function saveLearned(store: Store, l: Learned): void {
  try { store.setItem(KEY, JSON.stringify(l)); } catch { /* sem espaço: segue sem aprender */ }
}

/** Mantém só as entradas mais usadas, para não crescer sem fim. */
function prune(rec: Record<string, number>): Record<string, number> {
  const keys = Object.keys(rec);
  if (keys.length <= MAX_ENTRIES) return rec;
  const keep = keys.sort((a, b) => rec[b] - rec[a]).slice(0, MAX_ENTRIES);
  return Object.fromEntries(keep.map((k) => [k, rec[k]]));
}

/** Frases escritas mais usadas, da mais para a menos usada. */
export function topWritten(l: Learned, n = 3): string[] {
  return Object.keys(l.written)
    .filter((t) => (l.phrases[t] ?? 0) >= MIN_USES)
    .sort((a, b) => l.phrases[b] - l.phrases[a] || a.localeCompare(b))
    .slice(0, n);
}

/**
 * Atualiza os 3 cantos sem embaralhar: quem continua entre as 3 mais usadas fica no mesmo
 * canto; uma frase nova só ocupa o canto de quem saiu.
 */
export function updateSlots(l: Learned): string[] {
  const top = topWritten(l, 3);
  const slots = l.slots.map((s) => (top.includes(s) ? s : ''));
  for (const t of top) {
    if (slots.includes(t)) continue;
    const free = slots.indexOf('');
    if (free >= 0) slots[free] = t;
    else if (slots.length < 3) slots.push(t);
  }
  while (slots.length && !slots[slots.length - 1]) slots.pop();
  return slots;
}

/** Conta uma frase dita. `written` = veio da escrita (conta também as palavras). */
export function learn(l: Learned, text: string, written: boolean): Learned {
  const t = norm(text);
  if (!t) return l;
  const phrases = prune({ ...l.phrases, [t]: (l.phrases[t] ?? 0) + 1 });
  let words = l.words;
  let w = l.written;
  if (written) {
    w = { ...l.written, [t]: true as const };
    words = { ...l.words };
    for (const word of t.split(' ')) {
      const clean = word.replace(/[^\p{L}]/gu, '');
      if (clean.length >= 3) words[clean] = (words[clean] ?? 0) + 1;
    }
    words = prune(words);
  }
  w = Object.fromEntries(Object.keys(w).filter((k) => k in phrases).map((k) => [k, true as const]));
  const next = { phrases, written: w, words, slots: l.slots };
  return { ...next, slots: updateSlots(next) };
}

/** Palavra que ela já escreveu (2 vezes ou mais) para o começo digitado, a mais usada. */
export function learnedWord(l: Learned, prefix: string): string | null {
  const p = plain(prefix);
  if (p.length < 1) return null;
  let best: string | null = null;
  for (const [w, n] of Object.entries(l.words)) {
    const pw = plain(w);
    if (n < 2 || pw === p || !pw.startsWith(p)) continue;
    if (!best || n > l.words[best] || (n === l.words[best] && w < best)) best = w;
  }
  return best;
}

/** Frases escritas antes que começam com o texto atual (2 usos ou mais), as mais usadas primeiro. */
export function learnedPhrases(l: Learned, text: string, n = 2): string[] {
  const p = plain(text.trim());
  if (!p) return [];
  return Object.keys(l.written)
    .filter((t) => (l.phrases[t] ?? 0) >= MIN_USES && plain(t).startsWith(p) && plain(t) !== p)
    .sort((a, b) => l.phrases[b] - l.phrases[a] || a.localeCompare(b))
    .slice(0, n);
}

/** Para os Ajustes: as frases mais ditas, com a contagem. */
export function learnedLines(l: Learned, n = 8): string[] {
  return Object.entries(l.phrases)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([t, c]) => `${c}× ${t.charAt(0) + t.slice(1).toLowerCase()}`);
}
