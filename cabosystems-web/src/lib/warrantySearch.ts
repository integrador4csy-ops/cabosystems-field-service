import type { WarrantyCase } from './warrantyApi';

export function warrantyFolio(caseNumber: number): string {
  return `GAR-${String(caseNumber).padStart(4, '0')}`;
}

/**
 * Normalizes text by removing accents/diacritics and converting to lowercase.
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Removes all non-alphanumeric characters for squashed matching (e.g. "REM-4000-SG" -> "rem4000sg").
 */
export function squashSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return normalizeSearchText(value).replace(/[^a-z0-9]/g, '');
}

/**
 * Splits text into normalized alphanumeric tokens (words/numbers).
 */
export function tokenizeSearchText(value: string | null | undefined): string[] {
  if (!value) return [];
  return normalizeSearchText(value)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Computes Levenshtein edit distance between two strings with early exit.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 999;

  const d: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = d[j];
      if (a[i - 1] === b[j - 1]) {
        d[j] = prev;
      } else {
        d[j] = 1 + Math.min(prev, d[j], d[j - 1]);
      }
      prev = temp;
    }
  }
  return d[b.length];
}

export function isNumericToken(token: string): boolean {
  return /^\d+$/.test(token);
}

/**
 * Checks if a search token matches a word in the text (exact, prefix, or typo tolerance).
 * Numeric tokens (e.g. folios, serials, ports) are matched strictly without fuzzy typo distance.
 */
export function tokenMatchesWord(token: string, word: string): boolean {
  if (word === token || word.includes(token)) return true;
  // Prefix matching for tokens of length >= 2
  if (token.length >= 2 && word.startsWith(token)) return true;

  // Never apply fuzzy edit distance to purely numeric tokens (e.g. folio 0008 vs 0003)
  if (isNumericToken(token) || isNumericToken(word)) {
    return false;
  }

  // Typo tolerance only for words with letters:
  // For tokens of length 3-5: allow distance <= 1
  if (token.length >= 3 && token.length <= 5) {
    if (Math.abs(word.length - token.length) <= 1 && levenshteinDistance(token, word) <= 1) {
      return true;
    }
  }
  // For tokens of length >= 6: allow distance <= 2
  if (token.length >= 6) {
    if (Math.abs(word.length - token.length) <= 2 && levenshteinDistance(token, word) <= 2) {
      return true;
    }
  }
  return false;
}

export interface WarrantySearchDocument {
  folio: string;
  rawFolioNumber: string;
  paddedFolioNumber: string;
  equipment: string;
  desarrollo: string;
  villa: string;
  location: string;
  serial: string;
  mac: string;
  issue: string;
  responsible: string;
  role: string;
  notes: string;
  statusText: string;
  areaText: string;
  normalizedCombined: string;
  squashedCombined: string;
  words: string[];
}

export function buildWarrantySearchDocument(item: WarrantyCase): WarrantySearchDocument {
  const folio = warrantyFolio(item.case_number);
  const rawFolioNumber = String(item.case_number);
  const paddedFolioNumber = String(item.case_number).padStart(4, '0');
  const equipment = item.equipment || '';
  const desarrollo = item.project?.desarrollo || '';
  const villa = item.project?.villa || '';
  const location = item.location || '';
  const serial = item.serial_number || '';
  const mac = item.mac_address || '';
  const issue = item.issue || '';
  const responsible = item.responsible?.nombre || '';
  const role = item.responsible?.rol || '';
  const notes = [item.last_note, ...(item.updates || []).map(u => u.note)].filter(Boolean).join(' ');
  const statusText = [
    item.status,
    ['registered', 'review'].includes(item.status) ? 'abierto open' : '',
    item.status === 'waiting' ? 'en revision in review waiting' : '',
    ['resolved', 'rejected'].includes(item.status) ? 'cerrado closed resolved rejected' : '',
  ].filter(Boolean).join(' ');
  const areaText = item.area === 'operations' ? 'compras operations purchasing' : 'operaciones supplier';

  const allStrings = [
    folio,
    rawFolioNumber,
    paddedFolioNumber,
    equipment,
    desarrollo,
    villa,
    `${desarrollo} ${villa}`,
    location,
    serial,
    mac,
    issue,
    responsible,
    role,
    notes,
    statusText,
    areaText,
  ];

  const normalizedCombined = allStrings.map(normalizeSearchText).join(' ');
  const squashedCombined = allStrings.map(squashSearchText).join('');
  const words = Array.from(new Set(tokenizeSearchText(normalizedCombined)));

  return {
    folio,
    rawFolioNumber,
    paddedFolioNumber,
    equipment,
    desarrollo,
    villa,
    location,
    serial,
    mac,
    issue,
    responsible,
    role,
    notes,
    statusText,
    areaText,
    normalizedCombined,
    squashedCombined,
    words,
  };
}

/**
 * Intelligent matcher for warranty search query against a warranty case.
 * Handles:
 * - Hyphen, space, and punctuation insensitivity (e.g. "REM-", "REM 4000", "REM-4000" matches "REM 4000-SG")
 * - Diacritic/accent insensitivity (e.g. "camara" matches "cámara")
 * - Multi-token / multi-field search (e.g. "REM Gym" or "Palmilla 4000")
 * - Squashed alphanumeric match (e.g. "GAR0008" matches "GAR-0008", "8766-705" matches "8766705806")
 * - Typo tolerance / fuzzy matching (e.g. "Palmia" matches "Palmilla")
 */
export function matchesWarrantySearch(item: WarrantyCase, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const doc = buildWarrantySearchDocument(item);
  const squashedQuery = squashSearchText(trimmed);
  const tokens = tokenizeSearchText(trimmed);

  // If query consists only of punctuation/symbols, match all
  if (!squashedQuery && tokens.length === 0) return true;

  // 1. Direct squashed substring match:
  // Handles "REM-", "REM-4000", "GAR0008", "8766705", etc.
  if (squashedQuery.length >= 2 && doc.squashedCombined.includes(squashedQuery)) {
    return true;
  }

  // 2. Token-based matching: ALL query tokens must match the case
  if (tokens.length > 0) {
    const allTokensMatch = tokens.every(token => {
      // Substring match in full normalized or squashed document
      if (doc.normalizedCombined.includes(token)) return true;
      if (doc.squashedCombined.includes(token)) return true;
      // Word prefix or fuzzy typo match
      return doc.words.some(word => tokenMatchesWord(token, word));
    });
    if (allTokensMatch) return true;
  }

  // 3. Fallback for single-digit or single-letter query (e.g. "8" matching GAR-0008)
  if (trimmed.length === 1 && (doc.rawFolioNumber === trimmed || doc.normalizedCombined.includes(trimmed.toLowerCase()))) {
    return true;
  }

  return false;
}

/**
 * Calculates a relevance score for ranking matches. Higher score = closer match.
 */
export function scoreWarrantySearch(item: WarrantyCase, query: string): number {
  const trimmed = query.trim();
  if (!trimmed) return 0;

  const doc = buildWarrantySearchDocument(item);
  const normQuery = normalizeSearchText(trimmed);
  const squashedQuery = squashSearchText(trimmed);
  const tokens = tokenizeSearchText(trimmed);

  let score = 0;

  // Exact folio match (e.g. GAR-0008 or 0008 or 8)
  const normFolio = normalizeSearchText(doc.folio);
  if (normFolio === normQuery || doc.rawFolioNumber === trimmed || doc.paddedFolioNumber === trimmed) {
    score += 5000;
  } else if (normFolio.includes(normQuery) || (squashedQuery.length >= 3 && squashSearchText(doc.folio).includes(squashedQuery))) {
    score += 3000;
  }

  // Exact or prefix equipment match
  const normEquipment = normalizeSearchText(doc.equipment);
  if (normEquipment === normQuery) {
    score += 2000;
  } else if (normEquipment.startsWith(normQuery)) {
    score += 1500;
  } else if (normEquipment.includes(normQuery)) {
    score += 1000;
  } else if (squashedQuery.length >= 3 && squashSearchText(doc.equipment).includes(squashedQuery)) {
    score += 800;
  }

  // Villa / Desarrollo match
  const normVilla = normalizeSearchText(doc.villa);
  const normDesarrollo = normalizeSearchText(doc.desarrollo);
  const normProject = `${normDesarrollo} ${normVilla}`;
  if (normProject.includes(normQuery) || normVilla.includes(normQuery)) {
    score += 700;
  }

  // Serial number / MAC match
  const normSerial = normalizeSearchText(doc.serial);
  const normMac = normalizeSearchText(doc.mac);
  if (
    normSerial.includes(normQuery) ||
    normMac.includes(normQuery) ||
    (squashedQuery.length >= 3 && (squashSearchText(doc.serial).includes(squashedQuery) || squashSearchText(doc.mac).includes(squashedQuery)))
  ) {
    score += 600;
  }

  // Location / Area match
  const normLocation = normalizeSearchText(doc.location);
  if (normLocation.includes(normQuery)) {
    score += 500;
  }

  // Responsible match
  const normResponsible = normalizeSearchText(doc.responsible);
  if (normResponsible.includes(normQuery)) {
    score += 400;
  }

  // Issue match
  const normIssue = normalizeSearchText(doc.issue);
  if (normIssue.includes(normQuery)) {
    score += 300;
  }

  // Token level scoring
  for (const token of tokens) {
    if (token.length <= 1) continue;
    if (normEquipment.includes(token)) score += 200;
    if (normFolio.includes(token)) score += 200;
    if (normVilla.includes(token) || normDesarrollo.includes(token)) score += 150;
    if (normSerial.includes(token) || normMac.includes(token)) score += 150;
    if (normLocation.includes(token)) score += 100;
    if (normResponsible.includes(token)) score += 80;
    if (normIssue.includes(token)) score += 50;
  }

  return score;
}

export type WarrantyTabFilter = 'all' | 'open' | 'waiting' | 'closed';

/**
 * Filters and sorts warranty cases using the intelligent search engine.
 */
export function filterAndSortWarrantyCases(
  cases: WarrantyCase[],
  query: string,
  filter: WarrantyTabFilter = 'all'
): WarrantyCase[] {
  const filtered = cases.filter(item => {
    if (filter === 'open' && !['registered', 'review'].includes(item.status)) return false;
    if (filter === 'waiting' && item.status !== 'waiting') return false;
    if (filter === 'closed' && !['resolved', 'rejected'].includes(item.status)) return false;
    if (!query.trim()) return true;
    return matchesWarrantySearch(item, query);
  });

  const trimmed = query.trim();
  if (!trimmed) {
    return filtered;
  }

  // Sort by relevance score descending, then by case_number descending
  return filtered.toSorted((a, b) => {
    const scoreA = scoreWarrantySearch(a, trimmed);
    const scoreB = scoreWarrantySearch(b, trimmed);
    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }
    return (b.case_number || 0) - (a.case_number || 0);
  });
}
