import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getDevelopmentInitials, splitProjectLabel } from '../src/lib/projectLocation.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('TaskCard, TaskBoard and TasksView show development and villa project labels', () => {
  const taskCard = readFileSync(path.join(root, 'src/components/projects/TaskCard.tsx'), 'utf8');
  const taskBoard = readFileSync(path.join(root, 'src/components/projects/TaskBoard.tsx'), 'utf8');
  const tasksView = readFileSync(path.join(root, 'src/components/projects/TasksView.tsx'), 'utf8');

  assert.match(taskCard, /const shouldShowProject = showProject \?\? Boolean\(projectLabel\)/);
  assert.match(taskBoard, /showProject=\{Boolean\(projectLabels\)\}/);
  assert.match(tasksView, /showProject=\{true\}/);
});

test('splitProjectLabel extracts development initials before villa on web cards', () => {
  assert.equal(getDevelopmentInitials('Chileno Bay'), 'CB');
  assert.equal(getDevelopmentInitials('ITES Los Cabos'), 'ILC');
  assert.deepEqual(splitProjectLabel('Chileno Bay · 104'), {
    development: 'Chileno Bay',
    developmentInitials: 'CB',
    villa: '104',
  });
  assert.deepEqual(splitProjectLabel('General'), {
    development: '',
    developmentInitials: '',
    villa: 'General',
  });
});
