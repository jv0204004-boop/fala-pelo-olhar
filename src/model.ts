// Modelo das telas: puro, sem DOM. Cada tela tem exatamente quatro cantos.
import { complete, lastToken, plain, suggest, suggestMany } from './words';
import { Learned, emptyLearned, learn, learnedPhrases, learnedWord } from './learn';
import { phraseIcon } from './icons';

// Ordem dos cantos: 0 = superior esquerdo, 1 = superior direito,
// 2 = inferior esquerdo, 3 = inferior direito.

export type CategoryId = 'conversa' | 'necessidades' | 'temperatura' | 'higiene' | 'casa' | 'dor' | 'respirar';
/** Assunto da tela inicial que abre três grupos de frases. */
export type HubId = 'pedidos' | 'corpo';

export type Phrases = Record<CategoryId, [string, string, string]>;

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  conversa: 'Conversa',
  necessidades: 'Comer e banheiro',
  higiene: 'Higiene',
  casa: 'TV e quarto',
  dor: 'Dor e posição',
  respirar: 'Respirar',
  temperatura: 'Frio e calor',
};

export const HUBS: Record<HubId, { label: string; icon: string; cats: [CategoryId, CategoryId, CategoryId] }> = {
  pedidos: { label: 'Pedidos', icon: 'comida', cats: ['necessidades', 'higiene', 'casa'] },
  corpo: { label: 'Corpo', icon: 'dor', cats: ['dor', 'respirar', 'temperatura'] },
};

/** Assunto a que o grupo pertence (null: abre direto da tela inicial). */
export const hubOf = (cat: CategoryId): HubId | null =>
  (Object.keys(HUBS) as HubId[]).find((h) => HUBS[h].cats.includes(cat)) ?? null;

export const CATEGORIES: CategoryId[] = ['conversa', 'necessidades', 'higiene', 'casa', 'dor', 'respirar', 'temperatura'];
/** Só estes entram no modo esquerda e direita, para a lista caber em quatro olhadas. */
export const QUICK_CATEGORIES: CategoryId[] = ['conversa', 'necessidades', 'temperatura'];

export const DEFAULT_PHRASES: Phrases = {
  conversa: ['Oi.', 'Estou bem, e você?', 'Obrigado.'],
  necessidades: ['Estou com sede.', 'Estou com fome.', 'Preciso ir ao banheiro.'],
  higiene: ['Quero tomar banho.', 'Quero escovar os dentes.', 'Limpe minha boca.'],
  casa: ['Ligue a TV.', 'Troque de canal.', 'Quero dormir.'],
  dor: ['Estou com dor.', 'Quero mudar de posição.', 'Estou com coceira.'],
  respirar: ['Estou com falta de ar.', 'Preciso aspirar a traqueo.', 'Estou com pigarro.'],
  temperatura: ['Estou com frio.', 'Está frio.', 'Está calor.'],
};

export const LETTER_GROUPS: string[][] = [
  ['ABC', 'DEF', 'GHI'],
  ['JKL', 'MNO', 'PQR'],
  ['STU', 'VWX', 'YZÇ'],
];

// Escrita por frequência (padrão): as letras mais usadas do português ficam a 2 olhadas,
// nos cantos de cima, que a câmera lê melhor. As demais ficam em "Outras".
// A ordem de cada grupo segue os cantos (cima esq., cima dir., baixo esq., baixo dir.):
// a letra menos usada do grupo fica embaixo à esquerda, o canto mais difícil.
export const FREQ_TOP = ['AESO', 'RIDN'];
export const FREQ_OTHERS = ['MUCT', 'LPGV', 'HQBF'];
export const FREQ_RARE = ['ZÇJX', 'KWY'];

const spaced = (letters: string) => [...letters].join(' ');

export type Screen =
  | { name: 'home' }
  | { name: 'extras' }
  | { name: 'hub'; hub: HubId }
  | { name: 'category'; cat: CategoryId }
  | { name: 'write' }
  | { name: 'group'; group: number }
  | { name: 'trio'; group: number; trio: number }
  | { name: 'menu' }
  /** Escrita por frequência: até 4 letras grandes. */
  | { name: 'keys'; letters: string }
  | { name: 'others' }
  | { name: 'rare' }
  /** Sugestões para terminar a frase (IA ou palavras do app). */
  | { name: 'suggest' }
  | { name: 'spoken' }
  | { name: 'yesno' }
  /** Frases que ela mais escreveu (aprendidas no celular). */
  | { name: 'usual' }
  | { name: 'call' };

export interface AppState {
  screen: Screen;
  text: string;
  /** Última frase falada, mostrada no centro. */
  lastSpoken: string;
  /** Últimas frases faladas (contexto para a IA). */
  history: string[];
  /** Ajuda da IA ligada (há chave). */
  ai: boolean;
  /** Sugestões da IA para o texto atual; null = ainda pensando. */
  aiSuggestions: string[] | null;
  /** Escrita por frequência (true, padrão) ou em ordem alfabética. */
  freq: boolean;
  /** O que ela mais usa (frases e palavras), aprendido neste celular. */
  learned: Learned;
}

export type Action =
  | { type: 'go'; screen: Screen }
  | { type: 'say'; text: string; then?: Screen }
  | { type: 'letter'; letter: string }
  | { type: 'space' }
  | { type: 'erase' }
  | { type: 'clear' }
  | { type: 'speakText' }
  | { type: 'complete'; word: string }
  | { type: 'call' }
  | { type: 'stopCall' }
  /** Duas piscadas: apaga a última letra ou volta uma tela. */
  | { type: 'undo' }
  /** Troca o texto pela frase sugerida. */
  | { type: 'useSuggestion'; text: string }
  | { type: 'noop' };

export interface Button {
  label: string;
  action: Action;
  /** Estilo visual opcional. */
  kind?: 'back' | 'alert' | 'answer' | 'no' | HubId;
  /** Desenho do cartão (ver icons.ts). */
  icon?: string;
  /** Frase pronta: cartão amarelo com desenho. */
  phrase?: boolean;
  /** Grupo de frases: miniaturas dos cartões que ele abre. */
  preview?: string[];
}

export type Effect =
  | { type: 'speak'; text: string }
  | { type: 'alarmStart' }
  | { type: 'alarmStop' };

export const initialState = (): AppState => ({ screen: { name: 'home' }, text: '', lastSpoken: '', history: [], ai: false, aiSuggestions: null, freq: true, learned: emptyLearned() });

/**
 * Palavra inteira para o que está sendo escrito (depois de 2 letras): primeiro a que
 * a IA usou nas frases sugeridas, senão a do dicionário do app.
 */
export function wordFor(state: AppState): string | null {
  const token = lastToken(state.text);
  const p = plain(token);
  if (p.length < 2) return null;
  for (const sug of state.aiSuggestions ?? []) {
    for (const w of sug.split(/\s+/)) {
      const clean = w.replace(/[^\p{L}]/gu, '');
      if (clean.length > p.length && plain(clean).startsWith(p)) return clean.toUpperCase();
    }
  }
  const mine = learnedWord(state.learned, token);
  if (mine) return mine;
  const w = suggest(token);
  return w && plain(w) !== p ? w : null;
}

/** Palavra para o menu (desde a 1ª letra): a que ela mais escreve, senão a do dicionário. */
function menuWord(state: AppState): string | null {
  const token = lastToken(state.text);
  const word = suggest(token);
  // Palavra já completa (DE, COM): Espaço. Se só falta o acento (AGUA), a palavra certa.
  if (word && plain(word) === plain(token)) return word === token ? null : word;
  // A escrita já mostra a palavra no canto dela: aqui fica o Espaço, para MAR não virar só MARIDO.
  if (state.freq && wordFor(state)) return null;
  return learnedWord(state.learned, token) ?? word;
}

/** No menu com o texto vazio: "Mais usadas", se ela já tiver. */
const usualButton = (state: AppState): Button | null =>
  !state.text.trim() && state.learned.slots.some(Boolean)
    ? { label: 'Mais usadas', action: go({ name: 'usual' }), kind: 'answer', icon: 'estrela' }
    : null;

const remember = (history: string[], text: string): string[] => [...history, text].slice(-8);

/** Frases para a tela de sugestões: as da IA ou, sem IA, palavras do app que completam a última. */
export function suggestionsFor(state: AppState): (string | null)[] {
  // Primeiro as frases que ela já escreveu e que começam igual.
  const mine = learnedPhrases(state.learned, state.text, 2);
  if (mine.length === 2) return mine;
  if (mine.length === 1) {
    const other = state.ai && state.aiSuggestions === null
      ? null
      : [...(state.ai ? state.aiSuggestions ?? [] : []), ...suggestMany(lastToken(state.text), 2).map((w) => complete(state.text, w).trim())]
        .find((t) => plain(t) !== plain(mine[0])) ?? '';
    return [mine[0], other];
  }
  if (state.ai) {
    if (state.aiSuggestions === null) return [null, null];
    if (state.aiSuggestions.length) return [state.aiSuggestions[0] ?? '', state.aiSuggestions[1] ?? ''];
  }
  const words = suggestMany(lastToken(state.text), 2);
  return [words[0] ? complete(state.text, words[0]).trim() : '', words[1] ? complete(state.text, words[1]).trim() : ''];
}

const go = (screen: Screen): Action => ({ type: 'go', screen });
const back = (screen: Screen): Button => ({ label: 'Voltar', action: go(screen), kind: 'back', icon: 'voltar' });

export function groupLabel(group: number): string {
  return LETTER_GROUPS[group].join(' ');
}

/** Os quatro botões da tela atual. */
export function buttonsFor(state: AppState, phrases: Phrases): [Button, Button, Button, Button] {
  const s = state.screen;
  switch (s.name) {
    case 'home':
      // Conversa abre as frases; Pedidos e Corpo abrem três grupos de frases cada um.
      return [
        { label: CATEGORY_LABELS.conversa, action: go({ name: 'category', cat: 'conversa' }), icon: 'falar' },
        ...(Object.keys(HUBS) as HubId[]).map((hub) => ({ label: HUBS[hub].label, action: go({ name: 'hub', hub }), kind: hub, icon: HUBS[hub].icon })),
        { label: 'Mais', action: go({ name: 'extras' }), kind: 'back', icon: 'mais' },
      ] as [Button, Button, Button, Button];
    case 'hub':
      // Cada grupo mostra em miniatura as três frases que abre: dá para achar antes de escolher.
      return [
        ...HUBS[s.hub].cats.map((cat) => ({
          label: CATEGORY_LABELS[cat], action: go({ name: 'category', cat }), kind: s.hub, preview: phrases[cat].map(phraseIcon),
        })),
        back({ name: 'home' }),
      ] as [Button, Button, Button, Button];
    case 'extras':
      return [
        { label: 'Sim ou não', action: go({ name: 'yesno' }), kind: 'answer', icon: 'sim' },
        { label: 'Escrever', action: go({ name: 'write' }), icon: 'teclado' },
        { label: 'Chamar', action: { type: 'call' }, kind: 'alert', icon: 'sino' },
        back({ name: 'home' }),
      ];
    case 'category':
      return [
        ...phrases[s.cat].map((text) => ({ label: text, action: { type: 'say', text, then: { name: 'home' } } as Action, kind: 'answer' as const, icon: phraseIcon(text), phrase: true })),
        back(hubOf(s.cat) ? { name: 'hub', hub: hubOf(s.cat)! } : { name: 'home' }),
      ] as [Button, Button, Button, Button];
    case 'write':
      if (state.freq) {
        // Canto de baixo à direita: a palavra inteira, quando houver; senão, o menu.
        const word = wordFor(state);
        return [
          { label: spaced(FREQ_TOP[0]), action: go({ name: 'keys', letters: FREQ_TOP[0] }) },
          { label: spaced(FREQ_TOP[1]), action: go({ name: 'keys', letters: FREQ_TOP[1] }) },
          { label: 'Outras letras', action: go({ name: 'others' }), kind: 'back' },
          word
            ? { label: word, action: { type: 'complete', word }, kind: 'answer' }
            : { label: 'Menu', action: go({ name: 'menu' }), kind: 'back', icon: 'menu' },
        ];
      }
      return [
        ...LETTER_GROUPS.map((_, group) => ({ label: groupLabel(group), action: go({ name: 'group', group }) })),
        { label: 'Menu', action: go({ name: 'menu' }), kind: 'back', icon: 'menu' },
      ] as [Button, Button, Button, Button];
    case 'group':
      return [
        ...LETTER_GROUPS[s.group].map((trio, i) => ({
          label: trio,
          action: go({ name: 'trio', group: s.group, trio: i }),
        })),
        back({ name: 'write' }),
      ] as [Button, Button, Button, Button];
    case 'trio':
      return [
        ...[...LETTER_GROUPS[s.group][s.trio]].map((letter) => ({ label: letter, action: { type: 'letter', letter } as Action })),
        back({ name: 'group', group: s.group }),
      ] as [Button, Button, Button, Button];
    case 'menu': {
      // Sem nada escrito: daqui se sai da escrita (Início) ou se abre as frases que ela mais escreve.
      if (!state.text.trim()) {
        return [
          usualButton(state) ?? { label: 'Sim ou não', action: go({ name: 'yesno' }), kind: 'answer', icon: 'sim' },
          { label: 'Início', action: go({ name: 'home' }), kind: 'back', icon: 'inicio' },
          { label: 'Chamar', action: { type: 'call' }, kind: 'alert', icon: 'sino' },
          { label: 'Letras', action: go({ name: 'write' }), kind: 'back', icon: 'teclado' },
        ];
      }
      // A palavra sugerida ocupa o lugar do Espaço: escolher completa a palavra e já põe o espaço.
      // Com a IA ligada, esse canto abre as frases sugeridas (onde também está o Espaço).
      const word = menuWord(state);
      return [
        state.ai
          ? { label: 'Sugestões', action: go({ name: 'suggest' }), kind: 'answer', icon: 'ideia' }
          : word
          ? { label: word, action: { type: 'complete', word }, kind: 'answer', icon: 'ideia' }
          : { label: 'Espaço', action: { type: 'space' }, icon: 'espaco' },
        { label: 'Apagar', action: { type: 'erase' }, icon: 'apagar' },
        { label: 'Falar', action: { type: 'speakText' }, kind: 'answer', icon: 'voz' },
        { label: 'Letras', action: go({ name: 'write' }), kind: 'back', icon: 'teclado' },
      ];
    }
    case 'keys': {
      const ls = [...s.letters].map((letter) => ({ label: letter, action: { type: 'letter', letter } as Action }));
      while (ls.length < 3) ls.push({ label: '', action: { type: 'noop' } as Action });
      return (ls.length >= 4 ? ls.slice(0, 4) : [...ls, back({ name: 'write' })]) as [Button, Button, Button, Button];
    }
    case 'others':
      return [
        ...FREQ_OTHERS.map((g) => ({ label: spaced(g), action: go({ name: 'keys', letters: g }) })),
        { label: 'Raras e menu', action: go({ name: 'rare' }), kind: 'back' },
      ] as [Button, Button, Button, Button];
    case 'rare':
      return [
        ...FREQ_RARE.map((g) => ({ label: spaced(g), action: go({ name: 'keys', letters: g }) })),
        { label: 'Menu', action: go({ name: 'menu' }), icon: 'menu' },
        back({ name: 'write' }),
      ] as [Button, Button, Button, Button];
    case 'suggest': {
      const [a, b] = suggestionsFor(state);
      const item = (t: string | null): Button =>
        t === null
          ? { label: 'Pensando…', action: { type: 'noop' } }
          : t
            ? { label: t, action: { type: 'useSuggestion', text: t }, kind: 'answer' }
            : { label: '', action: { type: 'noop' } };
      return [item(a), item(b), { label: 'Espaço', action: { type: 'space' }, icon: 'espaco' }, back({ name: 'menu' })];
    }
    case 'spoken':
      return [
        { label: 'Falar de novo', action: { type: 'speakText' }, kind: 'answer', icon: 'voz' },
        { label: 'Apagar tudo', action: { type: 'clear' }, icon: 'lixo' },
        { label: 'Início', action: go({ name: 'home' }), icon: 'inicio' },
        { label: 'Continuar', action: go({ name: 'write' }), kind: 'back', icon: 'teclado' },
      ];
    case 'usual': {
      // Cada frase fica sempre no mesmo canto (ver updateSlots).
      const item = (t: string | undefined): Button =>
        t ? { label: t.charAt(0) + t.slice(1).toLowerCase(), action: { type: 'say', text: t.charAt(0) + t.slice(1).toLowerCase(), then: { name: 'home' } }, kind: 'answer', icon: phraseIcon(t), phrase: true }
          : { label: '', action: { type: 'noop' } };
      const sl = state.learned.slots;
      return [item(sl[0]), item(sl[1]), item(sl[2]), back({ name: 'menu' })];
    }
    case 'yesno':
      return [
        { label: 'Sim', action: { type: 'say', text: 'Sim' }, kind: 'answer', icon: 'sim' },
        { label: 'Não', action: { type: 'say', text: 'Não' }, kind: 'no', icon: 'nao' },
        { label: 'Não sei', action: { type: 'say', text: 'Não sei' }, icon: 'naosei' },
        back({ name: 'extras' }),
      ];
    case 'call': {
      const stop: Button = { label: 'Parar', action: { type: 'stopCall' }, kind: 'alert', icon: 'parar' };
      return [stop, stop, stop, stop];
    }
  }
}

export function reduce(state: AppState, action: Action): { state: AppState; effects: Effect[] } {
  switch (action.type) {
    case 'go':
      return { state: { ...state, screen: action.screen }, effects: [] };
    case 'say':
      return {
        state: {
          ...state, lastSpoken: action.text, history: remember(state.history, action.text), screen: action.then ?? state.screen,
          learned: learn(state.learned, action.text, !!state.learned.written[action.text.trim().replace(/\s+/g, ' ').toUpperCase()]),
        },
        effects: [{ type: 'speak', text: action.text }],
      };
    case 'letter':
      return { state: { ...state, text: state.text + action.letter, screen: { name: 'write' } }, effects: [] };
    case 'space':
      return { state: { ...state, text: state.text + ' ', screen: { name: 'write' } }, effects: [] };
    case 'erase':
      return { state: { ...state, text: state.text.slice(0, -1) }, effects: [] };
    case 'clear':
      return { state: { ...state, text: '', screen: { name: 'write' } }, effects: [] };
    case 'complete':
      return { state: { ...state, text: complete(state.text, action.word), screen: { name: 'write' } }, effects: [] };
    case 'speakText': {
      const text = state.text.trim();
      if (!text) return { state, effects: [] };
      return {
        state: { ...state, lastSpoken: text, history: remember(state.history, text), screen: { name: 'spoken' }, learned: learn(state.learned, text, true) },
        effects: [{ type: 'speak', text: text.toLowerCase() }],
      };
    }
    case 'call':
      return { state: { ...state, screen: { name: 'call' } }, effects: [{ type: 'alarmStart' }] };
    case 'stopCall':
      return { state: { ...state, screen: { name: 'home' } }, effects: [{ type: 'alarmStop' }] };
    case 'undo':
      return undo(state);
    case 'noop':
      return { state, effects: [] };
    case 'useSuggestion': {
      // A frase entra no texto (em maiúsculas, como a escrita) e o menu abre com Falar à vista.
      const t = action.text.toUpperCase().replace(/\s+$/, '') + ' ';
      return { state: { ...state, text: t, aiSuggestions: null, screen: { name: 'menu' } }, effects: [] };
    }
  }
}

/** Corrigir: na escrita apaga a última letra; nas outras telas volta um passo. */
function undo(state: AppState): { state: AppState; effects: Effect[] } {
  const s = state.screen;
  const to = (screen: Screen) => ({ state: { ...state, screen }, effects: [] as Effect[] });
  switch (s.name) {
    case 'write':
      // Duas piscadas sem nada escrito: sai da escrita.
      if (!state.text) return to({ name: 'home' });
      return { state: { ...state, text: state.text.slice(0, -1) }, effects: [] };
    case 'trio':
      return to({ name: 'group', group: s.group });
    case 'group':
    case 'menu':
    case 'spoken':
      return to({ name: 'write' });
    case 'suggest':
      return to({ name: 'menu' });
    case 'usual':
      return to({ name: 'menu' });
    case 'keys':
    case 'others':
      return to({ name: 'write' });
    case 'rare':
      return to({ name: 'others' });
    case 'yesno':
      return to({ name: 'extras' });
    case 'call':
      return reduce(state, { type: 'stopCall' });
    case 'category': {
      const hub = hubOf(s.cat);
      return to(hub ? { name: 'hub', hub } : { name: 'home' });
    }
    case 'hub':
    case 'extras':
    case 'home':
      return to({ name: 'home' });
  }
}

export const SCREEN_TITLES: Record<Screen['name'], string> = {
  home: 'Início',
  extras: 'Mais',
  hub: 'Frases',
  category: 'Frases',
  write: 'Escrever',
  group: 'Escrever',
  trio: 'Escrever',
  menu: 'Menu da escrita',
  suggest: 'Sugestões',
  keys: 'Escrever',
  others: 'Outras letras',
  rare: 'Letras raras',
  spoken: 'Falado',
  yesno: 'Sim ou não',
  usual: 'Mais usadas',
  call: 'Chamando',
};
