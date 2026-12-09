import { describe, expect, it } from 'vitest';
import { voiceGender } from '../src/speech';

describe('voz feminina', () => {
  it('reconhece vozes femininas e masculinas comuns', () => {
    expect(voiceGender({ name: 'Luciana' })).toBe('f');
    expect(voiceGender({ name: 'Luciana (Melhorada)' })).toBe('f');
    expect(voiceGender({ name: 'Google português do Brasil' })).toBe('f');
    expect(voiceGender({ name: 'Microsoft Francisca Online (Natural) - Portuguese (Brazil)' })).toBe('f');
    expect(voiceGender({ name: 'Felipe' })).toBe('m');
    expect(voiceGender({ name: 'Microsoft Antonio Online (Natural) - Portuguese (Brazil)' })).toBe('m');
    expect(voiceGender({ name: 'Female voice' })).toBe('f');
    expect(voiceGender({ name: 'Português Brasil' })).toBe('?');
  });
});
