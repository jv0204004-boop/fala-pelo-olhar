import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeUtterance {
  voice: unknown = null; lang = ''; rate = 1; volume = 1;
  onstart: (() => void) | null = null; onend: (() => void) | null = null; onerror: ((e: unknown) => void) | null = null;
  constructor(public text: string) {}
}

function setup(opts: { speaking?: boolean; voices?: { voiceURI: string; lang: string; localService: boolean; name: string }[] } = {}) {
  const spoken: FakeUtterance[] = [];
  const synth = {
    speaking: !!opts.speaking, pending: false, paused: false,
    getVoices: () => opts.voices ?? [],
    speak: vi.fn((u: FakeUtterance) => spoken.push(u)),
    cancel: vi.fn(),
    resume: vi.fn(),
    addEventListener: vi.fn(),
  };
  vi.stubGlobal('window', { speechSynthesis: synth, setTimeout, clearTimeout });
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return { synth, spoken };
}

describe('voz', () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('fala na hora quando nada está tocando, sem cancelar antes', async () => {
    const { synth, spoken } = setup();
    const { speak } = await import('../src/speech');
    speak('Estou com sede.', '');
    expect(synth.cancel).not.toHaveBeenCalled();
    expect(spoken.map((u) => u.text)).toEqual(['Estou com sede.']);
    expect(spoken[0].lang).toBe('pt-BR');
  });

  it('espera um pouco depois de cancelar uma fala em andamento', async () => {
    const { synth, spoken } = setup({ speaking: true });
    const { speak } = await import('../src/speech');
    speak('Sim', '');
    expect(synth.cancel).toHaveBeenCalled();
    expect(spoken).toHaveLength(0);
    vi.advanceTimersByTime(150);
    expect(spoken.map((u) => u.text)).toEqual(['Sim']);
  });

  it('prefere voz pt-BR instalada no aparelho', async () => {
    const voices = [
      { voiceURI: 'en', lang: 'en-US', localService: true, name: 'en' },
      { voiceURI: 'pt-net', lang: 'pt-BR', localService: false, name: 'net' },
      { voiceURI: 'pt-pt', lang: 'pt-PT', localService: true, name: 'pt' },
      { voiceURI: 'pt-local', lang: 'pt_BR', localService: true, name: 'local' },
    ];
    setup({ voices });
    const { ptVoices } = await import('../src/speech');
    expect(ptVoices().map((v) => v.voiceURI)).toEqual(['pt-local', 'pt-net', 'pt-pt']);
  });

  it('avisa quando a voz não começa', async () => {
    setup();
    const { speak, onSpeechReport } = await import('../src/speech');
    const msgs: string[] = [];
    onSpeechReport((m, ok) => { if (!ok) msgs.push(m); });
    speak('Olá', '');
    vi.advanceTimersByTime(5000);
    expect(msgs[0]).toMatch(/não saiu/);
  });

  it('não avisa quando a voz começa', async () => {
    const { spoken } = setup();
    const { speak, onSpeechReport } = await import('../src/speech');
    const msgs: string[] = [];
    onSpeechReport((m, ok) => { if (!ok) msgs.push(m); });
    speak('Olá', '');
    spoken[0].onstart?.();
    vi.advanceTimersByTime(5000);
    expect(msgs).toEqual([]);
  });

  it('explica quando o navegador bloqueia a voz', async () => {
    const { spoken } = setup();
    const { speak, onSpeechReport } = await import('../src/speech');
    const msgs: string[] = [];
    onSpeechReport((m, ok) => { if (!ok) msgs.push(m); });
    speak('Olá', '');
    spoken[0].onerror?.({ error: 'not-allowed' });
    expect(msgs[0]).toMatch(/bloqueada/);
  });
});
