// Modo esquerda e direita: todas as opções ficam em duas colunas. Cada olhada para um
// lado fica só com aquela metade, até sobrar uma opção, que é falada.
// Só usa o olhar na horizontal, que é o mais confiável numa câmera comum.
import { Action, Phrases, QUICK_CATEGORIES } from './model';

export interface DuoItem {
  label: string;
  action: Action;
  kind?: 'answer' | 'alert';
}

/** Lista completa, na ordem em que aparece (as mais usadas primeiro). */
export function duoItems(phrases: Phrases, usual: string[] = []): DuoItem[] {
  const cap = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
  const said = (text: string): DuoItem => ({ label: text, action: { type: 'say', text }, kind: 'answer' });
  return [
    said('Sim'),
    said('Não'),
    ...QUICK_CATEGORIES.flatMap((c) => phrases[c].map(said)),
    // Frases que ela mais escreveu (sempre no fim, na mesma ordem dos cantos de "Mais usadas").
    ...usual.map((t) => said(cap(t))),
    { label: 'Chamar ajuda', action: { type: 'call' }, kind: 'alert' },
  ];
}

/** Divide ao meio; a esquerda fica com a metade maior. */
export function split<T>(list: T[]): [T[], T[]] {
  const mid = Math.ceil(list.length / 2);
  return [list.slice(0, mid), list.slice(mid)];
}

export class DuoPicker {
  list: DuoItem[];

  constructor(private all: DuoItem[]) {
    this.list = all;
  }

  get sides(): [DuoItem[], DuoItem[]] {
    return split(this.list);
  }

  get atStart(): boolean {
    return this.list === this.all;
  }

  /** Escolhe um lado. Devolve a opção final quando sobra uma só. */
  choose(side: 0 | 1): DuoItem | null {
    const half = this.sides[side];
    if (half.length === 0) return null;
    if (half.length === 1) {
      this.list = this.all;
      return half[0];
    }
    this.list = half;
    return null;
  }

  reset(all?: DuoItem[]): void {
    if (all) this.all = all;
    this.list = this.all;
  }
}

/** Canto da calibração (0 a 3) para o lado: 0 e 2 são esquerda, 1 e 3 são direita. */
export function sideOf(corner: number | null): 0 | 1 | null {
  if (corner === null) return null;
  return corner % 2 === 0 ? 0 : 1;
}
