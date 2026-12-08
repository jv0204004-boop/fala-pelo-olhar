// Modelo das telas: puro, sem DOM. Cada tela tem exatamente quatro cantos.
import { complete, lastToken, suggest } from './words';

// Ordem dos cantos: 0 = superior esquerdo, 1 = superior direito,
// 2 = inferior esquerdo, 3 = inferior direito.

export type CategoryId = 'conversa' | 'necessidades' | 'temperatura';

export type Phrases = Record<CategoryId, [string, string, string]>;

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  conversa: 'Conversa',
  necessidades: 'Pedidos',
  temperatura: 'Frio e calor',
};

export const CATEGORIES: CategoryId[] = ['conversa', 'necessidades', 'temperatura'];

export const DEFAULT_PHRASES: Phrases = {
  conversa: ['Oi.', 'Estou bem, e você?', 'Obrigado.'],
  necessidades: ['Estou com sede.', 'Estou com fome.', 'Preciso ir ao banheiro.'],
  temperatura: ['Estou com frio.', 'Está frio.', 'Está calor.'],
};

export const LETTER_GROUPS: string[][] = [
  ['ABC', 'DEF', 'GHI'],
  ['JKL', 'MNO', 'PQR'],
  ['STU', 'VWX', 'YZÇ'],
];

export type Screen =
  | { name: 'home' }
  | { name: 'extras' }
  | { name: 'category'; cat: CategoryId }
  | { name: 'write' }
  | { name: 'group'; group: number }
  | { name: 'trio'; group: number; trio: number }
  | { name: 'menu' }
  | { name: 'spoken' }
  | { name: 'yesno' }
  | { name: 'call' };

export interface AppState {
  screen: Screen;
  text: string;
  /** Última frase falada, mostrada no centro. */
  lastSpoken: string;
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
  | { type: 'undo' };

export interface Button {
  label: string;
  action: Action;
  /** Estilo visual opcional. */
  kind?: 'back' | 'alert' | 'answer';
}

export type Effect =
  | { type: 'speak'; text: string }
  | { type: 'alarmStart' }
  | { type: 'alarmStop' };

export const initialState = (): AppState => ({ screen: { name: 'home' }, text: '', lastSpoken: '' });

const go = (screen: Screen): Action => ({ type: 'go', screen });
const back = (screen: Screen): Button => ({ label: 'Voltar', action: go(screen), kind: 'back' });

export function groupLabel(group: number): string {
  return LETTER_GROUPS[group].join(' ');
}

/** Os quatro botões da tela atual. */
export function buttonsFor(state: AppState, phrases: Phrases): [Button, Button, Button, Button] {
  const s = state.screen;
  switch (s.name) {
    case 'home':
      // As frases prontas ficam direto na tela inicial: uma escolha abre o grupo, outra fala.
      return [
        ...CATEGORIES.map((cat) => ({ label: CATEGORY_LABELS[cat], action: go({ name: 'category', cat }) })),
        { label: 'Mais', action: go({ name: 'extras' }), kind: 'back' },
      ] as [Button, Button, Button, Button];
    case 'extras':
      return [
        { label: 'Sim ou não', action: go({ name: 'yesno' }) },
        { label: 'Escrever', action: go({ name: 'write' }) },
        { label: 'Chamar', action: { type: 'call' }, kind: 'alert' },
        back({ name: 'home' }),
      ];
    case 'category':
      return [
        ...phrases[s.cat].map((text) => ({ label: text, action: { type: 'say', text, then: { name: 'home' } } as Action, kind: 'answer' as const })),
        back({ name: 'home' }),
      ] as [Button, Button, Button, Button];
    case 'write':
      return [
        ...LETTER_GROUPS.map((_, group) => ({ label: groupLabel(group), action: go({ name: 'group', group }) })),
        { label: 'Menu', action: go({ name: 'menu' }), kind: 'back' },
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
      // A palavra sugerida ocupa o lugar do Espaço: escolher completa a palavra e já põe o espaço.
      const word = suggest(lastToken(state.text));
      return [
        word
          ? { label: word, action: { type: 'complete', word }, kind: 'answer' }
          : { label: 'Espaço', action: { type: 'space' } },
        { label: 'Apagar', action: { type: 'erase' } },
        { label: 'Falar', action: { type: 'speakText' }, kind: 'answer' },
        { label: 'Letras', action: go({ name: 'write' }), kind: 'back' },
      ];
    }
    case 'spoken':
      return [
        { label: 'Falar de novo', action: { type: 'speakText' }, kind: 'answer' },
        { label: 'Apagar tudo', action: { type: 'clear' } },
        { label: 'Início', action: go({ name: 'home' }) },
        { label: 'Continuar', action: go({ name: 'write' }), kind: 'back' },
      ];
    case 'yesno':
      return [
        { label: 'Sim', action: { type: 'say', text: 'Sim' }, kind: 'answer' },
        { label: 'Não', action: { type: 'say', text: 'Não' }, kind: 'answer' },
        { label: 'Não sei', action: { type: 'say', text: 'Não sei' }, kind: 'answer' },
        back({ name: 'extras' }),
      ];
    case 'call': {
      const stop: Button = { label: 'Parar', action: { type: 'stopCall' }, kind: 'alert' };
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
        state: { ...state, lastSpoken: action.text, screen: action.then ?? state.screen },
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
        state: { ...state, lastSpoken: text, screen: { name: 'spoken' } },
        effects: [{ type: 'speak', text: text.toLowerCase() }],
      };
    }
    case 'call':
      return { state: { ...state, screen: { name: 'call' } }, effects: [{ type: 'alarmStart' }] };
    case 'stopCall':
      return { state: { ...state, screen: { name: 'home' } }, effects: [{ type: 'alarmStop' }] };
    case 'undo':
      return undo(state);
  }
}

/** Corrigir: na escrita apaga a última letra; nas outras telas volta um passo. */
function undo(state: AppState): { state: AppState; effects: Effect[] } {
  const s = state.screen;
  const to = (screen: Screen) => ({ state: { ...state, screen }, effects: [] as Effect[] });
  switch (s.name) {
    case 'write':
      return { state: { ...state, text: state.text.slice(0, -1) }, effects: [] };
    case 'trio':
      return to({ name: 'group', group: s.group });
    case 'group':
    case 'menu':
    case 'spoken':
      return to({ name: 'write' });
    case 'yesno':
      return to({ name: 'extras' });
    case 'call':
      return reduce(state, { type: 'stopCall' });
    case 'category':
    case 'extras':
    case 'home':
      return to({ name: 'home' });
  }
}

export const SCREEN_TITLES: Record<Screen['name'], string> = {
  home: 'Início',
  extras: 'Mais',
  category: 'Frases',
  write: 'Escrever',
  group: 'Escrever',
  trio: 'Escrever',
  menu: 'Menu da escrita',
  spoken: 'Falado',
  yesno: 'Sim ou não',
  call: 'Chamando',
};
