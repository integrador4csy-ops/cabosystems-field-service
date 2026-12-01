import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const searchSource = readFileSync(new URL('../src/lib/warrantySearch.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(searchSource, { compilerOptions: { module: ts.ModuleKind.ES2022 } }).outputText;
const {
  matchesWarrantySearch,
  filterAndSortWarrantyCases,
  normalizeSearchText,
  squashSearchText,
  tokenMatchesWord,
  scoreWarrantySearch,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const mockCases = [
  {
    id: 'c-1',
    case_number: 3,
    equipment: 'REM 4000-SG',
    location: 'Bath H. Master',
    serial_number: '8766705806',
    mac_address: null,
    issue: 'Falla de audio y distorsión',
    responsible_id: 'u-carlos',
    status: 'resolved',
    area: 'supplier',
    warranty_until: '2026-11-20',
    last_note: 'Enviado a garantía de fábrica',
    created_at: '2026-11-18T10:00:00Z',
    updated_at: '2026-11-18T10:00:00Z',
    closed_at: '2026-11-18T12:00:00Z',
    project_id: 'p-palmilla',
    project: { id: 'p-palmilla', villa: 'Deason', desarrollo: 'Palmilla Caleta' },
    responsible: { id: 'u-carlos', nombre: 'Carlos Jesus Fregoso Zapata', email: 'carlos@cabosystems.com', rol: 'Auxiliar Integración', avatar_url: null },
    updates: [{ id: 'up-1', case_id: 'c-1', actor_id: 'u-carlos', status: 'resolved', note: 'Reemplazo solicitado', created_at: '2026-11-18T11:00:00Z', actor: null }],
  },
  {
    id: 'c-2',
    case_number: 5,
    equipment: 'REM 4000-SG',
    location: 'Gym',
    serial_number: '99881122',
    mac_address: '00:11:22:33:44:55',
    issue: 'No enciende',
    responsible_id: 'u-carlos',
    status: 'resolved',
    area: 'supplier',
    warranty_until: null,
    last_note: '',
    created_at: '2026-11-18T10:30:00Z',
    updated_at: '2026-11-18T10:30:00Z',
    closed_at: '2026-11-18T12:00:00Z',
    project_id: 'p-palmilla',
    project: { id: 'p-palmilla', villa: 'Deason', desarrollo: 'Palmilla Caleta' },
    responsible: { id: 'u-carlos', nombre: 'Carlos Jesus Fregoso Zapata', email: 'carlos@cabosystems.com', rol: 'Auxiliar Integración', avatar_url: null },
    updates: [],
  },
  {
    id: 'c-3',
    case_number: 8,
    equipment: 'Episode',
    location: 'Great room',
    serial_number: '8766705806',
    mac_address: null,
    issue: 'No prende',
    responsible_id: 'u-admin',
    status: 'registered',
    area: 'supplier',
    warranty_until: '2026-11-18',
    last_note: '',
    created_at: '2026-11-18T13:00:00Z',
    updated_at: '2026-11-18T13:00:00Z',
    closed_at: null,
    project_id: 'p-chileno',
    project: { id: 'p-chileno', villa: '104', desarrollo: 'Chileno Bay' },
    responsible: { id: 'u-admin', nombre: 'Administrator Test', email: 'admin@cabosystems.com', rol: 'admin', avatar_url: null },
    updates: [],
  },
];

test('matches REM- against REM 4000-SG (hyphen tolerance)', () => {
  assert.equal(matchesWarrantySearch(mockCases[0], 'REM-'), true);
  assert.equal(matchesWarrantySearch(mockCases[1], 'REM-'), true);
  assert.equal(matchesWarrantySearch(mockCases[2], 'REM-'), false);
});

test('matches REM 4000 and REM-4000 against REM 4000-SG', () => {
  assert.equal(matchesWarrantySearch(mockCases[0], 'REM 4000'), true);
  assert.equal(matchesWarrantySearch(mockCases[0], 'REM-4000'), true);
  assert.equal(matchesWarrantySearch(mockCases[0], 'REM4000'), true);
  assert.equal(matchesWarrantySearch(mockCases[2], 'REM-4000'), false);
});

test('matches folio in multiple formats (GAR-0008, GAR0008, 0008, 8)', () => {
  assert.equal(matchesWarrantySearch(mockCases[2], 'GAR-0008'), true);
  assert.equal(matchesWarrantySearch(mockCases[2], 'GAR0008'), true);
  assert.equal(matchesWarrantySearch(mockCases[2], 'GAR 0008'), true);
  assert.equal(matchesWarrantySearch(mockCases[2], '0008'), true);
  assert.equal(matchesWarrantySearch(mockCases[2], '8'), true);
  assert.equal(matchesWarrantySearch(mockCases[0], 'GAR-0008'), false);
});

test('matches multi-field tokens (AND search across fields)', () => {
  // Equipment + Location
  assert.equal(matchesWarrantySearch(mockCases[1], 'REM Gym'), true);
  assert.equal(matchesWarrantySearch(mockCases[0], 'REM Gym'), false);

  // Villa + Issue
  assert.equal(matchesWarrantySearch(mockCases[2], 'Chileno no prende'), true);
  assert.equal(matchesWarrantySearch(mockCases[0], 'Chileno no prende'), false);

  // Responsible + Location
  assert.equal(matchesWarrantySearch(mockCases[0], 'Carlos Bath Master'), true);
});

test('matches accents and diacritics', () => {
  assert.equal(matchesWarrantySearch(mockCases[0], 'garantia'), true);
  assert.equal(matchesWarrantySearch(mockCases[0], 'distorsion'), true);
});

test('matches serial number with hyphens or spaces', () => {
  assert.equal(matchesWarrantySearch(mockCases[0], '8766-705-806'), true);
  assert.equal(matchesWarrantySearch(mockCases[0], '8766 705'), true);
  assert.equal(matchesWarrantySearch(mockCases[1], '8766'), false);
});

test('matches MAC address without colons', () => {
  assert.equal(matchesWarrantySearch(mockCases[1], '001122334455'), true);
  assert.equal(matchesWarrantySearch(mockCases[1], '00:11:22'), true);
});

test('matches minor typos with fuzzy tolerance', () => {
  assert.equal(matchesWarrantySearch(mockCases[0], 'Palmia'), true); // Palmilla
  assert.equal(matchesWarrantySearch(mockCases[2], 'Chilno'), true); // Chileno
  assert.equal(matchesWarrantySearch(mockCases[2], 'Episod'), true); // Episode
});

test('filterAndSortWarrantyCases respects tab filter and orders by relevance', () => {
  // Query "REM-" on tab "all" returns the 2 REM cases
  const allResults = filterAndSortWarrantyCases(mockCases, 'REM-', 'all');
  assert.equal(allResults.length, 2);
  assert.equal(allResults[0].equipment, 'REM 4000-SG');

  // Query "REM-" on tab "open" returns 0 (since both are resolved/closed)
  const openResults = filterAndSortWarrantyCases(mockCases, 'REM-', 'open');
  assert.equal(openResults.length, 0);

  // Query "REM-" on tab "closed" returns 2
  const closedResults = filterAndSortWarrantyCases(mockCases, 'REM-', 'closed');
  assert.equal(closedResults.length, 2);

  // Query "0008" returns case 8 at the top
  const folioResults = filterAndSortWarrantyCases(mockCases, '0008', 'all');
  assert.equal(folioResults.length, 1);
  assert.equal(folioResults[0].case_number, 8);
});
