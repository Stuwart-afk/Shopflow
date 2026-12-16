import { describe, expect, it } from 'vitest';
import {
  describePhPlate,
  formatPhPlateInput,
  isValidPhPlate,
  normalizePhPlate,
} from './plate-number.js';

describe('PH 4-Wheel Plate Number Formatter & Validator', () => {
  it('auto-hyphenates standard, legacy, vanity, and conduction plates keystroke-by-keystroke', () => {
    // Standard 3L+4D
    expect(formatPhPlateInput('ncs')).toBe('NCS');
    expect(formatPhPlateInput('ncs3')).toBe('NCS-3');
    expect(formatPhPlateInput('ncs3463')).toBe('NCS-3463');
    expect(formatPhPlateInput('ncs34639')).toBe('NCS-3463');

    // Legacy 3L+3D & Vanity 3L+2D
    expect(formatPhPlateInput('abc12')).toBe('ABC-12');
    expect(formatPhPlateInput('abc123')).toBe('ABC-123');

    // 2-letter conduction sticker
    expect(formatPhPlateInput('yx')).toBe('YX');
    expect(formatPhPlateInput('yx4')).toBe('YX-4');
    expect(formatPhPlateInput('yx4821')).toBe('YX-4821');

    // Modern 6-char conduction sticker
    expect(formatPhPlateInput('c1')).toBe('C1');
    expect(formatPhPlateInput('c1a')).toBe('C1-A');
    expect(formatPhPlateInput('c1a234')).toBe('C1-A234');
    expect(formatPhPlateInput('c1a2345')).toBe('C1-A234');
  });

  it('prevents backspace traps when deleting across the hyphen', () => {
    expect(formatPhPlateInput('NCS-')).toBe('NCS');
    expect(formatPhPlateInput('YX-')).toBe('YX');
    expect(formatPhPlateInput('C1-')).toBe('C1');
    // User typed YX, backspaced before 4, then typed A1 -> switches smoothly to 3L+1D
    expect(formatPhPlateInput('YXA1')).toBe('YXA-1');
  });

  it('normalizes pasted values with spaces, lowercase, or extra hyphens', () => {
    expect(normalizePhPlate(' ncs 3463 ')).toBe('NCS-3463');
    expect(normalizePhPlate('c1 a234')).toBe('C1-A234');
    expect(normalizePhPlate('yx  4821')).toBe('YX-4821');
  });

  it('returns descriptive labels for valid 4-wheel PH plates', () => {
    expect(describePhPlate('NCS-3463')).toEqual({
      normalized: 'NCS-3463',
      isValid: true,
      label: 'Standard LTO plate',
    });
    expect(describePhPlate('ABC-123')).toEqual({
      normalized: 'ABC-123',
      isValid: true,
      label: "Legacy / Gov't LTO plate",
    });
    expect(describePhPlate('ABC-12')).toEqual({
      normalized: 'ABC-12',
      isValid: true,
      label: 'Special / Vanity LTO plate',
    });
    expect(describePhPlate('YX-4821')).toEqual({
      normalized: 'YX-4821',
      isValid: true,
      label: 'Conduction sticker',
    });
    expect(describePhPlate('C1-A234')).toEqual({
      normalized: 'C1-A234',
      isValid: true,
      label: 'Conduction sticker',
    });
  });

  it('rejects incomplete, motorcycle, MV file, and digit-only inputs', () => {
    for (const invalid of [
      '',
      'AB',
      'A1',
      'ABC',
      'ABC-1',
      'YX-123',
      'C1-A23',
      '123-ABC',
      '1301-123456',
      '1234',
    ]) {
      expect(isValidPhPlate(invalid)).toBe(false);
    }
  });
});
