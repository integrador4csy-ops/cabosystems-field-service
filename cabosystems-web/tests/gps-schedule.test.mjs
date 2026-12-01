import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = readFileSync(path.join(root, 'src/lib/gpsSchedule.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022 },
}).outputText;
const {
  isWithinGpsSchedule,
  validateGpsSchedule,
  formatGpsScheduleBadge,
  rowToGpsSchedule,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('gps schedule evaluation handles daytime, overnight and 24/7 windows', () => {
  assert.equal(
    isWithinGpsSchedule({
      scheduleEnabled: false,
      startTime: '08:00',
      endTime: '18:00',
      activeDays: [],
    }, new Date(2026, 10, 29, 3, 0)),
    true
  );

  const daytime = {
    scheduleEnabled: true,
    startTime: '08:30',
    endTime: '17:30',
    activeDays: [1, 2, 3, 4, 5],
  };
  assert.equal(isWithinGpsSchedule(daytime, new Date(2026, 10, 26, 8, 29)), false);
  assert.equal(isWithinGpsSchedule(daytime, new Date(2026, 10, 26, 8, 30)), true);
  assert.equal(isWithinGpsSchedule(daytime, new Date(2026, 10, 26, 17, 30)), false);

  assert.ok(validateGpsSchedule({
    scheduleEnabled: true,
    startTime: '08:00',
    endTime: '18:00',
    activeDays: [],
  }));
  assert.equal(
    formatGpsScheduleBadge(daytime, 'es'),
    'Lun–Vie · 08:30–17:30'
  );
  assert.equal(
    formatGpsScheduleBadge(rowToGpsSchedule(null), 'en'),
    '24/7 active'
  );
});
