import { useCallback, useMemo, useState } from 'react';
import { bulkUpdateTaskPriority, bulkUpdateTaskStatus } from '../lib/projectsApi';
import {
  areAllGroupTasksSelected,
  getSelectableTaskIds,
  pruneSelectedTaskIds,
  toggleGroupTaskSelection,
  toggleTaskSelection,
} from '../lib/taskSelection';
import type { Tarea } from '../types/projects';

interface UseTaskBulkSelectionOptions<T extends { id: string }> {
  tasks: readonly T[];
  canSelectTask: (task: T) => boolean;
  canEditPriorityTask?: (task: T) => boolean;
  onOptimisticUpdate?: (
    updatedIds: readonly string[],
    patch: Partial<Pick<Tarea, 'estatus' | 'prioridad'>>,
  ) => void;
  onReload: () => Promise<void> | void;
  statusErrorMessage: string;
  priorityErrorMessage: string;
}

/** Manage always-visible multi-task selection and bulk status/priority updates. */
export function useTaskBulkSelection<T extends { id: string }>({
  tasks,
  canSelectTask,
  canEditPriorityTask,
  onOptimisticUpdate,
  onReload,
  statusErrorMessage,
  priorityErrorMessage,
}: UseTaskBulkSelectionOptions<T>) {
  const [rawSelectedIds, setRawSelectedIds] = useState<Set<string>>(new Set());
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectableIds = useMemo(
    () => getSelectableTaskIds(tasks, canSelectTask),
    [tasks, canSelectTask],
  );
  const selectableSet = useMemo(() => new Set(selectableIds), [selectableIds]);
  const selectedIds = useMemo(
    () => pruneSelectedTaskIds(rawSelectedIds, selectableIds),
    [rawSelectedIds, selectableIds],
  );

  const clearSelection = useCallback(() => {
    setRawSelectedIds(new Set());
    setError(null);
  }, []);

  const toggleTask = useCallback(
    (taskId: string) => {
      if (!selectableSet.has(taskId)) return;
      setError(null);
      setRawSelectedIds((prev) =>
        toggleTaskSelection(pruneSelectedTaskIds(prev, selectableIds), taskId),
      );
    },
    [selectableSet, selectableIds],
  );

  const toggleGroup = useCallback(
    (groupIds: readonly string[]) => {
      const eligible = groupIds.filter((id) => selectableSet.has(id));
      if (eligible.length === 0) return;
      setError(null);
      setRawSelectedIds((prev) =>
        toggleGroupTaskSelection(pruneSelectedTaskIds(prev, selectableIds), eligible),
      );
    },
    [selectableSet, selectableIds],
  );

  const isGroupSelected = useCallback(
    (groupIds: readonly string[]) => {
      const eligible = groupIds.filter((id) => selectableSet.has(id));
      return areAllGroupTasksSelected(selectedIds, eligible);
    },
    [selectedIds, selectableSet],
  );

  const allSelected = useMemo(
    () => areAllGroupTasksSelected(selectedIds, selectableIds),
    [selectedIds, selectableIds],
  );

  const toggleAll = useCallback(() => {
    toggleGroup(selectableIds);
  }, [toggleGroup, selectableIds]);

  const canEditSelectedPriority = useMemo(() => {
    if (selectedIds.size === 0 || !canEditPriorityTask) return false;
    return tasks.every((task) => !selectedIds.has(task.id) || canEditPriorityTask(task));
  }, [tasks, selectedIds, canEditPriorityTask]);

  const runBulkUpdate = useCallback(
    async (
      mutation: (ids: readonly string[]) => Promise<string[]>,
      patch: Partial<Pick<Tarea, 'estatus' | 'prioridad'>>,
      fallbackError: string,
    ) => {
      const ids = Array.from(selectedIds);
      if (ids.length === 0 || updating) return;
      setUpdating(true);
      setError(null);
      try {
        const updatedIds = await mutation(ids);
        onOptimisticUpdate?.(updatedIds, patch);
        setRawSelectedIds(new Set());
        await onReload();
      } catch (err) {
        console.error('Failed to bulk update tasks:', err);
        setError(fallbackError);
        await onReload();
      } finally {
        setUpdating(false);
      }
    },
    [selectedIds, updating, onOptimisticUpdate, onReload],
  );

  const applyStatus = useCallback(
    (estatus: Tarea['estatus']) =>
      runBulkUpdate((ids) => bulkUpdateTaskStatus(ids, estatus), { estatus }, statusErrorMessage),
    [runBulkUpdate, statusErrorMessage],
  );

  const applyPriority = useCallback(
    (prioridad: Tarea['prioridad']) =>
      runBulkUpdate((ids) => bulkUpdateTaskPriority(ids, prioridad), { prioridad }, priorityErrorMessage),
    [runBulkUpdate, priorityErrorMessage],
  );

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    selectableIds,
    selectableSet,
    hasSelectableTasks: selectableIds.length > 0,
    allSelected,
    canEditSelectedPriority,
    updating,
    error,
    clearSelection,
    toggleTask,
    toggleGroup,
    isGroupSelected,
    toggleAll,
    applyStatus,
    applyPriority,
  };
}
