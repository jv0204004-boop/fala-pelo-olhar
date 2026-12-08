import { describe, expect, it } from 'vitest';
import { DwellTimer } from '../src/dwell';
import { ScanCycler } from '../src/scan';
import { DEFAULT_SETTINGS, loadSettings, normalize, saveSettings } from '../src/settings';

describe('seleção por tempo', () => {
  it('escolhe depois do tempo e mostra o preenchimento', () => {
    const d = new DwellTimer(1500);
    expect(d.update(2, 0).selected).toBeNull();
    expect(d.update(2, 750).progress).toBeCloseTo(0.5);
    expect(d.update(2, 1500).selected).toBe(2);
  });

  it('não escolhe de novo sem sair do botão', () => {
    const d = new DwellTimer(1000);
    d.update(1, 0);
    expect(d.update(1, 1000).selected).toBe(1);
    expect(d.update(1, 5000).selected).toBeNull();
    d.update(null, 5100);
    d.update(1, 5200);
    expect(d.update(1, 6200).selected).toBe(1);
  });

  it('mudar de botão recomeça a contagem', () => {
    const d = new DwellTimer(1000);
    d.update(0, 0);
    d.update(1, 900);
    expect(d.update(1, 1500).selected).toBeNull();
    expect(d.update(1, 1900).selected).toBe(1);
  });

  it('escolha por outro meio trava até sair', () => {
    const d = new DwellTimer(1000);
    d.update(0, 0);
    d.consume();
    expect(d.update(0, 2000).selected).toBeNull();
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
    expect(s.inputMode).toBe('mouse');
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
