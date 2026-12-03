import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  List,
  CheckCircle2,
  Loader2,
  Download,
  CalendarRange,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getProjects, getTasksByProject, getAssignableStaff } from '../../lib/projectsApi';
import { buildTaskProgressScope, canEditTask, canProgressTask, isActiveIntegrator, isTaskManagerRole } from '../../lib/taskProgressAccess';
import { applyBulkPatchToTasks } from '../../lib/taskSelection';
import { useTaskBulkSelection } from '../../hooks/useTaskBulkSelection';
import { useTranslation } from '../../context/LanguageContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useSidebar } from '../../context/SidebarContext';
import { dateKey, parseDateKey, shiftDate, shiftMonth, weekDates } from '../../lib/taskDates';
import type { Proyecto, Tarea } from '../../types/projects';
import type { Profile } from '../../types/fleet';
import { TaskCard } from './TaskCard';
import { TaskAgenda, type AgendaView } from './TaskAgenda';
import { AgendaMiniCalendar } from '../agenda/AgendaMiniCalendar';
import { TaskBulkActionBar } from './TaskBulkActionBar';
import { CreateTaskModal } from './CreateTaskModal';
import { TaskReportDialog } from './TaskReportDialog';
import { WarrantyDatePicker } from '../warranties/WarrantyDatePicker';
import './TaskWorkspace.css';

export function TasksView() {
  const { t, language, locale } = useTranslation();
  const { user, adminProfile, isAdmin } = useAdminAuth();
  const isTaskAdmin = Boolean(isAdmin || isTaskManagerRole(adminProfile));
  const isIntegrator = isActiveIntegrator(adminProfile);

  const [tasks, setTasks] = useState<Tarea[]>([]);
  const [projects, setProjects] = useState<Proyecto[]>([]);
  const [staff, setStaff] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [view, setView] = useState<'list' | 'week' | 'month'>('list');
  const [agendaDate, setAgendaDate] = useState<string>(() => dateKey(new Date()));
  const [agendaView, setAgendaView] = useState<AgendaView>('week');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pendiente' | 'en_proceso' | 'completada'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'alta' | 'media' | 'baja'>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [agendaPickerOpen, setAgendaPickerOpen] = useState(false);
  const agendaPickerRef = useRef<HTMLDivElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!agendaPickerOpen && !filtersOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node) {
        if (!agendaPickerRef.current?.contains(event.target)) setAgendaPickerOpen(false);
        if (!filtersRef.current?.contains(event.target)) setFiltersOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAgendaPickerOpen(false);
        setFiltersOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [agendaPickerOpen, filtersOpen]);

  // Modals
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<Tarea | null>(null);
  const [taskDetailToView, setTaskDetailToView] = useState<Tarea | null>(null);
  const [taskCreationDate, setTaskCreationDate] = useState<string | undefined>(undefined);

  // Listen for create task requests and top search query from AppHeader
  const { taskCreateVersion, taskSearchQuery } = useSidebar();
  const prevTaskCreateVersion = useRef(taskCreateVersion);
  useEffect(() => {
    if (taskCreateVersion > prevTaskCreateVersion.current) {
      prevTaskCreateVersion.current = taskCreateVersion;
      setCreateTaskOpen(true);
    }
  }, [taskCreateVersion]);

  const loadData = useCallback(async () => {
    try {
      const [fetchedProjects, fetchedTasks, fetchedStaff] = await Promise.all([
        getProjects(),
        getTasksByProject(undefined, undefined, 'general'),
        getAssignableStaff(),
      ]);
      setProjects(fetchedProjects);
      setTasks(fetchedTasks);
      setStaff(fetchedStaff);
    } catch (err) {
      console.error('Error loading tasks view data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();

    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => { void loadData(); }, 400);
    };

    const channel = supabase
      .channel('tasks_view_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tareas' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subtareas' }, scheduleReload)
      .subscribe();

    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      void supabase.removeChannel(channel);
    };
  }, [loadData]);

  const projectLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) {
      map[p.id] = `${p.desarrollo} · ${p.villa}`;
    }
    return map;
  }, [projects]);

  const fullStaff = useMemo(() => {
    const list = [...staff];
    if (user && !list.some((s) => s.id === user.id)) {
      list.unshift({
        id: user.id,
        nombre: adminProfile?.nombre || user.email || 'Admin',
        email: user.email || adminProfile?.email || '',
        avatar_url: adminProfile?.avatar_url || null,
        rol: adminProfile?.rol || 'admin',
        activo: true,
      } as Profile);
    }
    return list;
  }, [staff, user, adminProfile]);

  const staffMap = useMemo(() => new Map(fullStaff.map((s) => [s.id, s])), [fullStaff]);

  const progressScope = useMemo(
    () => buildTaskProgressScope(user?.id, adminProfile),
    [user?.id, adminProfile]
  );

  const fullTaskProjectIds = useMemo(() => new Set(projects.map(p => p.id)), [projects]);

  const visibleTasks = useMemo(() => {
    let list: Tarea[] = isTaskAdmin
      ? tasks
      : tasks.filter((t) => t.asignado_a === user?.id || (isIntegrator && t.created_by === user?.id));

    if (statusFilter !== 'all') {
      list = list.filter((t) => t.estatus === statusFilter);
    }

    // Priority filter
    if (priorityFilter !== 'all') {
      list = list.filter((t) => t.prioridad === priorityFilter);
    }

    // Date filter (only filter to a single day in list/board; week/month use agendaDate)
    if (dateFilter && view !== 'week' && view !== 'month') {
      list = list.filter((t) => t.fecha_programada === dateFilter);
    }

    // Search query from AppHeader (top search bar)
    if (taskSearchQuery && taskSearchQuery.trim()) {
      const query = taskSearchQuery.toLowerCase().trim();
      list = list.filter((t) => {
        const titleMatch = t.titulo.toLowerCase().includes(query);
        const descMatch = t.descripcion?.toLowerCase().includes(query) ?? false;
        const projectMatch = (t.proyecto_id ? projectLabels[t.proyecto_id] || '' : 'general').toLowerCase().includes(query);
        const member = t.asignado_a ? staffMap.get(t.asignado_a) : null;
        const assigneeMatch = (t.profiles?.nombre || member?.nombre || member?.email || '').toLowerCase().includes(query);
        const faseMatch = t.fases?.titulo ? t.fases.titulo.toLowerCase().includes(query) : false;
        return titleMatch || descMatch || projectMatch || assigneeMatch || faseMatch;
      });
    }

    return list;
  }, [tasks, isTaskAdmin, isIntegrator, user?.id, statusFilter, priorityFilter, dateFilter, view, taskSearchQuery, projectLabels, staffMap]);

  // Smart sort:
  // 1. Incompleted before completed
  // 2. Today's tasks first
  // 3. By urgency (alta > media > baja)
  // 4. By hour if assigned for today
  // 5. By date
  const sortedTasks = useMemo(() => {
    const today = dateKey(new Date());
    const priorityWeight: Record<string, number> = { alta: 1, media: 2, baja: 3 };

    return [...visibleTasks].sort((a, b) => {
      // 1. Incompleted tasks first
      const aDone = a.estatus === 'completada' ? 1 : 0;
      const bDone = b.estatus === 'completada' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;

      // 2. Today's tasks first
      const aToday = a.fecha_programada === today ? 1 : 0;
      const bToday = b.fecha_programada === today ? 1 : 0;
      if (aToday !== bToday) return bToday - aToday;

      // If both are today:
      if (aToday && bToday) {
        // Priority first
        const pA = priorityWeight[a.prioridad] ?? 2;
        const pB = priorityWeight[b.prioridad] ?? 2;
        if (pA !== pB) return pA - pB;

        // Hour next
        const hA = a.hora_programada || '99:99';
        const hB = b.hora_programada || '99:99';
        if (hA !== hB) return hA.localeCompare(hB);
      }

      // If neither is today:
      // Priority first
      const pA = priorityWeight[a.prioridad] ?? 2;
      const pB = priorityWeight[b.prioridad] ?? 2;
      if (pA !== pB) return pA - pB;

      // Scheduled date next
      const fA = a.fecha_programada || '9999-99-99';
      const fB = b.fecha_programada || '9999-99-99';
      if (fA !== fB) return fA.localeCompare(fB);

      // Hour next
      const hA = a.hora_programada || '99:99';
      const hB = b.hora_programada || '99:99';
      return hA.localeCompare(hB);
    });
  }, [visibleTasks]);

  // Counts for tabs
  const counts = useMemo(() => {
    let pool = isTaskAdmin
      ? tasks
      : tasks.filter((t) => t.asignado_a === user?.id || (isIntegrator && t.created_by === user?.id));
    if (priorityFilter !== 'all') {
      pool = pool.filter((t) => t.prioridad === priorityFilter);
    }

    if (taskSearchQuery && taskSearchQuery.trim()) {
      const query = taskSearchQuery.toLowerCase().trim();
      pool = pool.filter((t) => {
        const titleMatch = t.titulo.toLowerCase().includes(query);
        const descMatch = t.descripcion?.toLowerCase().includes(query) ?? false;
        const projectMatch = (t.proyecto_id ? projectLabels[t.proyecto_id] || '' : 'general').toLowerCase().includes(query);
        const member = t.asignado_a ? staffMap.get(t.asignado_a) : null;
        const assigneeMatch = (t.profiles?.nombre || member?.nombre || member?.email || '').toLowerCase().includes(query);
        const faseMatch = t.fases?.titulo ? t.fases.titulo.toLowerCase().includes(query) : false;
        return titleMatch || descMatch || projectMatch || assigneeMatch || faseMatch;
      });
    }

    return {
      all: pool.length,
      pendiente: pool.filter((t) => t.estatus === 'pendiente').length,
      en_proceso: pool.filter((t) => t.estatus === 'en_proceso').length,
      completada: pool.filter((t) => t.estatus === 'completada').length,
    };
  }, [tasks, isTaskAdmin, isIntegrator, user?.id, priorityFilter, taskSearchQuery, projectLabels, staffMap]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleEditTask = useCallback((task: Tarea) => {
    if (!canEditTask(task, user?.id, adminProfile)) {
      setTaskDetailToView(task);
      return;
    }
    setTaskToEdit(task);
  }, [adminProfile, user?.id]);

  const canSelectTask = useCallback(
    (task: Tarea) => canProgressTask(task, progressScope) || canEditTask(task, user?.id, adminProfile),
    [progressScope, user?.id, adminProfile],
  );
  const canEditPriorityTask = useCallback(
    (task: Tarea) => canEditTask(task, user?.id, adminProfile),
    [user?.id, adminProfile],
  );

  const bulkSelection = useTaskBulkSelection({
    tasks: sortedTasks,
    canSelectTask,
    canEditPriorityTask,
    onOptimisticUpdate: useCallback((updatedIds, patch) => {
      setTasks((prev) => applyBulkPatchToTasks(prev, updatedIds, patch));
    }, []),
    onReload: loadData,
    statusErrorMessage: t('No se pudo actualizar el estatus de las tareas seleccionadas.'),
    priorityErrorMessage: t('No se pudo actualizar la prioridad de las tareas seleccionadas.'),
  });

  const modalProject = useMemo(() => {
    if (!taskToEdit || !taskToEdit.proyecto_id) return null;
    return projects.find((p) => p.id === taskToEdit.proyecto_id) || null;
  }, [taskToEdit, projects]);

  const activeDetailTask = useMemo(() => {
    if (!taskDetailToView) return null;
    return tasks.find((item) => item.id === taskDetailToView.id) ?? taskDetailToView;
  }, [tasks, taskDetailToView]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-slate-500 gap-2">
        <Loader2 size={24} className="animate-spin" />
        <span className="text-sm font-medium">{t('Cargando tareas asignadas...')}</span>
      </div>
    );
  }

  return (
    <section className="tasks-assigned-view operational-panel flex flex-col flex-1 min-h-0 overflow-hidden" aria-label={t('Tareas asignadas')}>
      {/* Compact Control Bar (replaced by bulk action bar when tasks are selected) */}
      {bulkSelection.selectedCount > 0 ? (
        <TaskBulkActionBar
          selectedCount={bulkSelection.selectedCount}
          allSelected={bulkSelection.allSelected}
          selectableCount={bulkSelection.selectableIds.length}
          showStatusActions={true}
          canEditPriority={bulkSelection.canEditSelectedPriority}
          updating={bulkSelection.updating}
          error={bulkSelection.error}
          className="min-h-[56px]"
          onToggleAll={bulkSelection.toggleAll}
          onApplyStatus={(status) => void bulkSelection.applyStatus(status)}
          onApplyPriority={(priority) => void bulkSelection.applyPriority(priority)}
          onCancel={bulkSelection.clearSelection}
        />
      ) : (() => {
        const activeFilterCount =
          (statusFilter !== 'all' ? 1 : 0) +
          (priorityFilter !== 'all' ? 1 : 0) +
          ((view === 'week' || view === 'month') && agendaView === 'unscheduled' ? 1 : 0);

        const workWeek = weekDates(agendaDate).slice(0, 5);
        const weekStart = parseDateKey(workWeek[0]);
        const weekEnd = parseDateKey(workWeek[workWeek.length - 1]);
        const periodLabel = view === 'month'
          ? parseDateKey(agendaDate).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
          : `${weekStart.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} – ${weekEnd.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}`;

        return (
          <div className="agenda-toolbar shrink-0">
            {/* Left: Schedule period nav in week/month, or task count in list */}
            <div className="flex items-center gap-2 min-w-0">
              {view === 'week' || view === 'month' ? (
                <div className="agenda-period-heading">
                  <button
                    type="button"
                    className="workspace-button"
                    onClick={() => {
                      setAgendaDate(dateKey(new Date()));
                      if (agendaView === 'unscheduled') setAgendaView(view);
                    }}
                  >
                    {t('Hoy')}
                  </button>
                  <div className="agenda-period-arrows">
                    <button
                      type="button"
                      aria-label={t('Periodo anterior')}
                      className="workspace-icon agenda-period-arrow"
                      onClick={() => setAgendaDate((prev) => view === 'month' ? shiftMonth(prev, -1) : shiftDate(prev, -7))}
                    >
                      <ChevronLeft size={20} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('Periodo siguiente')}
                      className="workspace-icon agenda-period-arrow"
                      onClick={() => setAgendaDate((prev) => view === 'month' ? shiftMonth(prev, 1) : shiftDate(prev, 7))}
                    >
                      <ChevronRight size={20} aria-hidden="true" />
                    </button>
                  </div>
                  <div ref={agendaPickerRef} className="agenda-popover-wrap">
                    <button
                      type="button"
                      aria-expanded={agendaPickerOpen}
                      onClick={() => {
                        setFiltersOpen(false);
                        setAgendaPickerOpen((prev) => !prev);
                      }}
                      className={`agenda-period-trigger ${agendaPickerOpen ? 'is-open' : ''}`}
                    >
                      <CalendarDays size={16} className="agenda-period-trigger-icon" aria-hidden="true" />
                      <h2 className="agenda-month-title" aria-live="polite">{periodLabel}</h2>
                      <ChevronDown size={16} className="agenda-trigger-chevron" aria-hidden="true" />
                    </button>
                    {agendaPickerOpen && (
                      <div className="agenda-toolbar-popover agenda-date-popover">
                        <AgendaMiniCalendar
                          selected={agendaDate}
                          locale={locale}
                          onSelect={(day) => {
                            setAgendaDate(day);
                            setAgendaPickerOpen(false);
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <span className="text-xs font-semibold text-slate-500">
                  {sortedTasks.length} {t(sortedTasks.length === 1 ? 'tarea' : 'tareas')}
                </span>
              )}
            </div>

            {/* Right: Compact Filters Popover + Icon-only View Switcher + Report */}
            <div className="flex items-center gap-2">
              <div ref={filtersRef} className="relative">
                <button
                  type="button"
                  aria-expanded={filtersOpen}
                  onClick={() => {
                    setAgendaPickerOpen(false);
                    setFiltersOpen((prev) => !prev);
                  }}
                  className={`inline-flex h-[38px] items-center gap-1.5 rounded-[8px] border px-3 text-[13px] font-medium transition-colors cursor-pointer ${
                    activeFilterCount > 0 || filtersOpen
                      ? 'border-brand-300 bg-orange-50 text-brand-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal size={15} />
                  <span>{t('Filtros')}</span>
                  {activeFilterCount > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white tabular-nums">
                      {activeFilterCount}
                    </span>
                  )}
                </button>

                {filtersOpen && (
                  <div className="absolute right-0 top-full mt-1.5 z-50 w-80 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">{t('Filtros')}</span>
                      {activeFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setStatusFilter('all');
                            setPriorityFilter('all');
                            setDateFilter('');
                            if (agendaView === 'unscheduled') setAgendaView(view === 'month' ? 'month' : 'week');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
                        >
                          <RotateCcw size={11} />
                          <span>{t('Limpiar filtros')}</span>
                        </button>
                      )}
                    </div>

                    {/* Status */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">{t('Estado')}</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['all', 'pendiente', 'en_proceso', 'completada'] as const).map((st) => {
                          const isActive = statusFilter === st;
                          const label =
                            st === 'all'
                              ? t('Todas')
                              : st === 'pendiente'
                              ? t('Pendientes')
                              : st === 'en_proceso'
                              ? t('En proceso')
                              : t('Completadas');
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStatusFilter(st)}
                              className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                                isActive
                                  ? 'border-brand-300 bg-orange-50 text-brand-700 font-semibold'
                                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <span>{label}</span>
                              <span className={`text-[11px] tabular-nums ${isActive ? 'text-brand-600/80' : 'text-slate-400'}`}>
                                {counts[st]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Priority */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">{t('Prioridad')}</span>
                      <div className="grid grid-cols-4 gap-1">
                        {(['all', 'alta', 'media', 'baja'] as const).map((p) => {
                          const isActive = priorityFilter === p;
                          const label = p === 'all' ? t('Todas') : p === 'alta' ? t('Alta') : p === 'media' ? t('Media') : t('Baja');
                          const activeClass =
                            p === 'all'
                              ? 'border-brand-300 bg-orange-50 text-brand-700 font-semibold'
                              : p === 'alta'
                              ? 'border-red-300 bg-red-50 text-red-700 font-semibold'
                              : p === 'media'
                              ? 'border-amber-300 bg-amber-50 text-amber-700 font-semibold'
                              : 'border-blue-300 bg-blue-50 text-blue-700 font-semibold';
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setPriorityFilter((prev) => (prev === p && p !== 'all' ? 'all' : p))}
                              className={`rounded-lg border px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                                isActive ? activeClass : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Unscheduled toggle in week & month */}
                    {view !== 'list' && (
                      <div className="pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          aria-pressed={agendaView === 'unscheduled'}
                          onClick={() => setAgendaView((prev) => prev === 'unscheduled' ? view : 'unscheduled')}
                          className={`w-full flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                            agendaView === 'unscheduled'
                              ? 'border-brand-300 bg-orange-50 text-brand-700 font-semibold'
                              : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span>{t('Sin fecha')}</span>
                          <span className={`text-[11px] tabular-nums ${agendaView === 'unscheduled' ? 'text-brand-600/80' : 'text-slate-400'}`}>
                            {sortedTasks.filter((task) => !task.fecha_programada).length}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Date picker (outside in list view) */}
              {view === 'list' && (
                <WarrantyDatePicker
                  value={dateFilter}
                  onChange={(nextDate) => {
                    setDateFilter(nextDate);
                    if (nextDate) setAgendaDate(nextDate);
                  }}
                  locale={language}
                  placeholder={language === 'en' ? 'Date' : 'Fecha'}
                  compact
                  className="w-[138px]"
                  triggerClassName="h-[38px] rounded-[8px] px-2.5 text-[13px]"
                />
              )}

              {/* Icon-only View Switcher */}
              <div className="inline-flex h-[38px] items-center gap-[3px] rounded-[8px] border border-slate-200 bg-slate-100 p-[3px]" role="group" aria-label={t('Vista de tareas')}>
                <button
                  type="button"
                  className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-[6px] transition-colors cursor-pointer ${
                    view === 'list' ? 'bg-brand-500 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                  onClick={() => setView('list')}
                  title={t('Lista')}
                  aria-label={t('Lista')}
                >
                  <List size={15} />
                </button>
                <button
                  type="button"
                  className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-[6px] transition-colors cursor-pointer ${
                    view === 'week' ? 'bg-brand-500 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                  onClick={() => {
                    setView('week');
                    setAgendaView('week');
                  }}
                  title={t('Semana')}
                  aria-label={t('Semana')}
                >
                  <CalendarRange size={15} />
                </button>
                <button
                  type="button"
                  className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-[6px] transition-colors cursor-pointer ${
                    view === 'month' ? 'bg-brand-500 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                  onClick={() => {
                    setView('month');
                    setAgendaView('month');
                  }}
                  title={t('Mes')}
                  aria-label={t('Mes')}
                >
                  <CalendarDays size={15} />
                </button>
              </div>

              {/* Report */}
              {isTaskAdmin && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="flex h-[38px] items-center gap-1.5 px-3 rounded-[8px] border border-slate-200 bg-white text-[13px] font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  title={t('Descargar reporte')}
                >
                  <Download size={15} className="text-slate-500" />
                  <span>{t('Reporte')}</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Main Task Area */}
      {view === 'week' || view === 'month' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
          <TaskAgenda
            tasks={sortedTasks}
            projectLabels={projectLabels}
            fullTaskProjectIds={fullTaskProjectIds}
            expandedTaskIds={expandedTaskIds}
            onToggleExpand={toggleExpand}
            onTaskUpdated={loadData}
            onEditTask={handleEditTask}
            onCreateTask={(day) => {
              setTaskToEdit(null);
              setTaskCreationDate(day);
              setCreateTaskOpen(true);
            }}
            selectedDate={agendaDate}
            view={agendaView}
            hideViewControls={true}
            hideToolbar={true}
            staffList={fullStaff}
            onDateChange={setAgendaDate}
            onViewChange={(next) => {
              setAgendaView(next);
              if (next === 'week' || next === 'month') setView(next);
            }}
          />
        </div>
      ) : (
      <div className="flex-1 min-h-0 overflow-auto p-4 lg:p-6 bg-slate-50/30">
        {sortedTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-center p-6">
            <CheckCircle2 size={36} className="text-slate-300 mb-2" />
            <h3 className="text-sm font-semibold text-slate-700">
              {taskSearchQuery.trim() ? t('No hay tareas que coincidan con los filtros.') : t('No hay tareas asignadas')}
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm">
              {taskSearchQuery.trim()
                ? t('No hay tareas que coincidan con los filtros.')
                : t('Las tareas que te asignen o que asignes al equipo aparecerán aquí organizadas por urgencia y hora.')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            {sortedTasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                projectLabel={task.proyecto_id ? projectLabels[task.proyecto_id] : 'General'}
                showProject={true}
                canProgress={canProgressTask(task, progressScope)}
                isExpanded={expandedTaskIds.has(task.id)}
                onToggleExpandId={toggleExpand}
                onTaskUpdated={loadData}
                onEditTask={handleEditTask}
                showScheduledDate={true}
                staffList={fullStaff}
                selectable={bulkSelection.hasSelectableTasks}
                selected={bulkSelection.selectedIds.has(task.id)}
                selectionDisabled={!bulkSelection.selectableSet.has(task.id)}
                onToggleSelectId={bulkSelection.toggleTask}
              />
            ))}
          </div>
        )}
      </div>
      )}

      {/* Create / Edit Task Modal */}
      {(createTaskOpen || Boolean(taskToEdit)) && (
        <CreateTaskModal
          isOpen={createTaskOpen || Boolean(taskToEdit)}
          onClose={() => {
            setCreateTaskOpen(false);
            setTaskToEdit(null);
            setTaskCreationDate(undefined);
          }}
          onSuccess={() => {
            setCreateTaskOpen(false);
            setTaskToEdit(null);
            setTaskCreationDate(undefined);
            void loadData();
          }}
          project={modalProject}
          projectsList={projects}
          defaultDate={taskCreationDate}
          taskToEdit={taskToEdit}
          staffList={fullStaff}
          isDailyTask={true}
        />
      )}

      {/* Read-only Task Detail Modal (for tasks not created by current user) */}
      {activeDetailTask && (
        <TaskCard
          key={`detail-${activeDetailTask.id}`}
          task={activeDetailTask}
          projectLabel={activeDetailTask.proyecto_id ? projectLabels[activeDetailTask.proyecto_id] : 'General'}
          showProject={true}
          canProgress={canProgressTask(activeDetailTask, progressScope)}
          onTaskUpdated={loadData}
          onEditTask={handleEditTask}
          staffList={fullStaff}
          defaultDetailOpen={true}
          hideCard={true}
          onDetailClose={() => setTaskDetailToView(null)}
        />
      )}

      {/* Report Dialog */}
      {reportOpen && (
        <TaskReportDialog
          projects={projects}
          staff={fullStaff}
          onClose={() => setReportOpen(false)}
        />
      )}
    </section>
  );
}
