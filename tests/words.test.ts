import { describe, expect, it } from 'vitest';
import { complete, lastToken, plain, suggest } from '../src/words';

describe('sugestão de palavras', () => {
  it('ignora acentos ao comparar', () => {
    expect(plain('Água')).toBe('AGUA');
    expect(suggest('AG')).toBe('ÁGUA');
    expect(suggest('OBR')).toBe('OBRIGADO');
  });
  it('sem começo ou sem palavra, não sugere', () => {
    expect(suggest('')).toBeNull();
    expect(suggest('XQZ')).toBeNull();
  });
  it('a palavra exata também aparece, servindo de espaço', () => {
    expect(suggest('EU')).toBe('EU');
  });
  it('completa só a última palavra', () => {
    expect(lastToken('QUERO AG')).toBe('AG');
    expect(complete('QUERO AG', 'ÁGUA')).toBe('QUERO ÁGUA ');
    expect(complete('AG', 'ÁGUA')).toBe('ÁGUA ');
  });
});

describe('palavras curtas', () => {
  it('a palavra exata ganha das que só começam igual', () => {
    for (const w of ['DE', 'COM', 'POR', 'A', 'O', 'E']) expect(suggest(w)).toBe(w);
  });
});
