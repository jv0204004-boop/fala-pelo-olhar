// Varredura: os cantos acendem um por vez, em sentido horário.
// Puro: o relógio e a tecla ficam por conta de quem usa.

/** Ordem horária: superior esquerdo, superior direito, inferior direito, inferior esquerdo. */
export const SCAN_ORDER = [0, 1, 3, 2];

export class ScanCycler {
  private step = 0;

  get current(): number {
    return SCAN_ORDER[this.step];
  }

  next(): number {
    this.step = (this.step + 1) % SCAN_ORDER.length;
    return this.current;
  }

  /** Escolhe o canto aceso e volta ao primeiro. */
  select(): number {
    const chosen = this.current;
    this.step = 0;
    return chosen;
  }

  reset(): void {
    this.step = 0;
  }
}
