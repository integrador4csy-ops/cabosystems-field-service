import type { Tarea } from '../types/projects';

/** Return IDs of visible tasks the current user is allowed to update in bulk. */
export function getSelectableTaskIds<T extends { id: string }>(
  tasks: readonly T[],
  canSelect: (task: T) => boolean,
): string[] {
  return tasks.filter(canSelect).map((task) => task.id);
}

/** Drop task IDs that are no longer visible or eligible for selection. */
export function pruneSelectedTaskIds(
  selectedIds: ReadonlySet<string>,
  selectableIds: readonly string[],
): Set<string> {
  const allowed = new Set(selectableIds);
  const next = new Set<string>();
  for (const id of selectedIds) {
    if (allowed.has(id)) next.add(id);
  }
  return next;
}

/** Toggle a single task ID inside the selected ID set. */
export function toggleTaskSelection(
  selectedIds: ReadonlySet<string>,
  taskId: string,
): Set<string> {
  const next = new Set(selectedIds);
  if (next.has(taskId)) next.delete(taskId);
  else next.add(taskId);
  return next;
}

/** Check whether every eligible ID in a group is currently selected. */
export function areAllGroupTasksSelected(
  selectedIds: ReadonlySet<string>,
  groupIds: readonly string[],
): boolean {
  return groupIds.length > 0 && groupIds.every((id) => selectedIds.has(id));
}

/** Select all eligible group IDs unless all of them are already selected, in which case clear them. */
export function toggleGroupTaskSelection(
  selectedIds: ReadonlySet<string>,
  groupIds: readonly string[],
): Set<string> {
  const next = new Set(selectedIds);
  if (groupIds.length === 0) return next;
  if (areAllGroupTasksSelected(selectedIds, groupIds)) {
    for (const id of groupIds) next.delete(id);
  } else {
    for (const id of groupIds) next.add(id);
  }
  return next;
}

/** Apply an optimistic patch to all tasks included in updatedIds. */
export function applyBulkPatchToTasks<T extends { id: string }>(
  tasks: readonly T[],
  updatedIds: readonly string[],
  patch: NoInfer<Partial<T>>,
): T[] {
  const updatedSet = new Set(updatedIds);
  if (updatedSet.size === 0) return [...tasks];
  return tasks.map((task) => (updatedSet.has(task.id) ? { ...task, ...patch } : task));
}

/** Apply an optimistic status update to all tasks included in updatedIds. */
export function applyBulkStatusToTasks<T extends { id: string; estatus: Tarea['estatus'] }>(
  tasks: readonly T[],
  updatedIds: readonly string[],
  estatus: Tarea['estatus'],
): T[] {
  return applyBulkPatchToTasks(tasks, updatedIds, { estatus } as Partial<T>);
}
