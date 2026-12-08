import { describe, expect, it } from 'vitest';
import { DEFAULT_PHRASES } from '../src/model';
import { DuoPicker, duoItems, sideOf, split } from '../src/duo';

describe('modo esquerda e direita', () => {
  const items = duoItems(DEFAULT_PHRASES);

  it('tem Sim, Não, as nove frases e Chamar ajuda', () => {
    expect(items.map((i) => i.label)).toEqual([
      'Sim', 'Não', 'Oi.', 'Estou bem, e você?', 'Obrigado.', 'Estou com sede.', 'Estou com fome.',
      'Preciso ir ao banheiro.', 'Estou com frio.', 'Está frio.', 'Está calor.', 'Chamar ajuda',
    ]);
  });

  it('divide ao meio, com a metade maior à esquerda', () => {
    expect(split([1, 2, 3])).toEqual([[1, 2], [3]]);
  });

  it('qualquer opção sai em no máximo quatro olhadas', () => {
    for (let target = 0; target < items.length; target++) {
      const p = new DuoPicker(items);
      let got = null;
      let looks = 0;
      while (!got) {
        const [left] = p.sides;
        const side = left.includes(items[target]) ? 0 : 1;
        got = p.choose(side);
        looks++;
      }
      expect(got).toBe(items[target]);
      expect(looks).toBeLessThanOrEqual(4);
    }
  });

  it('depois de escolher, volta para a lista completa', () => {
    const p = new DuoPicker(items);
    p.choose(0); p.choose(0); p.choose(0);
    expect(p.choose(0)?.label).toBe('Sim');
    expect(p.atStart).toBe(true);
  });

  it('recomeçar volta à lista completa', () => {
    const p = new DuoPicker(items);
    p.choose(1);
    expect(p.atStart).toBe(false);
    p.reset();
    expect(p.atStart).toBe(true);
  });

  it('usa a calibração de quatro cantos só na horizontal', () => {
    expect([0, 1, 2, 3, null].map(sideOf)).toEqual([0, 1, 0, 1, null]);
  });
});
