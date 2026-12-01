import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyBulkPatchToTasks,
  applyBulkStatusToTasks,
  areAllGroupTasksSelected,
  getSelectableTaskIds,
  pruneSelectedTaskIds,
  toggleGroupTaskSelection,
  toggleTaskSelection,
} from '../src/lib/taskSelection.ts';

test('getSelectableTaskIds filters visible tasks by permission callback', () => {
  const tasks = [
    { id: 't1', editable: true },
    { id: 't2', editable: false },
    { id: 't3', editable: true },
  ];
  assert.deepEqual(getSelectableTaskIds(tasks, (t) => t.editable), ['t1', 't3']);
});

test('pruneSelectedTaskIds keeps only still-visible selectable IDs', () => {
  const selected = new Set(['t1', 't2', 't3']);
  const pruned = pruneSelectedTaskIds(selected, ['t2', 't4']);
  assert.deepEqual(Array.from(pruned), ['t2']);
});

test('toggleTaskSelection adds and removes task IDs', () => {
  const s1 = toggleTaskSelection(new Set(), 't1');
  assert.deepEqual(Array.from(s1), ['t1']);
  const s2 = toggleTaskSelection(s1, 't1');
  assert.deepEqual(Array.from(s2), []);
});

test('toggleGroupTaskSelection selects all in group when partially selected, then clears group', () => {
  const start = new Set(['other', 'p1']);
  const afterSelect = toggleGroupTaskSelection(start, ['p1', 'p2', 'p3']);
  assert.equal(areAllGroupTasksSelected(afterSelect, ['p1', 'p2', 'p3']), true);
  assert.equal(afterSelect.has('other'), true);

  const afterClear = toggleGroupTaskSelection(afterSelect, ['p1', 'p2', 'p3']);
  assert.equal(areAllGroupTasksSelected(afterClear, ['p1', 'p2', 'p3']), false);
  assert.equal(afterClear.has('other'), true);
  assert.equal(afterClear.has('p1'), false);
});

test('applyBulkStatusToTasks updates only the specified IDs', () => {
  const tasks = [
    { id: 't1', estatus: 'pendiente' },
    { id: 't2', estatus: 'en_proceso' },
    { id: 't3', estatus: 'pendiente' },
  ];
  const updated = applyBulkStatusToTasks(tasks, ['t1', 't3'], 'completada');
  assert.deepEqual(
    updated.map((t) => [t.id, t.estatus]),
    [
      ['t1', 'completada'],
      ['t2', 'en_proceso'],
      ['t3', 'completada'],
    ],
  );
});

test('applyBulkPatchToTasks updates priority only on targeted IDs', () => {
  const tasks = [
    { id: 't1', estatus: 'pendiente', prioridad: 'media' },
    { id: 't2', estatus: 'en_proceso', prioridad: 'baja' },
  ];
  const updated = applyBulkPatchToTasks(tasks, ['t2'], { prioridad: 'alta' });
  assert.deepEqual(
    updated.map((t) => [t.id, t.prioridad]),
    [
      ['t1', 'media'],
      ['t2', 'alta'],
    ],
  );
});
