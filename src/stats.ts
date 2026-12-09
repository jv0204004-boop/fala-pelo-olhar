import type { Store } from './settings';
// Acerto real no uso: quantas escolhas cada canto recebeu e quantas foram corrigidas logo
// depois (duas piscadas, Apagar ou Voltar em até 4 s). Guardado só neste aparelho.

export interface UsageStats {
  since: string;
  chosen: number[];
  corrected: number[];
}

export interface TestResult {
  date: string;
  /** Por canto: acertos e alvos mostrados. */
  hits: number[];
  total: number[];
  /** confusion[alvo][escolhido]; o índice 4 = nenhuma escolha a tempo. */
  confusion: number[][];
}

const USAGE_KEY = 'olhar.uso.v1';
const TEST_KEY = 'olhar.teste.v1';

export const emptyUsage = (): UsageStats => ({ since: new Date().toISOString().slice(0, 10), chosen: [0, 0, 0, 0], corrected: [0, 0, 0, 0] });
export const emptyTest = (): TestResult => ({
  date: new Date().toISOString().slice(0, 16).replace('T', ' '),
  hits: [0, 0, 0, 0],
  total: [0, 0, 0, 0],
  confusion: Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]),
});

function read<T>(store: Store | null, key: string): T | null {
  try { const raw = store?.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
function write(store: Store | null, key: string, v: unknown): void {
  try { store?.setItem(key, JSON.stringify(v)); } catch { /* sem armazenamento */ }
}

const okNums = (a: unknown, n: number): a is number[] => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && x >= 0);

export function loadUsage(store: Store | null): UsageStats {
  const u = read<UsageStats>(store, USAGE_KEY);
  return u && okNums(u.chosen, 4) && okNums(u.corrected, 4) && typeof u.since === 'string' ? u : emptyUsage();
}
export const saveUsage = (store: Store | null, u: UsageStats) => write(store, USAGE_KEY, u);
export function loadTest(store: Store | null): TestResult | null {
  const t = read<TestResult>(store, TEST_KEY);
  return t && okNums(t.hits, 4) && okNums(t.total, 4) ? t : null;
}
export const saveTest = (store: Store | null, t: TestResult) => write(store, TEST_KEY, t);

export const CORNER_SHORT = ['sup. esq.', 'sup. dir.', 'inf. esq.', 'inf. dir.'];

/** "inf. esq. 3/5 (60%)" por canto. */
export function testLines(t: TestResult): string[] {
  return t.total.map((n, k) => `${CORNER_SHORT[k]}: ${t.hits[k]}/${n}${n ? ` (${Math.round((t.hits[k] / n) * 100)}%)` : ''}`);
}

/** Por canto: escolhas e % corrigidas. */
export function usageLines(u: UsageStats): string[] {
  return u.chosen.map((n, k) => `${CORNER_SHORT[k]}: ${n} escolhas, ${u.corrected[k]} corrigidas${n ? ` (${Math.round((u.corrected[k] / n) * 100)}%)` : ''}`);
}

/** Para onde foram os erros do teste: "inf. esq. → centro/nada 2, sup. esq. 1". */
export function confusionLines(t: TestResult): string[] {
  const out: string[] = [];
  t.confusion.forEach((row, k) => {
    const errs = row.map((n, j) => ({ n, j })).filter((e) => e.j !== k && e.n > 0);
    if (errs.length) out.push(`${CORNER_SHORT[k]} → ${errs.map((e) => `${e.j === 4 ? 'nenhum' : CORNER_SHORT[e.j]} ${e.n}`).join(', ')}`);
  });
  return out;
}
