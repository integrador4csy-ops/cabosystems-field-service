const STOP_WORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'los',
  'el',
  'y',
  'e',
  'en',
  'the',
  'of',
  'and',
]);

/**
 * Generates compact uppercase initials for a development name so villa identifiers stand out clearly.
 */
export function getDevelopmentInitials(name?: string | null): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return '';

  const normalized = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const words = normalized.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length === 0) return '';

  if (words.length === 1) {
    const word = words[0].toUpperCase();
    return word.length <= 4 ? word : word.slice(0, 3);
  }

  let selectedWords = words;
  if (words.length > 3) {
    const meaningful = words.filter((word) => !STOP_WORDS.has(word.toLowerCase()));
    if (meaningful.length >= 2) {
      selectedWords = meaningful;
    }
  }

  return selectedWords
    .slice(0, 4)
    .map((word) => word[0].toUpperCase())
    .join('');
}

export function splitProjectLabel(projectLabel?: string | null): {
  development: string;
  developmentInitials: string;
  villa: string;
} {
  const raw = (projectLabel || '').trim();
  if (!raw) return { development: '', developmentInitials: '', villa: '' };

  const separatorIndex = raw.indexOf('·');
  if (separatorIndex === -1) {
    return { development: '', developmentInitials: '', villa: raw };
  }

  const development = raw.slice(0, separatorIndex).trim();
  const villa = raw.slice(separatorIndex + 1).trim();
  return {
    development,
    developmentInitials: getDevelopmentInitials(development),
    villa,
  };
}
