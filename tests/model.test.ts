import { describe, expect, it } from 'vitest';
import { AppState, DEFAULT_PHRASES, Effect, buttonsFor, initialState, reduce } from '../src/model';

function press(state: AppState, corner: number): { state: AppState; effects: Effect[] } {
  const b = buttonsFor(state, DEFAULT_PHRASES)[corner];
  return reduce(state, b.action);
}
function pressAll(corners: number[], start = initialState()) {
  let s = start;
  const effects: Effect[] = [];
  for (const c of corners) {
    const r = press(s, c);
    s = r.state;
    effects.push(...r.effects);
  }
  return { state: s, effects };
}

describe('telas', () => {
  it('toda tela tem quatro botões com rótulo', () => {
    const screens: AppState['screen'][] = [
      { name: 'home' }, { name: 'extras' }, { name: 'category', cat: 'temperatura' }, { name: 'write' },
      { name: 'group', group: 2 }, { name: 'trio', group: 2, trio: 2 }, { name: 'menu' }, { name: 'spoken' },
      { name: 'yesno' }, { name: 'call' },
    ];
    for (const screen of screens) {
      const bs = buttonsFor({ ...initialState(), screen }, DEFAULT_PHRASES);
      expect(bs).toHaveLength(4);
      bs.forEach((b) => expect(b.label.length).toBeGreaterThan(0));
    }
  });

  it('Voltar fica sempre no canto inferior direito', () => {
    expect(buttonsFor({ ...initialState(), screen: { name: 'extras' } }, DEFAULT_PHRASES)[3].label).toBe('Voltar');
    expect(buttonsFor({ ...initialState(), screen: { name: 'category', cat: 'conversa' } }, DEFAULT_PHRASES)[3].label).toBe('Voltar');
    expect(buttonsFor({ ...initialState(), screen: { name: 'yesno' } }, DEFAULT_PHRASES)[3].label).toBe('Voltar');
  });

  it('fala as frases prontas pedidas', () => {
    const said = (path: number[]) => (pressAll(path).effects[0] as { text: string }).text;
    expect(said([0, 0])).toBe('Oi.');
    expect(said([0, 1])).toBe('Estou bem, e você?');
    expect(said([0, 2])).toBe('Obrigado.');
    expect(said([1, 0])).toBe('Estou com sede.');
    expect(said([1, 1])).toBe('Estou com fome.');
    expect(said([1, 2])).toBe('Preciso ir ao banheiro.');
    expect(said([2, 0])).toBe('Estou com frio.');
    expect(said([2, 1])).toBe('Está frio.');
    expect(said([2, 2])).toBe('Está calor.');
  });

  it('frase pronta leva só duas escolhas e volta ao início', () => {
    const r = pressAll([1, 0]);
    expect(r.state.lastSpoken).toBe('Estou com sede.');
    expect(r.state.screen.name).toBe('home');
  });

  it('Sim ou não fala as três respostas', () => {
    const yes = pressAll([3, 0, 0]).effects;
    const no = pressAll([3, 0, 1]).effects;
    const dunno = pressAll([3, 0, 2]).effects;
    expect([yes, no, dunno].map((e) => (e[0] as { text: string }).text)).toEqual(['Sim', 'Não', 'Não sei']);
  });

  it('Chamar toca o aviso e Parar desliga em qualquer canto', () => {
    const r = pressAll([3, 2]);
    expect(r.effects).toEqual([{ type: 'alarmStart' }]);
    for (let c = 0; c < 4; c++) {
      const stop = press(r.state, c);
      expect(stop.effects).toEqual([{ type: 'alarmStop' }]);
      expect(stop.state.screen.name).toBe('home');
    }
  });
});

describe('escrita', () => {
  // Escrever: 0 A-I, 1 J-R, 2 S-Ç, 3 Menu. Cada grupo: três trios. Cada trio: três letras.
  const W = [3, 1]; // Início > Mais > Escrever
  const A = [0, 0, 0];
  const G = [0, 2, 0];
  const U = [2, 0, 2];
  const X = [2, 1, 2];
  const Q = [1, 2, 1];

  it('cada letra leva três escolhas e volta para as letras', () => {
    const r = pressAll([...W, ...A]);
    expect(r.state.screen.name).toBe('write');
    expect(r.state.text).toBe('A');
  });

  it('chega no Ç', () => {
    expect(pressAll([...W, 2, 2, 2]).state.text).toBe('Ç');
  });

  it('sugere a palavra com acento e completa com espaço', () => {
    const typed = pressAll([...W, ...A, ...G, ...U, 3]);
    expect(typed.state.text).toBe('AGU');
    expect(buttonsFor(typed.state, DEFAULT_PHRASES)[0].label).toBe('ÁGUA');
    const done = pressAll([0], typed.state);
    expect(done.state.text).toBe('ÁGUA ');
    expect(done.state.screen.name).toBe('write');
  });

  it('Falar fica no menu e leva para a tela Falado', () => {
    const r = pressAll([...W, ...A, ...G, ...U, ...A, 3, 2]);
    expect(r.effects).toEqual([{ type: 'speak', text: 'agua' }]);
    expect(r.state.screen.name).toBe('spoken');
  });

  it('sem sugestão, o menu mostra Espaço', () => {
    const r = pressAll([...W, ...X, ...Q, 3]);
    expect(r.state.text).toBe('XQ');
    expect(buttonsFor(r.state, DEFAULT_PHRASES)[0].label).toBe('Espaço');
    expect(pressAll([0], r.state).state.text).toBe('XQ ');
  });

  it('Apagar fica no menu para apagar várias letras', () => {
    const r = pressAll([...W, ...A, ...A, 3, 1, 1]);
    expect(r.state.text).toBe('');
    expect(r.state.screen.name).toBe('menu');
  });

  it('Falar com texto vazio não faz nada', () => {
    expect(pressAll([...W, 3, 2]).effects).toEqual([]);
  });

  it('depois de falar: falar de novo, apagar tudo ou ir ao início', () => {
    const spoken = pressAll([...W, ...A, 3, 2]).state;
    expect(pressAll([0], spoken).effects).toEqual([{ type: 'speak', text: 'a' }]);
    const cleared = pressAll([1], spoken).state;
    expect([cleared.text, cleared.screen.name]).toEqual(['', 'write']);
    const home = pressAll([2], spoken).state;
    expect([home.text, home.screen.name]).toEqual(['A', 'home']);
  });
});
