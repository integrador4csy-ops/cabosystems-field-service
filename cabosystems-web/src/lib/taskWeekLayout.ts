import type { Tarea } from '../types/projects';

export interface TaskWeekSegment {
  key: string;
  task: Tarea;
  startCol: number;
  endCol: number;
  span: number;
  row: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export function isMultiDayTask(task: Tarea): boolean {
  return Boolean(task.fecha_programada && task.fecha_fin && task.fecha_fin > task.fecha_programada);
}

export function taskOccursOnDay(task: Tarea, day: string): boolean {
  if (!task.fecha_programada) return false;
  const end = task.fecha_fin && task.fecha_fin >= task.fecha_programada ? task.fecha_fin : task.fecha_programada;
  return task.fecha_programada <= day && end >= day;
}

export function buildTaskWeekSegments(
  tasks: Tarea[],
  weekDays: string[],
): { segments: TaskWeekSegment[]; totalRows: number } {
  if (!weekDays.length) return { segments: [], totalRows: 0 };
  const weekStart = weekDays[0];
  const weekEnd = weekDays[weekDays.length - 1];

  const multiDay = tasks.filter((task) => {
    if (!isMultiDayTask(task)) return false;
    return task.fecha_programada! <= weekEnd && task.fecha_fin! >= weekStart;
  });

  if (!multiDay.length) return { segments: [], totalRows: 0 };

  const occupiedRows: boolean[][] = [];
  const segments: TaskWeekSegment[] = [];

  for (const task of multiDay) {
    const startDate = task.fecha_programada!;
    const endDate = task.fecha_fin!;

    let startCol = -1;
    let endCol = -1;
    for (let i = 0; i < weekDays.length; i++) {
      const day = weekDays[i];
      if (day >= startDate && day <= endDate) {
        if (startCol === -1) startCol = i;
        endCol = i;
      }
    }
    if (startCol === -1 || endCol === -1) continue;

    let row = 0;
    for (; ; row++) {
      if (!occupiedRows[row]) occupiedRows[row] = Array(weekDays.length).fill(false);
      let free = true;
      for (let col = startCol; col <= endCol; col++) {
        if (occupiedRows[row][col]) {
          free = false;
          break;
        }
      }
      if (free) {
        for (let col = startCol; col <= endCol; col++) occupiedRows[row][col] = true;
        break;
      }
    }

    segments.push({
      key: `${task.id}:${weekStart}`,
      task,
      startCol,
      endCol,
      span: endCol - startCol + 1,
      row,
      continuesBefore: startDate < weekStart,
      continuesAfter: endDate > weekEnd,
    });
  }

  return { segments, totalRows: occupiedRows.length };
}
