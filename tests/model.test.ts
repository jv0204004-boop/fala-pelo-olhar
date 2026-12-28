import { describe, expect, it } from 'vitest';
import { iconSvg, phraseIcon } from '../src/icons';
import { AppState, CATEGORIES, DEFAULT_PHRASES, Effect, buttonsFor, initialState, reduce } from '../src/model';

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
      { name: 'home' }, { name: 'extras' }, { name: 'category', cat: 'temperatura' }, { name: 'hub', hub: 'pedidos' }, { name: 'hub', hub: 'corpo' }, { name: 'write' },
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
    // Pedidos e Corpo: assunto, grupo e frase (três escolhas).
    expect(said([1, 0, 0])).toBe('Estou com sede.');
    expect(said([1, 0, 1])).toBe('Estou com fome.');
    expect(said([1, 0, 2])).toBe('Preciso ir ao banheiro.');
    expect(said([2, 0, 0])).toBe('Estou com dor.');
    expect(said([2, 1, 0])).toBe('Estou com falta de ar.');
    expect(said([2, 2, 0])).toBe('Estou com frio.');
    expect(said([2, 2, 1])).toBe('Está frio.');
    expect(said([2, 2, 2])).toBe('Está calor.');
  });

  it('todo grupo de frases é alcançável e Voltar sobe um nível', () => {
    const seen = new Set<string>();
    for (const c of [1, 2]) for (const g of [0, 1, 2]) {
      const s = pressAll([c, g]).state;
      expect(s.screen.name).toBe('category');
      if (s.screen.name === 'category') seen.add(s.screen.cat);
      expect(press(s, 3).state.screen.name).toBe('hub');
      expect(reduce(s, { type: 'undo' }).state.screen.name).toBe('hub');
      expect(pressAll([c, g, 3, 3]).state.screen.name).toBe('home');
    }
    expect(seen.size + 1).toBe(CATEGORIES.length);
  });

  it('todo cartão de frase pronta tem o seu desenho', () => {
    for (const cat of CATEGORIES) for (const p of DEFAULT_PHRASES[cat]) {
      expect(iconSvg(phraseIcon(p))).toContain('<svg');
      expect(phraseIcon(p)).not.toBe('falar');
    }
    expect(phraseIcon('Simpatizo com você')).toBe('falar');
    expect(phraseIcon('Chame meu irmão')).toBe('ajuda');
  });

  it('frase pronta fala e volta ao início', () => {
    const r = pressAll([1, 0, 0]);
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
  // Estes testes usam a escrita em ordem alfabética (opção nos Ajustes).
  const pressAbc = (c: number[], start: AppState = { ...initialState(), freq: false }) => pressAll(c, start);
  // Escrever: 0 A-I, 1 J-R, 2 S-Ç, 3 Menu. Cada grupo: três trios. Cada trio: três letras.
  const W = [3, 1]; // Início > Mais > Escrever
  const A = [0, 0, 0];
  const G = [0, 2, 0];
  const U = [2, 0, 2];
  const X = [2, 1, 2];
  const Q = [1, 2, 1];

  it('cada letra leva três escolhas e volta para as letras', () => {
    const r = pressAbc([...W, ...A]);
    expect(r.state.screen.name).toBe('write');
    expect(r.state.text).toBe('A');
  });

  it('chega no Ç', () => {
    expect(pressAbc([...W, 2, 2, 2]).state.text).toBe('Ç');
  });

  it('sugere a palavra com acento e completa com espaço', () => {
    const typed = pressAbc([...W, ...A, ...G, ...U, 3]);
    expect(typed.state.text).toBe('AGU');
    expect(buttonsFor(typed.state, DEFAULT_PHRASES)[0].label).toBe('ÁGUA');
    const done = pressAbc([0], typed.state);
    expect(done.state.text).toBe('ÁGUA ');
    expect(done.state.screen.name).toBe('write');
  });

  it('Falar fica no menu e leva para a tela Falado', () => {
    const r = pressAbc([...W, ...A, ...G, ...U, ...A, 3, 2]);
    expect(r.effects).toEqual([{ type: 'speak', text: 'agua' }]);
    expect(r.state.screen.name).toBe('spoken');
  });

  it('sem sugestão, o menu mostra Espaço', () => {
    const r = pressAbc([...W, ...X, ...Q, 3]);
    expect(r.state.text).toBe('XQ');
    expect(buttonsFor(r.state, DEFAULT_PHRASES)[0].label).toBe('Espaço');
    expect(pressAbc([0], r.state).state.text).toBe('XQ ');
  });

  it('Apagar fica no menu para apagar várias letras', () => {
    const r = pressAbc([...W, ...A, ...A, 3, 1, 1]);
    expect(r.state.text).toBe('');
    expect(r.state.screen.name).toBe('menu');
  });

  it('menu com texto vazio: Início sai da escrita (Falar só aparece com texto)', () => {
    const r = pressAbc([...W, 3, 1]);
    expect(r.state.screen.name).toBe('home');
    expect(r.effects).toEqual([]);
  });

  it('depois de falar: falar de novo, apagar tudo ou ir ao início', () => {
    const spoken = pressAbc([...W, ...A, 3, 2]).state;
    expect(pressAbc([0], spoken).effects).toEqual([{ type: 'speak', text: 'a' }]);
    const cleared = pressAbc([1], spoken).state;
    expect([cleared.text, cleared.screen.name]).toEqual(['', 'write']);
    const home = pressAbc([2], spoken).state;
    expect([home.text, home.screen.name]).toEqual(['A', 'home']);
  });
});

describe('escrita por frequência (padrão)', () => {
  const W = [3, 1];
  it('A leva duas olhadas', () => {
    const r = pressAll([...W, 0, 0]);
    expect(r.state.text).toBe('A');
    expect(r.state.screen.name).toBe('write');
  });
  it('letras do grupo seguem os cantos e a menos usada fica embaixo à esquerda', () => {
    const s = pressAll([...W, 0]).state;
    expect(buttonsFor(s, DEFAULT_PHRASES).map((b) => b.label)).toEqual(['A', 'E', 'S', 'O']);
  });
  it('depois de 2 letras, o canto de baixo à direita mostra a palavra', () => {
    // A G U -> ÁGUA
    let s = pressAll([...W, 0, 0]).state; // A
    s = pressAll([2, 1, 2], s).state; // Outras > L P G V > G
    expect(s.text).toBe('AG');
    const b = buttonsFor(s, DEFAULT_PHRASES);
    expect(b[3].label).toBe('ÁGUA');
    expect(pressAll([3], s).state.text).toBe('ÁGUA ');
  });
  it('sem palavra, o canto mostra o Menu', () => {
    const s = pressAll([...W]).state;
    expect(buttonsFor(s, DEFAULT_PHRASES)[3].label).toBe('Menu');
  });
  it('todas as letras do alfabeto e o Ç são alcançáveis', () => {
    const all = new Set<string>();
    const walk = (s: AppState, depth: number) => {
      if (depth > 3) return;
      buttonsFor(s, DEFAULT_PHRASES).forEach((b) => {
        if (b.action.type === 'letter') all.add(b.action.letter);
        else if (b.action.type === 'go' && ['keys', 'others', 'rare'].includes(b.action.screen.name)) walk(reduce(s, b.action).state, depth + 1);
      });
    };
    walk({ ...initialState(), screen: { name: 'write' } }, 0);
    expect([...all].sort().join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZÇ');
  });
  it('o Menu também está em Outras > Raras', () => {
    const s = pressAll([...W, 2, 3]).state;
    expect(buttonsFor(s, DEFAULT_PHRASES)[2].label).toBe('Menu');
  });
  const menuOf = (text: string) => buttonsFor({ ...initialState(), text, screen: { name: 'menu' } }, DEFAULT_PHRASES)[0];
  const cornerOf = (text: string) => buttonsFor({ ...initialState(), text, screen: { name: 'write' } }, DEFAULT_PHRASES)[3];
  it('palavras curtas podem ser terminadas com espaço', () => {
    for (const w of ['O', 'DE', 'COM']) {
      const s = { ...initialState(), text: `QUERO ${w}`, screen: { name: 'menu' } as const };
      expect(menuOf(s.text).label).toBe('Espaço');
      expect(reduce(s, menuOf(s.text).action).state.text).toBe(`QUERO ${w} `);
    }
    expect(cornerOf('COPO DE').label).toBe('Menu');
  });
  it('começo de palavra conhecida: a palavra fica na escrita e o Espaço no menu', () => {
    expect(cornerOf('MAR').label).toBe('MARIDO');
    expect(menuOf('MAR').label).toBe('Espaço');
    expect(menuOf('AGUA').label).toBe('ÁGUA');
  });
});
