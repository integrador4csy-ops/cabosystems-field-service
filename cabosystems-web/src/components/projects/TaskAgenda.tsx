import { useMemo } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useSessionPreference } from '../../hooks/useSessionPreference';
import { useTranslation } from '../../context/LanguageContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { dateKey, parseDateKey, shiftDate, shiftMonth, weekDates } from '../../lib/taskDates';
import { buildTaskWeekSegments, isMultiDayTask, taskOccursOnDay } from '../../lib/taskWeekLayout';
import { buildTaskProgressScope, canProgressTask } from '../../lib/taskProgressAccess';
import type { Tarea } from '../../types/projects';
import type { Profile } from '../../types/fleet';
import { TaskCard } from './TaskCard';
import { TaskCalendar } from './TaskCalendar';
import { CalendarTaskPreview } from './CalendarTaskPreview';
import { AppSelect } from '../ui/AppSelect';

export type AgendaView = 'month' | 'day' | 'week' | 'unscheduled';
type ScheduledAgendaView = Exclude<AgendaView, 'unscheduled'>;

interface TaskAgendaProps {
  tasks: Tarea[];
  projectLabels: Record<string, string>;
  fullTaskProjectIds?: ReadonlySet<string>;
  expandedTaskIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onTaskUpdated: () => void;
  onEditTask: (task: Tarea) => void;
  onCreateTask: (day: string) => void;
  selectedDate: string;
  view: AgendaView;
  onDateChange: (date: string) => void;
  onViewChange: (view: AgendaView) => void;
  hideViewControls?: boolean;
  hideToolbar?: boolean;
  staffList?: Profile[];
}

export function TaskAgenda({ tasks, projectLabels, fullTaskProjectIds, expandedTaskIds, onToggleExpand, onTaskUpdated, onEditTask, onCreateTask, selectedDate: anchor, view, onDateChange, onViewChange, hideViewControls = false, hideToolbar = false, staffList }: TaskAgendaProps) {
  const { t, locale } = useTranslation();
  const { user, adminProfile } = useAdminAuth();
  const progressScope = useMemo(
    () => buildTaskProgressScope(user?.id, adminProfile, fullTaskProjectIds),
    [user?.id, adminProfile, fullTaskProjectIds],
  );
  const [lastScheduledView, setLastScheduledView] = useSessionPreference<ScheduledAgendaView>('csy_agenda_scheduled_view', 'month', (value): value is ScheduledAgendaView => typeof value === 'string' && ['month', 'week', 'day'].includes(value));
  const toggleUnscheduled = () => {
    if (view === 'unscheduled') onViewChange(lastScheduledView);
    else { setLastScheduledView(view); onViewChange('unscheduled'); }
  };
  const today = dateKey(new Date());
  const changeDate = onDateChange;
  const movePeriod = (direction: number) => changeDate(view === 'month' ? shiftMonth(anchor, direction) : shiftDate(anchor, direction * (view === 'week' ? 7 : 1)));
  const dates = useMemo(() => view === 'week' ? weekDates(anchor).slice(0, 5) : [anchor], [anchor, view]);
  const unscheduled = tasks.filter((task) => !task.fecha_programada);
  const renderCard = (task: Tarea) => <TaskCard key={task.id} task={task} variant="board" showStatus={true} staffList={staffList} projectLabel={task.proyecto_id ? projectLabels[task.proyecto_id] : undefined} canProgress={canProgressTask(task, progressScope)} showScheduledDate={false} isExpanded={expandedTaskIds.has(task.id)} onToggleExpand={() => onToggleExpand(task.id)} onTaskUpdated={onTaskUpdated} onEditTask={onEditTask} />;

  return <div className="task-agenda">
    {!hideToolbar && <div className={`agenda-toolbar${hideViewControls ? ' agenda-toolbar-compact' : ''}`}>
      <div className="agenda-period-heading">
        <button type="button" className="workspace-button agenda-today" onClick={() => { changeDate(dateKey(new Date())); if (view === 'unscheduled') onViewChange('day'); }}>{t('Hoy')}</button>
        {view !== 'unscheduled' && <>
          <div className="agenda-period-arrows">
            <button type="button" className="workspace-icon agenda-period-arrow" aria-label={t('Periodo anterior')} onClick={() => movePeriod(-1)}><ChevronLeft size={20} aria-hidden="true" /></button>
            <button type="button" className="workspace-icon agenda-period-arrow" aria-label={t('Periodo siguiente')} onClick={() => movePeriod(1)}><ChevronRight size={20} aria-hidden="true" /></button>
          </div>
          <h2 className="agenda-month-title" aria-live="polite">{parseDateKey(anchor).toLocaleDateString(locale, { month: 'long' })} {parseDateKey(anchor).getFullYear()}</h2>
        </>}
      </div>
      <div className="agenda-date-controls">
        <button type="button" className="workspace-button agenda-unscheduled-toggle" aria-pressed={view === 'unscheduled'} onClick={toggleUnscheduled}>{view === 'unscheduled' && <Check size={16} aria-hidden="true" />}{t('Sin fecha')}<span className="agenda-count">{unscheduled.length}</span></button>
        {!hideViewControls && view !== 'unscheduled' && <div className="agenda-view-select">
          <AppSelect aria-label={t('Vista de agenda')} value={view} onChange={(event) => onViewChange(event.target.value as AgendaView)}>
            <option value="day">{t('Día')}</option>
            <option value="week">{t('Semana')}</option>
            <option value="month">{t('Mes')}</option>
          </AppSelect>
        </div>}
        {!hideViewControls && view !== 'unscheduled' && <input type="date" aria-label={t('Ir a fecha')} value={anchor} onChange={(event) => { if (event.target.value) changeDate(event.target.value); }} />}
      </div>
    </div>}
    {view === 'month' ? <TaskCalendar tasks={tasks} selectedDate={anchor} projectLabels={projectLabels} onCreateTask={onCreateTask} onEditTask={onEditTask} onOpenDay={(day) => { changeDate(day); onViewChange('day'); }} /> : view === 'unscheduled' ? <div className="agenda-unscheduled">
      <p className="workspace-description">{t('Asigna una fecha desde la tarea para verla en la agenda.')}</p>
      {unscheduled.length ? <div className="agenda-day-cards">{unscheduled.map(renderCard)}</div> : <p className="workspace-empty">{t(tasks.length ? 'Todas las tareas tienen fecha.' : 'No hay tareas que coincidan con los filtros.')}</p>}
    </div> : view === 'week' ? (() => {
      const weekLayout = buildTaskWeekSegments(tasks, dates);
      return (
        <div className="agenda-schedule-week-wrap" role="region" aria-label={t('Tareas por fecha')} tabIndex={0}>
          <div className="agenda-schedule-week-headers">
            {dates.map((day, col) => {
              const singleCount = tasks.filter((task) => task.fecha_programada === day && !isMultiDayTask(task)).length;
              const multiCount = weekLayout.segments.filter((seg) => col >= seg.startCol && col <= seg.endCol).length;
              const dayCount = singleCount + multiCount;
              const parsed = parseDateKey(day);
              return (
                <header key={day} className={`agenda-schedule-col-header ${day === today ? 'is-today' : ''}`}>
                  <span className="agenda-schedule-weekday">{parsed.toLocaleDateString(locale, { weekday: 'short' })}</span>
                  <span className="agenda-schedule-daynum">{parsed.getDate()}</span>
                  <div className="agenda-schedule-col-actions">
                    {dayCount > 0 && <span className="agenda-count">{dayCount}</span>}
                    <button type="button" className="agenda-create-task" aria-label={t('Crear tarea para el {date}', { date: parsed.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })} onClick={() => onCreateTask(day)}><Plus size={15} aria-hidden="true" /></button>
                  </div>
                </header>
              );
            })}
          </div>

          {weekLayout.totalRows > 0 && (
            <div
              className="task-week-bars-grid is-week"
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

          <div className="agenda-schedule-week-cols">
            {dates.map((day) => {
              const dayTasks = tasks.filter((task) => task.fecha_programada === day && !isMultiDayTask(task));
              return (
                <section key={day} className={`agenda-schedule-col ${day === today ? 'is-today' : ''}`}>
                  <div className="agenda-schedule-col-body">
                    {dayTasks.length
                      ? dayTasks.map((task) => (
                          <CalendarTaskPreview
                            key={task.id}
                            task={task}
                            projectLabel={task.proyecto_id ? projectLabels[task.proyecto_id] : undefined}
                            onViewDetails={() => onEditTask(task)}
                          />
                        ))
                      : <div className="workspace-empty"><CalendarDays size={20} aria-hidden="true" /><p>{t('No hay tareas programadas para este día.')}</p></div>}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      );
    })() : <div className={`agenda-columns ${view === 'day' ? 'is-day' : ''}`} role="region" aria-label={t('Tareas por fecha')} tabIndex={0}>
      {dates.map((day) => {
        const dayTasks = tasks.filter((task) => taskOccursOnDay(task, day));
        return <section key={day} className={`agenda-column ${day === today ? 'is-today' : ''}`}>
          <header className="agenda-column-header">
            <div><h3>{parseDateKey(day).toLocaleDateString(locale, { weekday: 'long' })}</h3><span>{parseDateKey(day).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: view === 'day' ? 'numeric' : undefined })}</span></div>
            <div className="agenda-day-actions"><span className="agenda-count">{dayTasks.length}</span><button type="button" className="agenda-create-task" aria-label={t('Crear tarea para el {date}', { date: parseDateKey(day).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })} onClick={() => onCreateTask(day)}><Plus size={16} aria-hidden="true" /></button></div>
          </header>
          <div className={view === 'day' ? 'agenda-day-cards' : 'agenda-week-cards'}>
            {dayTasks.length
              ? dayTasks.map((task) => renderCard(task))
              : <div className="workspace-empty"><CalendarDays size={22} aria-hidden="true" /><p>{t('No hay tareas programadas para este día.')}</p></div>}
          </div>
        </section>;
      })}
    </div>}
  </div>;
}
