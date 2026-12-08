// Seleção por tempo de permanência (mouse agora, olhar depois).
// Puro: recebe o alvo atual e o horário, devolve foco, progresso e seleção.

export interface DwellUpdate {
  focus: number | null;
  /** 0 a 1. */
  progress: number;
  selected: number | null;
}

export class DwellTimer {
  private target: number | null = null;
  private since = 0;
  /** Depois de uma escolha, fica travado até o alvo mudar. */
  private locked = false;

  constructor(public dwellMs: number) {}

  update(target: number | null, now: number): DwellUpdate {
    if (target !== this.target) {
      this.target = target;
      this.since = now;
      this.locked = false;
    }
    if (target === null || this.locked) {
      return { focus: target, progress: 0, selected: null };
    }
    const progress = Math.min(1, (now - this.since) / this.dwellMs);
    if (progress >= 1) {
      this.locked = true;
      return { focus: target, progress: 0, selected: target };
    }
    return { focus: target, progress, selected: null };
  }

  /** Uma escolha foi feita por outro meio: não escolher de novo sem sair do botão. */
  consume(): void {
    this.locked = true;
  }

  /** Esquece o alvo atual (por exemplo, ao trocar de modo). */
  reset(): void {
    this.target = null;
    this.locked = false;
  }
}
