import { describe, expect, it } from 'vitest';
import { cleanSuggestions, userPrompt } from '../src/ai';
import { buttonsFor, DEFAULT_PHRASES, initialState, reduce, suggestionsFor } from '../src/model';
import { suggestMany } from '../src/words';

describe('IA na escrita', () => {
  it('limpa sugestões: sem repetidas, sem vazias, no máximo 3', () => {
    expect(cleanSuggestions(['Quero água.', ' quero  água. ', '', 5, 'Quero ajuda.', 'Quero agora.', 'Outra.'])).toEqual(['Quero água.', 'Quero ajuda.', 'Quero agora.']);
    expect(cleanSuggestions(null)).toEqual([]);
  });
  it('o pedido leva o texto e as últimas frases', () => {
    const p = userPrompt('QUERO AG', ['Oi.', 'Estou com sede.']);
    expect(p).toContain('QUERO AG');
    expect(p).toContain('- Estou com sede.');
  });
  it('com IA, o menu mostra Sugestões', () => {
    const s = { ...initialState(), ai: true, screen: { name: 'menu' as const }, text: 'QUERO AG' };
    expect(buttonsFor(s, DEFAULT_PHRASES)[0].label).toBe('Sugestões');
  });
  it('sem IA, no alfabeto, o menu continua com a palavra sugerida', () => {
    const s = { ...initialState(), freq: false, screen: { name: 'menu' as const }, text: 'QUERO AG' };
    expect(buttonsFor(s, DEFAULT_PHRASES)[0].label).toBe('ÁGUA');
  });
  it('pensando enquanto a IA não responde', () => {
    const s = { ...initialState(), ai: true, screen: { name: 'suggest' as const }, text: 'QUERO AG' };
    const b = buttonsFor(s, DEFAULT_PHRASES);
    expect(b.map((x) => x.label)).toEqual(['Pensando…', 'Pensando…', 'Espaço', 'Voltar']);
  });
  it('escolher uma sugestão troca o texto e abre o menu com Falar', () => {
    const s = { ...initialState(), ai: true, aiSuggestions: ['Quero água gelada.', 'Quero ajuda.'], screen: { name: 'suggest' as const }, text: 'QUERO AG' };
    const b = buttonsFor(s, DEFAULT_PHRASES);
    expect(b[0].label).toBe('Quero água gelada.');
    const r = reduce(s, b[0].action);
    expect(r.state.text).toBe('QUERO ÁGUA GELADA. ');
    expect(r.state.screen).toEqual({ name: 'menu' });
    expect(buttonsFor(r.state, DEFAULT_PHRASES)[2].label).toBe('Falar');
  });
  it('sem IA (ou com erro), as sugestões são palavras do app', () => {
    expect(suggestMany('AG', 2)).toEqual(['ÁGUA', 'AGORA']);
    const s = { ...initialState(), ai: true, aiSuggestions: [], text: 'QUERO AG' };
    expect(suggestionsFor(s)).toEqual(['QUERO ÁGUA', 'QUERO AGORA']);
  });
  it('frases faladas viram histórico', () => {
    const r = reduce(initialState(), { type: 'say', text: 'Oi.' });
    expect(r.state.history).toEqual(['Oi.']);
  });
});
