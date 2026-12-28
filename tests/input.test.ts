import { describe, expect, it } from 'vitest';
import { DwellTimer, SteadyTarget } from '../src/dwell';
import { ScanCycler } from '../src/scan';
import { DEFAULT_SETTINGS, loadSettings, normalize, saveSettings } from '../src/settings';

describe('seleção por tempo', () => {
  it('escolhe depois do tempo e mostra o preenchimento', () => {
    const d = new DwellTimer(1500);
    expect(d.update(2, 0).selected).toBeNull();
    expect(d.update(2, 750).progress).toBeCloseTo(0.5);
    expect(d.update(2, 1500).selected).toBe(2);
  });

  it('dá tempo de ler antes de começar a encher', () => {
    const d = new DwellTimer(1000, 600);
    d.update(1, 0);
    expect(d.update(1, 500).progress).toBe(0);
    expect(d.update(1, 1100).progress).toBeCloseTo(0.5);
    expect(d.update(1, 1600).selected).toBe(1);
  });

  it('depois de escolher, só escolhe de novo depois de voltar ao centro', () => {
    const d = new DwellTimer(1000);
    d.update(1, 0);
    expect(d.update(1, 1000).selected).toBe(1);
    expect(d.update(1, 5000).waitingCenter).toBe(true);
    // Ir direto para outro canto não basta.
    d.update(2, 5100);
    expect(d.update(2, 7000).selected).toBeNull();
    // Passando pelo centro, volta a valer.
    d.update(null, 7100);
    d.update(2, 7200);
    expect(d.update(2, 8200).selected).toBe(2);
  });

  it('mudar de botão recomeça a contagem', () => {
    const d = new DwellTimer(1000);
    d.update(0, 0);
    d.update(1, 900);
    expect(d.update(1, 1500).selected).toBeNull();
    expect(d.update(1, 1900).selected).toBe(1);
  });

  it('escolha por outro meio também espera o centro', () => {
    const d = new DwellTimer(1000);
    d.update(0, 0);
    d.consume();
    expect(d.update(0, 2000).selected).toBeNull();
    d.update(null, 2100);
    d.update(0, 2200);
    expect(d.update(0, 3200).selected).toBe(0);
  });
});

describe('alvo firme (Tobii)', () => {
  it('um salto curto para fora não tira o alvo, nem conta como volta ao centro', () => {
    const s = new SteadyTarget(200);
    s.update(1, 0);
    expect(s.update(1, 200)).toBe(1);
    expect(s.update(null, 300)).toBe(1);
    expect(s.update(1, 400)).toBe(1);
    expect(s.update(null, 500)).toBe(1);
    expect(s.update(null, 700)).toBeNull();
  });
  it('troca de botão só depois de o olhar ficar no novo', () => {
    const s = new SteadyTarget(200);
    s.update(0, 0); s.update(0, 200);
    expect(s.update(1, 250)).toBe(0);
    expect(s.update(2, 400)).toBe(0);
    expect(s.update(2, 600)).toBe(2);
  });
  it('o modo fica guardado', () => {
    expect(normalize({ inputMode: 'tobii' }).inputMode).toBe('tobii');
  });
});

describe('varredura', () => {
  it('percorre os cantos em sentido horário', () => {
    const s = new ScanCycler();
    expect([s.current, s.next(), s.next(), s.next(), s.next()]).toEqual([0, 1, 3, 2, 0]);
  });
  it('escolher devolve o canto aceso e recomeça', () => {
    const s = new ScanCycler();
    s.next(); s.next();
    expect(s.select()).toBe(3);
    expect(s.current).toBe(0);
  });
});

describe('ajustes', () => {
  it('valores inválidos voltam ao padrão ou ao limite', () => {
    const s = normalize({ dwellMs: 50, scanMs: 'x', inputMode: 'foo', phrases: { temperatura: ['', 'Coceira', 3] } });
    expect(s.dwellMs).toBe(500);
    expect(s.scanMs).toBe(DEFAULT_SETTINGS.scanMs);
    expect(s.inputMode).toBe('gaze');
    expect(s.phrases.temperatura).toEqual(['Estou com frio.', 'Coceira', 'Está calor.']);
  });
  it('guarda e lê de volta', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const s = normalize({ dwellMs: 2000, inputMode: 'scan' });
    saveSettings(store, s);
    expect(loadSettings(store)).toEqual(s);
  });
  it('texto corrompido não quebra o app', () => {
    const store = { getItem: () => '{oops', setItem: () => {} };
    expect(loadSettings(store)).toEqual(normalize({}));
  });
});

describe('perfis com e sem óculos', async () => {
  const { setGlasses, storeModel } = await import('../src/settings');
  const row = (n: number) => Array.from({ length: 11 }, () => n);
  const eye11 = Array.from({ length: 11 }, (_, i) => Array.from({ length: 11 }, (_, j) => (i === j ? 1 : 0)));
  const fake = (n: number) => ({ centroids: [row(n), row(n), row(n), row(n), row(n)], inv: eye11, maxDist: 4, fv: 3 });

  it('cada perfil guarda a sua calibração', () => {
    let s = normalize({});
    s = storeModel(s, fake(1));
    s = setGlasses(s, true);
    expect(s.gazeModel).toBeNull();
    s = storeModel(s, fake(2));
    expect(setGlasses(s, false).gazeModel?.centroids[0][0]).toBe(1);
    expect(setGlasses(s, true).gazeModel?.centroids[0][0]).toBe(2);
    const back = normalize(JSON.parse(JSON.stringify(s)));
    expect(back.glasses).toBe(true);
    expect(back.gazeModel?.centroids[0][0]).toBe(2);
  });

  it('a calibração de antes dos perfis não se perde', () => {
    const s = normalize({ gazeModel: fake(7) });
    expect(s.gazeModels.sem?.centroids[0][0]).toBe(7);
    expect(s.gazeModel?.centroids[0][0]).toBe(7);
  });
});

describe('celular em pé e deitado', async () => {
  const { setProfile, storeModel } = await import('../src/settings');
  const row = (n: number) => Array.from({ length: 11 }, () => n);
  const eye11 = Array.from({ length: 11 }, (_, i) => Array.from({ length: 11 }, (_, j) => (i === j ? 1 : 0)));
  const fake = (n: number) => ({ centroids: [row(n), row(n), row(n), row(n), row(n)], inv: eye11, maxDist: 4 });
  it('cada posição tem a sua calibração e a posição não é guardada', () => {
    let s = storeModel(normalize({}), fake(1));
    s = setProfile(s, false, true);
    expect(s.gazeModel).toBeNull();
    s = storeModel(s, fake(3));
    expect(setProfile(s, false, false).gazeModel?.centroids[0][0]).toBe(1);
    expect(setProfile(s, false, true).gazeModel?.centroids[0][0]).toBe(3);
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    saveSettings(store, s);
    expect(JSON.parse(mem.get('olhar.ajustes.v1')!).landscape).toBeUndefined();
  });
});
