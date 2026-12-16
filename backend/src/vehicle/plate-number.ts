export const PH_PLATE_REGEX =
  /^(?:[A-Z]{3}-\d{2,4}|[A-Z]{2}-\d{4}|[A-Z]\d-[A-Z]\d{3})$/;

export const PH_PLATE_ERROR_MESSAGE =
  'Enter a valid PH plate or conduction sticker (e.g., NCS-3463, ABC-123, YX-4821, C1-A234)';

export type PhPlateDescription = {
  normalized: string;
  isValid: boolean;
  label: string | null;
};

/**
 * Formats user-typed Philippine 4-wheel plate numbers and conduction stickers,
 * inserting a hyphen only once the trailing segment begins so backspace never traps.
 */
export function formatPhPlateInput(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^\d+/, '');

  if (!cleaned) return '';

  // Modern 6-character conduction sticker: C1-A234
  if (/^[A-Z]\d/.test(cleaned)) {
    const prefix = cleaned.slice(0, 2);
    const rest = cleaned.slice(2).replace(/^\d+/, '');
    if (!rest) return prefix;
    const midLetter = rest[0];
    const digits = rest.slice(1).replace(/\D/g, '').slice(0, 3);
    return `${prefix}-${midLetter}${digits}`;
  }

  // Standard (ABC-1234), legacy/gov't (ABC-123), or special/vanity (ABC-12) LTO plate
  if (/^[A-Z]{3}/.test(cleaned)) {
    const letters = cleaned.slice(0, 3);
    const digits = cleaned.slice(3).replace(/\D/g, '').slice(0, 4);
    return digits.length > 0 ? `${letters}-${digits}` : letters;
  }

  // 2-letter conduction sticker: YX-4821
  if (/^[A-Z]{2}\d/.test(cleaned)) {
    const letters = cleaned.slice(0, 2);
    const digits = cleaned.slice(2).replace(/\D/g, '').slice(0, 4);
    return `${letters}-${digits}`;
  }

  return cleaned;
}

export function normalizePhPlate(raw: string): string {
  return formatPhPlateInput(raw);
}

export function isValidPhPlate(raw: string): boolean {
  return PH_PLATE_REGEX.test(normalizePhPlate(raw));
}

export function describePhPlate(raw: string): PhPlateDescription {
  const normalized = normalizePhPlate(raw);
  if (/^[A-Z]{3}-\d{4}$/.test(normalized)) {
    return { normalized, isValid: true, label: 'Standard LTO plate' };
  }
  if (/^[A-Z]{3}-\d{3}$/.test(normalized)) {
    return { normalized, isValid: true, label: "Legacy / Gov't LTO plate" };
  }
  if (/^[A-Z]{3}-\d{2}$/.test(normalized)) {
    return { normalized, isValid: true, label: 'Special / Vanity LTO plate' };
  }
  if (/^(?:[A-Z]{2}-\d{4}|[A-Z]\d-[A-Z]\d{3})$/.test(normalized)) {
    return { normalized, isValid: true, label: 'Conduction sticker' };
  }
  return { normalized, isValid: false, label: null };
}
