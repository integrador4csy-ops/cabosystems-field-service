const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function loadProjectLocation() {
  const filePath = path.join(__dirname, '..', 'lib', 'projectLocation.ts');
  const source = fs.readFileSync(filePath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'module', outputText);
  fn(mod.exports, mod);
  return mod.exports;
}

const {
  getDevelopmentInitials,
  getTaskProjectLocation,
  formatCompactProjectLocation,
  buildDevelopmentGroupedProjectOptions,
} = loadProjectLocation();

test('getDevelopmentInitials creates compact scannable initials across development patterns', () => {
  assert.equal(getDevelopmentInitials('Chileno Bay'), 'CB');
  assert.equal(getDevelopmentInitials('ITES Los Cabos'), 'ILC');
  assert.equal(getDevelopmentInitials('Puerto Los Cabos'), 'PLC');
  assert.equal(getDevelopmentInitials('Cabo del Sol'), 'CDS');
  assert.equal(getDevelopmentInitials('San José'), 'SJ');
  assert.equal(getDevelopmentInitials('Palmilla'), 'PAL');
  assert.equal(getDevelopmentInitials('CB'), 'CB');
  assert.equal(getDevelopmentInitials('Club de Golf Palmilla'), 'CGP');
  assert.equal(getDevelopmentInitials(''), '');
  assert.equal(getDevelopmentInitials(null), '');
});

test('getTaskProjectLocation and formatCompactProjectLocation place development initials before villa', () => {
  assert.deepEqual(
    getTaskProjectLocation({ desarrollo: 'Chileno Bay', villa: '104' }),
    { villa: '104', development: 'Chileno Bay', developmentInitials: 'CB' },
  );
  assert.equal(
    formatCompactProjectLocation({ desarrollo: 'Chileno Bay', villa: '104' }),
    'CB · 104',
  );
  assert.equal(
    formatCompactProjectLocation({ desarrollo: 'ITES Los Cabos', unidad: 'Edificio B' }),
    'ILC · Edificio B',
  );
  assert.equal(
    formatCompactProjectLocation({ desarrollo: 'Chileno Bay', villa: '' }),
    'Chileno Bay',
  );
  assert.equal(
    formatCompactProjectLocation({ villa: 'Villa 12' }),
    'Villa 12',
  );
  assert.equal(formatCompactProjectLocation(null), '');
});

test('buildDevelopmentGroupedProjectOptions groups villas by development with dev-level filter options', () => {
  const options = buildDevelopmentGroupedProjectOptions(
    [
      { id: 'v2', desarrollo: 'ITES Los Cabos', villa: 'PH1' },
      { id: 'v10', desarrollo: 'Chileno Bay', villa: '104' },
      { id: 'v3', desarrollo: 'Chileno Bay', villa: '12' },
    ],
    {
      allVillas: 'All villas',
      generalOnly: 'No villa (General)',
      allInDevelopment: 'All',
    },
    true,
  );

  assert.deepEqual(
    options.map((item) => [item.value, item.group || null, item.label]),
    [
      ['all', null, 'All villas'],
      ['general', null, 'No villa (General)'],
      ['dev:Chileno Bay', 'Chileno Bay', 'Chileno Bay (All)'],
      ['v3', 'Chileno Bay', '12'],
      ['v10', 'Chileno Bay', '104'],
      ['dev:ITES Los Cabos', 'ITES Los Cabos', 'ITES Los Cabos (All)'],
      ['v2', 'ITES Los Cabos', 'PH1'],
    ],
  );
  assert.equal(options[3].selectedLabel, 'CB · 12');
  assert.match(options[6].keywords, /ITES Los Cabos ILC PH1/);
});
