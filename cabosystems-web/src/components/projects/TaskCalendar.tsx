import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { CalendarTaskPreview } from './CalendarTaskPreview';
import { dateKey, monthWorkWeeks, parseDateKey } from '../../lib/taskDates';
import { buildTaskWeekSegments, isMultiDayTask } from '../../lib/taskWeekLayout';
import type { Tarea } from '../../types/projects';

interface TaskCalendarProps {
  tasks: Tarea[];
  selectedDate: string;
  projectLabels: Record<string, string>;
  onOpenDay: (day: string) => void;
  onCreateTask: (day: string) => void;
  onEditTask: (task: Tarea) => void;
}

export function TaskCalendar({ tasks, selectedDate, projectLabels, onOpenDay, onCreateTask, onEditTask }: TaskCalendarProps) {
  const { t, locale } = useTranslation();
  const weeks = useMemo(() => monthWorkWeeks(selectedDate), [selectedDate]);
  const singleDayByDate = useMemo(() => {
    const grouped = new Map<string, Tarea[]>();
    for (const task of tasks) {
      if (!task.fecha_programada || isMultiDayTask(task)) continue;
      const items = grouped.get(task.fecha_programada) || [];
      items.push(task);
      grouped.set(task.fecha_programada, items);
    }
    return grouped;
  }, [tasks]);
  const today = dateKey(new Date());
  const month = selectedDate.slice(0, 7);

  return (
    <div className="agenda-month-scroll" role="region" aria-label={t('Calendario de tareas')} tabIndex={0}>
      <div className="agenda-month-grid">
        <div className="agenda-month-weekdays">
          {weeks[0].map((day) => (
            <div key={day} className="agenda-month-weekday">
              {parseDateKey(day).toLocaleDateString(locale, { weekday: 'long' })}
            </div>
          ))}
        </div>

        {weeks.map((week) => {
          const weekLayout = buildTaskWeekSegments(tasks, week);
          return (
            <div key={week[0]} className="agenda-month-week">
              <div className="agenda-month-week-headers">
                {week.map((day) => {
                  const items = singleDayByDate.get(day) || [];
                  const multiCount = weekLayout.segments.filter((seg) => {
                    const col = week.indexOf(day);
                    return col >= seg.startCol && col <= seg.endCol;
                  }).length;
                  const totalCount = items.length + multiCount;
                  const dateLabel = parseDateKey(day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
                  const outside = day.slice(0, 7) !== month;
                  const isToday = day === today;
                  const isSelected = day === selectedDate;
                  return (
                    <div
                      key={day}
                      className={`agenda-month-day-cell-head ${outside ? 'is-outside-month' : ''} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="agenda-month-date"
                        aria-label={t('Ver tareas del {date}', { date: dateLabel })}
                        aria-current={isToday ? 'date' : undefined}
                        onClick={() => onOpenDay(day)}
                      >
                        {parseDateKey(day).getDate()}
                      </button>
                      <div className="agenda-day-actions">
                        {totalCount > 0 && <span className="agenda-count">{totalCount}</span>}
                        <button
                          type="button"
                          className="agenda-create-task"
                          aria-label={t('Crear tarea para el {date}', { date: dateLabel })}
                          onClick={() => onCreateTask(day)}
                        >
                          <Plus size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {weekLayout.totalRows > 0 && (
                <div
                  className="task-week-bars-grid"
                  style={{ gridTemplateRows: `repeat(${weekLayout.totalRows}, 24px)` }}
                >
                  {weekLayout.segments.map((seg) => {
                    const projLabel = seg.task.proyecto_id ? projectLabels[seg.task.proyecto_id] : undefined;
                    const assigneeName = seg.task.profiles?.nombre;
                    return (
                      <button
                        key={seg.key}
                        type="button"
                        className={`task-multi-bar status-${seg.task.estatus} ${seg.continuesBefore ? 'is-cont-left' : ''} ${seg.continuesAfter ? 'is-cont-right' : ''}`}
                        style={{
                          gridColumn: `${seg.startCol + 1} / span ${seg.span}`,
                          gridRow: seg.row + 1,
                        }}
                        title={projLabel ? `${seg.task.titulo} · ${projLabel}` : seg.task.titulo}
                        onClick={() => onEditTask(seg.task)}
                      >
                        <span className="task-multi-bar-dot" aria-hidden="true" />
                        <span className="task-multi-bar-title">{seg.task.titulo}</span>
                        {projLabel && <span className="task-multi-bar-project">{projLabel}</span>}
                        {assigneeName && (
                          <span className="task-multi-bar-avatar" title={assigneeName}>
                            {seg.task.profiles?.avatar_url ? (
                              <img src={seg.task.profiles.avatar_url} alt="" />
                            ) : (
                              assigneeName.trim().charAt(0).toUpperCase()
                            )}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="agenda-month-week-cells">
                {week.map((day) => {
                  const items = singleDayByDate.get(day) || [];
                  const outside = day.slice(0, 7) !== month;
                  const isToday = day === today;
                  const isSelected = day === selectedDate;
                  return (
                    <div
                      key={day}
                      className={`agenda-month-day-cell-body ${outside ? 'is-outside-month' : ''} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                    >
                      <div className="agenda-month-tasks">
                        {items.slice(0, 3).map((task) => (
                          <CalendarTaskPreview
                            key={task.id}
                            task={task}
                            projectLabel={task.proyecto_id ? projectLabels[task.proyecto_id] : undefined}
                            onViewDetails={() => onEditTask(task)}
                          />
                        ))}
                        {items.length > 3 && (
                          <button type="button" className="agenda-month-more" onClick={() => onOpenDay(day)}>
                            {t('Ver {count} más', { count: items.length - 3 })}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
