import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getProjects, getTasksByProject } from '../../lib/projectsApi';
import { buildTaskProgressScope, canProgressTask } from '../../lib/taskProgressAccess';
import { useTranslation } from '../../context/LanguageContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { dateKey, parseDateKey, shiftDate, weekDates } from '../../lib/taskDates';
import type { Proyecto, Tarea } from '../../types/projects';
import { TaskCard } from '../projects/TaskCard';
import { AppSelect } from '../ui/AppSelect';
import '../projects/TaskWorkspace.css';

export function CollaboratorTaskSchedule() {
  const { t, locale } = useTranslation();
  const { user, adminProfile } = useAdminAuth();

  const [tasks, setTasks] = useState<Tarea[]>([]);
  const [projects, setProjects] = useState<Proyecto[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>(() => dateKey(new Date()));
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());

  const taskIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    taskIdsRef.current = new Set(tasks.map((task) => task.id));
  }, [tasks]);

  const userId = user?.id;
  const loadData = useCallback(async () => {
    if (!userId) {
      setTasks([]);
      setLoading(false);
      return;
    }
    try {
      const [fetchedProjects, fetchedTasks] = await Promise.all([
        getProjects(),
        getTasksByProject(undefined, userId),
      ]);
      setProjects(fetchedProjects);
      setTasks(fetchedTasks);
    } catch (err) {
      console.error('Error loading collaborator schedule:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void loadData();

    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => { void loadData(); }, 400);
    };

    const channel = supabase
      .channel(`collab_schedule_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tareas', filter: `asignado_a=eq.${userId}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subtareas' }, (payload) => {
        const tareaId = (payload.new as { tarea_id?: string } | null)?.tarea_id ?? (payload.old as { tarea_id?: string } | null)?.tarea_id;
        if (tareaId && !taskIdsRef.current.has(tareaId)) return;
        scheduleReload();
      })
      .subscribe();

    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      void supabase.removeChannel(channel);
    };
  }, [loadData, userId]);

  const projectLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) {
      map[p.id] = `${p.desarrollo} · ${p.villa}`;
    }
    return map;
  }, [projects]);

  const progressScope = useMemo(
    () => buildTaskProgressScope(user?.id, adminProfile),
    [user?.id, adminProfile]
  );

  const todayStr = dateKey(new Date());

  const datesToDisplay = useMemo(() => {
    if (viewMode === 'day') {
      return [selectedDate];
    }
    return weekDates(selectedDate);
  }, [viewMode, selectedDate]);

  const movePeriod = (delta: number) => {
    const step = viewMode === 'week' ? delta * 7 : delta;
    setSelectedDate((prev) => shiftDate(prev, step));
  };

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Tarea[]>();
    for (const task of tasks) {
      if (!task.fecha_programada) continue;
      const list = map.get(task.fecha_programada) || [];
      list.push(task);
      map.set(task.fecha_programada, list);
    }
    // Sort tasks in each date by hour, then priority
    for (const [, list] of map.entries()) {
      list.sort((a, b) => {
        const hA = a.hora_programada || '99:99';
        const hB = b.hora_programada || '99:99';
        if (hA !== hB) return hA.localeCompare(hB);
        const pOrder: Record<string, number> = { alta: 1, media: 2, baja: 3 };
        return (pOrder[a.prioridad] ?? 2) - (pOrder[b.prioridad] ?? 2);
      });
    }
    return map;
  }, [tasks]);

  const unscheduledTasks = useMemo(() => {
    return tasks.filter((t) => !t.fecha_programada && t.estatus !== 'completada');
  }, [tasks]);

  const toggleExpand = (id: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-slate-500 gap-2">
        <Loader2 size={24} className="animate-spin" />
        <span className="text-sm font-medium">{t('Cargando tu cronograma de tareas...')}</span>
      </div>
    );
  }

  return (
    <section className="collaborator-schedule flex flex-col flex-1 min-h-0 bg-white overflow-hidden" aria-label={t('Cronograma de tareas')}>
      {/* Header Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50 text-brand-600 shrink-0">
            <CalendarDays size={20} />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-800 leading-tight">{t('Mi cronograma de tareas')}</h1>
            <p className="text-xs text-slate-500">{t('Tareas programadas y asignadas por la administración')}</p>
          </div>
        </div>

        {/* Date Navigation & View Mode */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            onClick={() => setSelectedDate(todayStr)}
          >
            {t('Hoy')}
          </button>

          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded transition-colors"
              onClick={() => movePeriod(-1)}
              aria-label={t('Periodo anterior')}
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="text-xs font-semibold text-slate-800 px-2 py-0.5 border-0 bg-transparent focus:outline-none cursor-pointer"
            />
            <button
              type="button"
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded transition-colors"
              onClick={() => movePeriod(1)}
              aria-label={t('Periodo siguiente')}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="w-28">
            <AppSelect
              aria-label={t('Vista')}
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value as 'day' | 'week')}
            >
              <option value="day">{t('Día')}</option>
              <option value="week">{t('Semana')}</option>
            </AppSelect>
          </div>
        </div>
      </header>

      {/* Main Schedule Content */}
      <div className="flex-1 min-h-0 overflow-auto p-4 lg:p-6 bg-slate-50/30">
        <div className={`grid gap-4 ${viewMode === 'week' ? 'grid-cols-1 md:grid-cols-5' : 'max-w-3xl mx-auto'}`}>
          {datesToDisplay.map((day) => {
            const dayTasks = tasksByDate.get(day) || [];
            const isToday = day === todayStr;
            const parsedDate = parseDateKey(day);

            return (
              <div
                key={day}
                className={`flex flex-col rounded-xl border bg-white shadow-2xs overflow-hidden ${
                  isToday ? 'border-orange-300 ring-1 ring-orange-200' : 'border-slate-200'
                }`}
              >
                {/* Day Header */}
                <div
                  className={`p-3 border-b flex items-center justify-between ${
                    isToday ? 'bg-orange-50/80 border-orange-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <h3 className={`text-xs font-bold capitalize ${isToday ? 'text-brand-600' : 'text-slate-800'}`}>
                      {parsedDate.toLocaleDateString(locale, { weekday: 'long' })}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {parsedDate.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      isToday ? 'bg-orange-200/60 text-brand-700' : 'bg-slate-200/60 text-slate-600'
                    }`}
                  >
                    {dayTasks.length}
                  </span>
                </div>

                {/* Day Task Cards */}
                <div className="p-3 space-y-2 flex-1">
                  {dayTasks.length > 0 ? (
                    dayTasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        projectLabel={task.proyecto_id ? projectLabels[task.proyecto_id] : undefined}
                        canProgress={canProgressTask(task, progressScope)}
                        isExpanded={expandedTaskIds.has(task.id)}
                        onToggleExpand={() => toggleExpand(task.id)}
                        onTaskUpdated={loadData}
                        onEditTask={() => {}}
                        showScheduledDate={false}
                      />
                    ))
                  ) : (
                    <div className="flex flex-col items-center justify-center p-6 text-center text-slate-400">
                      <Clock size={20} className="mb-1 text-slate-300" />
                      <p className="text-xs">{t('Sin tareas programadas')}</p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Unscheduled Tasks Section */}
        {unscheduledTasks.length > 0 && (
          <div className="mt-8 max-w-3xl mx-auto rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-slate-100">
              <AlertCircle size={16} className="text-amber-500" />
              <h3 className="text-xs font-bold text-slate-700">
                {t('Tareas pendientes sin fecha asignada')} ({unscheduledTasks.length})
              </h3>
            </div>
            <div className="space-y-2">
              {unscheduledTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  projectLabel={task.proyecto_id ? projectLabels[task.proyecto_id] : undefined}
                  canProgress={canProgressTask(task, progressScope)}
                  isExpanded={expandedTaskIds.has(task.id)}
                  onToggleExpand={() => toggleExpand(task.id)}
                  onTaskUpdated={loadData}
                  onEditTask={() => {}}
                  showScheduledDate={false}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
