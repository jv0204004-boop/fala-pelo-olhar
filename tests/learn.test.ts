import { describe, expect, it } from 'vitest';
import { emptyLearned, learn, learnedPhrases, learnedWord, updateSlots } from '../src/learn';
import { AppState, buttonsFor, initialState, reduce, suggestionsFor, wordFor, DEFAULT_PHRASES } from '../src/model';

const times = (l: ReturnType<typeof emptyLearned>, t: string, n: number, w = true) => {
  for (let i = 0; i < n; i++) l = learn(l, t, w);
  return l;
};

describe('frases aprendidas', () => {
  it('só entra em Mais usadas depois de 2 vezes escrita', () => {
    let l = learn(emptyLearned(), 'quero água', true);
    expect(l.slots).toEqual([]);
    l = learn(l, 'QUERO ÁGUA ', true);
    expect(l.slots).toEqual(['QUERO ÁGUA']);
  });
  it('frases prontas contam mas não ocupam Mais usadas', () => {
    const l = times(emptyLearned(), 'Estou com sede.', 5, false);
    expect(l.phrases['ESTOU COM SEDE.']).toBe(5);
    expect(l.slots).toEqual([]);
  });
  it('cantos estáveis: quem continua no top 3 não muda de lugar', () => {
    let l = times(emptyLearned(), 'A UM', 2);
    l = times(l, 'B DOIS', 3);
    l = times(l, 'C TRES', 4);
    expect(l.slots).toEqual(['A UM', 'B DOIS', 'C TRES']);
    l = times(l, 'A UM', 10); // fica a mais usada, mas não sai do canto 1
    expect(l.slots).toEqual(['A UM', 'B DOIS', 'C TRES']);
    l = times(l, 'D QUATRO', 5); // entra no lugar da menos usada (B DOIS, 3)
    expect(l.slots).toEqual(['A UM', 'D QUATRO', 'C TRES']);
    expect(updateSlots(l)).toEqual(l.slots);
  });
  it('palavras e frases dela vêm primeiro na escrita', () => {
    let l = times(emptyLearned(), 'QUERO MASSAGEM NAS COSTAS', 2);
    expect(learnedWord(l, 'MAS')).toBe('MASSAGEM');
    expect(learnedPhrases(l, 'QUERO MA')).toEqual(['QUERO MASSAGEM NAS COSTAS']);
    const st = { ...initialState(), text: 'MAS', learned: l };
    expect(wordFor(st)).toBe('MASSAGEM');
    expect(suggestionsFor({ ...st, text: 'QUERO M' })[0]).toBe('QUERO MASSAGEM NAS COSTAS');
    l = learn(l, 'x', true);
    expect(l.words['MASSAGEM']).toBe(2);
  });
  it('Escrever vazio mostra Mais usadas; falar conta a frase', () => {
    let st: AppState = { ...initialState(), screen: { name: 'write' }, text: 'OI MAE ' };
    st = reduce(st, { type: 'speakText' }).state;
    st = reduce({ ...st, text: 'OI MAE ' }, { type: 'speakText' }).state;
    st = { ...st, text: '', screen: { name: 'write' } };
    const b = buttonsFor(st, DEFAULT_PHRASES);
    expect(b[3].label).toBe('Mais usadas');
    st = reduce(st, b[3].action).state;
    const u = buttonsFor(st, DEFAULT_PHRASES);
    expect(u[0].label).toBe('Oi mae');
    expect(u[3].label).toBe('Voltar');
    const r = reduce(st, u[0].action);
    expect(r.effects).toEqual([{ type: 'speak', text: 'Oi mae' }]);
    expect(r.state.learned.phrases['OI MAE']).toBe(3);
    expect(r.state.screen.name).toBe('home');
  });
});
