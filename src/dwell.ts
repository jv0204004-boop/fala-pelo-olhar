// Seleção por tempo de permanência (mouse ou olhar).
// Puro: recebe o alvo atual e o horário, devolve foco, progresso e seleção.
//
// Regras para dar tempo à pessoa:
// - Ao chegar num botão, há um tempo de leitura (readMs) em que ele só acende, sem encher.
// - Depois de uma escolha, nada mais é escolhido até o olhar voltar ao centro (alvo null).

export interface DwellUpdate {
  focus: number | null;
  /** 0 a 1. */
  progress: number;
  selected: number | null;
  /** true enquanto espera o olhar voltar ao centro. */
  waitingCenter: boolean;
}

export class DwellTimer {
  private target: number | null = null;
  private since = 0;
  private locked = false;

  constructor(public dwellMs: number, public readMs = 0) {}

  update(target: number | null, now: number): DwellUpdate {
    if (target !== this.target) {
      this.target = target;
      this.since = now;
    }
    if (target === null) {
      this.locked = false;
      return { focus: null, progress: 0, selected: null, waitingCenter: false };
    }
    if (this.locked) return { focus: target, progress: 0, selected: null, waitingCenter: true };
    const elapsed = now - this.since - this.readMs;
    const progress = Math.max(0, Math.min(1, elapsed / this.dwellMs));
    if (progress >= 1) {
      this.locked = true;
      return { focus: target, progress: 0, selected: target, waitingCenter: false };
    }
    return { focus: target, progress, selected: null, waitingCenter: false };
  }

  /** true depois de uma escolha, até o olhar voltar ao centro. */
  get waiting(): boolean {
    return this.locked;
  }

  /** Uma escolha foi feita por outro meio: espera o olhar voltar ao centro. */
  consume(): void {
    this.locked = true;
  }

  /** Esquece o alvo atual (por exemplo, ao trocar de modo). */
  reset(): void {
    this.target = null;
    this.locked = false;
  }
}

/**
 * Segura o alvo quando o cursor escapa por um instante. O olhar treme mais que a mão:
 * um salto curto para fora do botão não pode zerar o preenchimento, e um salto curto
 * para o centro não pode contar como volta ao centro.
 */
export class SteadyTarget {
  private current: number | null = null;
  private candidate: number | null = null;
  private since = 0;

  constructor(public holdMs = 200) {}

  update(raw: number | null, now: number): number | null {
    if (raw === this.current) {
      this.candidate = raw;
      return this.current;
    }
    if (raw !== this.candidate) {
      this.candidate = raw;
      this.since = now;
    }
    if (now - this.since >= this.holdMs) this.current = raw;
    return this.current;
  }

  /** Clique num botão: ele já é o alvo, e só deixa de ser quando o cursor sair. */
  force(target: number): void {
    this.current = target;
    this.candidate = target;
  }

  reset(): void {
    this.current = null;
    this.candidate = null;
  }
}
