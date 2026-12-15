import { LOGRADOURO_BLINK_MS, shouldBlinkLogradouro } from '../../src/utils/logradouroBlink.js';

describe('shouldBlinkLogradouro', () => {
  it('never blinks on the first value shown', () => {
    expect(shouldBlinkLogradouro(null, 'RUA A')).toBe(false);
  });

  it('blinks when the shown street changes, placeholder included', () => {
    expect(shouldBlinkLogradouro('RUA A', 'RUA B')).toBe(true);
    expect(shouldBlinkLogradouro('RUA A', '—')).toBe(true);
    expect(shouldBlinkLogradouro('—', 'RUA A')).toBe(true);
  });

  it('does not blink when the street is the same', () => {
    expect(shouldBlinkLogradouro('RUA A', 'RUA A')).toBe(false);
  });

  it('lasts 600 ms like the legacy card-blink', () => {
    expect(LOGRADOURO_BLINK_MS).toBe(600);
  });
});
