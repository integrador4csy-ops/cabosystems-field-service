import { AppSelect } from '../ui/AppSelect';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, ChevronRight, Columns3, Download, List, Loader2, RotateCcw, SlidersHorizontal, Plus, ChevronDown, Edit2, Trash2 } from 'lucide-react';
import { useSessionPreference } from '../../hooks/useSessionPreference';
import { useTaskBulkSelection } from '../../hooks/useTaskBulkSelection';
import { isStringPreference } from '../../lib/sessionPreferences';
import { useTranslation } from '../../context/LanguageContext';
import { useSidebar } from '../../context/SidebarContext';
import { dateKey } from '../../lib/taskDates';
import { countTaskStatuses, filterWorkspaceTasks, sortWorkspaceTasks, taskVillaScope } from '../../lib/taskFilters';
import { buildTaskProgressScope, canEditTask, canProgressTask } from '../../lib/taskProgressAccess';
import type { Proyecto, Tarea, Fase } from '../../types/projects';
import type { Profile } from '../../types/fleet';
import { CreateProjectModal } from './CreateProjectModal';
import { CreateTaskModal } from './CreateTaskModal';
import { CreateFaseModal } from './CreateFaseModal';
import { getFasesByProject, deleteFase } from '../../lib/projectsApi';
import { FaseCommentsSection } from './FaseCommentsSection';
import { ProjectCatalog } from './ProjectCatalog';
import { TaskAgenda } from './TaskAgenda';
import type { AgendaView } from './TaskAgenda';
import { TaskBoard } from './TaskBoard';
import { TaskBulkActionBar } from './TaskBulkActionBar';
import { TaskCard } from './TaskCard';
import { TaskLocationNav } from './TaskLocationNav';
import { TaskTemplateDialog } from './TaskTemplateDialog';
import { TaskReportDialog } from './TaskReportDialog';
import { useAdminAuth } from '../../context/AdminAuthContext';
import './TaskWorkspace.css';

const statusOptions = [
  { value: 'all', label: 'Todas' },
  { value: 'pendiente', label: 'Pendientes' },
  { value: 'en_proceso', label: 'En proceso' },
  { value: 'completada', label: 'Completadas' },
] as const;

const priorityOptions = [
  { value: 'all', label: 'Todas las prioridades' },
  { value: 'alta', label: 'Alta' },
  { value: 'media', label: 'Media' },
  { value: 'baja', label: 'Baja' },
] as const;

interface TaskWorkspaceProps {
  mode: 'tasks' | 'agenda';
  projects: Proyecto[];
  tasks: Tarea[];
  staff: Profile[];
  fullTaskProjectIds?: readonly string[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  createVersion: number;
  createFaseVersion?: number;
  onReload: () => Promise<void>;
  onMoveTask: (task: Tarea, status: Tarea['estatus']) => Promise<void>;
  onDeleteProject: (project: Proyecto) => Promise<void>;
}

export function TaskWorkspace({ mode, projects, tasks, staff, fullTaskProjectIds = [], loading, error, searchQuery, createVersion, createFaseVersion, onReload, onMoveTask, onDeleteProject }: TaskWorkspaceProps) {
  const { t, locale } = useTranslation();
  const { targetTaskId, setTargetTaskId } = useSidebar();
  const { isAdmin, user, adminProfile } = useAdminAuth();
  const fullTaskProjectSet = useMemo(() => new Set(fullTaskProjectIds), [fullTaskProjectIds]);
  const progressScope = useMemo(
    () => buildTaskProgressScope(user?.id, adminProfile, fullTaskProjectSet),
    [user?.id, adminProfile, fullTaskProjectSet],
  );
  const [reportOpen, setReportOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [sortOrder, setSortOrder] = useSessionPreference<'asc' | 'desc'>('csy_task_sort', 'asc', (value): value is 'asc' | 'desc' => value === 'asc' || value === 'desc');
  const [savedDevelopment, setDevelopment] = useSessionPreference('csy_task_development', 'all', isStringPreference);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const filterId = useId();
  const [projectId, setProjectId] = useSessionPreference('csy_task_project', 'all', isStringPreference);
  const [assignee, setAssignee] = useSessionPreference('csy_task_assignee', 'all', isStringPreference);
  const [status, setStatus] = useSessionPreference('csy_task_status', 'all', (value): value is string => statusOptions.some((option) => option.value === value));
  const [priority, setPriority] = useSessionPreference('csy_task_priority', 'all', (value): value is string => priorityOptions.some((option) => option.value === value));
  const [view, setView] = useState<'board' | 'list'>(() => { try { return localStorage.getItem('csy_task_view') === 'board' ? 'board' : 'list'; } catch { return 'list'; } });
  const [expanded, setExpanded] = useState(new Set<string>());
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [projectToEdit, setProjectToEdit] = useState<Proyecto | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<Tarea | null>(null);
  const [taskCreationDate, setTaskCreationDate] = useState<string | undefined>(undefined);
  const [taskCreationFaseId, setTaskCreationFaseId] = useState<string | undefined>(undefined);
  const [fases, setFases] = useState<Fase[]>([]);
  const [openCommentsFaseIds, setOpenCommentsFaseIds] = useState<Set<string>>(new Set());
  const [faseModalOpen, setFaseModalOpen] = useState(false);
  const [faseToEdit, setFaseToEdit] = useState<Fase | null>(null);
  const [expandedFaseIds, setExpandedFaseIds] = useState<Set<string>>(new Set());
  const [agendaDate, setAgendaDate] = useSessionPreference('csy_agenda_date', dateKey(new Date()), (value): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(new Date(`${value}T12:00:00`)) === value);
  const [agendaView, setAgendaView] = useSessionPreference<AgendaView>('csy_agenda_view', 'month', (value): value is AgendaView => typeof value === 'string' && ['month', 'week', 'day', 'unscheduled'].includes(value));
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seenCreateVersion = useRef(createVersion);
  const seenCreateFaseVersion = useRef(createFaseVersion ?? 0);
  const development = projects.find((project) => project.id === projectId)?.desarrollo ?? (projects.some(project => project.desarrollo === savedDevelopment) ? savedDevelopment : 'all');
  const developments = useMemo(() => [...new Set(projects.map((project) => project.desarrollo))].sort((a, b) => a.localeCompare(b)), [projects]);
  const availableProjects = useMemo(() => projects.filter((project) => development === 'all' || project.desarrollo === development), [projects, development]);
  const projectLabels = useMemo(() => Object.fromEntries(projects.map((project) => [project.id, `${project.desarrollo} · ${project.villa}`])), [projects]);
  // A removed project no longer constrains the view after a realtime update.
  const effectiveProject = projects.some((project) => project.id === projectId) ? projectId : 'all';
  const globalSearch = mode === 'tasks' && Boolean(searchQuery.trim());
  const activeFilterCount = [mode === 'tasks' ? 'all' : development, mode === 'tasks' ? 'all' : effectiveProject, assignee, status, priority].filter((value) => value !== 'all').length;
  const matchingTasks = useMemo(() => filterWorkspaceTasks(tasks, projects, { query: searchQuery, development: mode === 'tasks' ? 'all' : development, project: mode === 'tasks' ? 'all' : effectiveProject, assignee, status: 'all', priority }), [tasks, projects, searchQuery, development, effectiveProject, assignee, priority, mode]);
  const selectedVilla = useMemo(() => mode === 'tasks' ? taskVillaScope(projects, matchingTasks, searchQuery, effectiveProject) : undefined, [mode, projects, matchingTasks, searchQuery, effectiveProject]);
  const scopedTasks = useMemo(() => mode === 'tasks' ? matchingTasks.filter(task => task.proyecto_id === selectedVilla?.id) : matchingTasks, [mode, matchingTasks, selectedVilla]);
  const visible = useMemo(() => {
    const filtered = status === 'all' ? scopedTasks : scopedTasks.filter(task => task.estatus === status);
    return mode === 'tasks' ? sortWorkspaceTasks(filtered, sortOrder, locale) : filtered;
  }, [scopedTasks, status, mode, sortOrder, locale]);
  const statusCounts = useMemo(() => countTaskStatuses(scopedTasks, mode === 'agenda' ? agendaView === 'unscheduled' ? 'unscheduled' : 'scheduled' : 'all'), [scopedTasks, mode, agendaView]);
  const canSelectTask = useCallback(
    (task: Tarea) => canProgressTask(task, progressScope) || canEditTask(task, user?.id, adminProfile),
    [progressScope, user?.id, adminProfile],
  );
  const canEditPriorityTask = useCallback(
    (task: Tarea) => canEditTask(task, user?.id, adminProfile),
    [user?.id, adminProfile],
  );
  const bulkSelection = useTaskBulkSelection({
    tasks: mode === 'tasks' ? visible : [],
    canSelectTask,
    canEditPriorityTask,
    onReload,
    statusErrorMessage: t('No se pudo actualizar el estatus de las tareas seleccionadas.'),
    priorityErrorMessage: t('No se pudo actualizar la prioridad de las tareas seleccionadas.'),
  });
  const modalProject = projects.find((project) => project.id === taskToEdit?.proyecto_id) || selectedVilla || projects.find((project) => project.id === effectiveProject) || availableProjects[0] || projects[0];

  const villaId = selectedVilla?.id;
  const loadFases = useCallback(async () => {
    if (!villaId) {
      setFases([]);
      return;
    }
    try {
      const data = await getFasesByProject(villaId);
      setFases(data);
    } catch (e) {
      console.error('Error loading fases:', e);
    }
  }, [villaId]);

  useEffect(() => {
    void loadFases();
  }, [loadFases]);

  const handleDeleteFase = async (fase: Fase) => {
    if (!window.confirm(t('¿Eliminar la fase "{value0}"? Las tareas asociadas permanecerán sin fase.', { value0: fase.titulo }))) return;
    try {
      await deleteFase(fase.id);
      await loadFases();
      void onReload();
    } catch (err: any) {
      console.error('Error deleting fase:', err);
      setActionError(err?.message || t('Error al eliminar la fase.'));
    }
  };

  const toggleCollapseFase = (faseId: string) => {
    setExpandedFaseIds(prev => {
      const next = new Set(prev);
      if (next.has(faseId)) next.delete(faseId);
      else next.add(faseId);
      return next;
    });
  };

  const toggleFaseComments = (faseId: string) => {
    setOpenCommentsFaseIds(prev => {
      const next = new Set(prev);
      if (next.has(faseId)) {
        next.delete(faseId);
      } else {
        next.add(faseId);
        // Ensure phase itself is expanded if it was collapsed
        setExpandedFaseIds(cPrev => {
          const cNext = new Set(cPrev);
          cNext.add(faseId);
          return cNext;
        });
      }
      return next;
    });
  };

  const groupedByFase = useMemo(() => {
    if (!fases.length) return null;
    const groups = new Map<string, { fase: Fase; tasks: Tarea[] }>();
    for (const fase of fases) {
      groups.set(fase.id, { fase, tasks: [] });
    }
    const unassigned: Tarea[] = [];
    for (const task of visible) {
      if (task.fase_id && groups.has(task.fase_id)) {
        groups.get(task.fase_id)!.tasks.push(task);
      } else {
        unassigned.push(task);
      }
    }
    return {
      fasesList: Array.from(groups.values()),
      unassigned,
    };
  }, [fases, visible]);

  useEffect(() => {
    if (!targetTaskId || loading) return;
    const target = tasks.find(task => task.id === targetTaskId);
    if (!target) { setActionError(t('No se pudo abrir la tarea. Puede haber sido eliminada o no tienes acceso.')); setTargetTaskId(null); return; }
    if (target.proyecto_id) setProjectId(target.proyecto_id);
    setAssignee('all'); setStatus('all'); setPriority('all'); setView('list');
    setExpanded(previous => new Set([...previous, target.id]));
    const timer = setTimeout(() => {
      const element = document.getElementById(`task-card-${target.id}`);
      element?.scrollIntoView({ block: 'center', behavior: 'auto' });
      element?.focus({ preventScroll: true });
      setTargetTaskId(null);
    }, 100);
    return () => clearTimeout(timer);
  }, [targetTaskId, loading, tasks, setTargetTaskId, setProjectId, setAssignee, setStatus, setPriority, t]);

  useEffect(() => {
    if (seenCreateVersion.current === createVersion || loading) return;
    seenCreateVersion.current = createVersion;
    setTaskToEdit(null);
    setTaskCreationDate(undefined);
    if (projects.length) setTaskModalOpen(true);
    else { setProjectToEdit(null); setProjectModalOpen(true); }
  }, [createVersion, loading, projects.length]);

  useEffect(() => {
    if (seenCreateFaseVersion.current === createFaseVersion || loading) return;
    seenCreateFaseVersion.current = createFaseVersion ?? 0;
    if (modalProject) {
      setFaseToEdit(null);
      setFaseModalOpen(true);
    } else if (projects.length === 0) {
      setProjectToEdit(null);
      setProjectModalOpen(true);
    }
  }, [createFaseVersion, loading, modalProject, projects.length]);

  const toggleExpand = useCallback((id: string) => setExpanded((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; }), []);
  const editTask = useCallback((task: Tarea) => { setTaskToEdit(task); setTaskModalOpen(true); }, []);
  const handleTaskUpdated = useCallback(() => {
    void onReload();
    void loadFases();
  }, [onReload, loadFases]);
  const createTaskOnDay = (day: string) => {
    setTaskToEdit(null);
    setTaskCreationDate(day);
    if (projects.length) setTaskModalOpen(true);
    else { setProjectToEdit(null); setProjectModalOpen(true); }
  };
  const selectVilla = (id: string) => {
    setDevelopment(projects.find((project) => project.id === id)?.desarrollo ?? development);
    setProjectId(id);
  };
  const clearFilters = () => {
    setDevelopment(selectedVilla?.desarrollo ?? 'all');
    setProjectId(selectedVilla?.id ?? 'all');
    setAssignee('all');
    setStatus('all');
    setPriority('all');
  };
  const changeView = (next: 'board' | 'list') => { setView(next); try { localStorage.setItem('csy_task_view', next); } catch { /* Storage is optional. */ } };
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setActionError(null);
    try { await onReload(); } finally { setRefreshing(false); }
  };
  const deleteVilla = async (project: Proyecto) => {
    if (deletingId || !window.confirm(t('¿Eliminar la villa "{value0}" en "{value1}"? Se eliminarán también todas sus tareas y subtareas.', { value0: project.villa, value1: project.desarrollo }))) return;
    setDeletingId(project.id);
    setActionError(null);
    try { await onDeleteProject(project); } catch { setActionError('No se pudo eliminar la villa. Intenta de nuevo.'); } finally { setDeletingId(null); }
  };

  const relevantScopeTasks = useMemo(() => {
    if (mode === 'tasks') {
      const villaId = selectedVilla?.id || effectiveProject;
      return villaId && villaId !== 'all'
        ? tasks.filter((t) => t.proyecto_id === villaId)
        : tasks;
    }
    return tasks.filter((t) => {
      if (development !== 'all') {
        const project = projects.find((p) => p.id === t.proyecto_id);
        if (project?.desarrollo !== development) return false;
      }
      if (effectiveProject !== 'all' && t.proyecto_id !== effectiveProject) return false;
      return true;
    });
  }, [mode, selectedVilla?.id, effectiveProject, tasks, development, projects]);

  const assignedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of relevantScopeTasks) {
      if (t.asignado_a) {
        counts.set(t.asignado_a, (counts.get(t.asignado_a) || 0) + 1);
      }
    }
    return counts;
  }, [relevantScopeTasks]);

  // Colaboradores con al menos una tarea asignada en esta villa / ámbito
  const activeStaff = useMemo(() => {
    const staffMap = new Map(staff.map((s) => [s.id, s]));
    const result: { id: string; name: string }[] = [];

    for (const [userId, count] of assignedCounts.entries()) {
      if (userId === user?.id) continue;
      if (count > 0) {
        const member = staffMap.get(userId);
        if (member) {
          result.push({
            id: member.id,
            name: member.nombre || member.full_name || member.email || userId,
          });
        } else {
          const taskProfile = relevantScopeTasks.find((t) => t.asignado_a === userId)?.profiles;
          result.push({
            id: userId,
            name: taskProfile?.nombre || userId,
          });
        }
      }
    }

    return result.sort((a, b) => a.name.localeCompare(b.name));
  }, [staff, assignedCounts, user?.id, relevantScopeTasks]);

  useEffect(() => {
    if (assignee !== 'all' && assignee !== 'unassigned') {
      const count = assignedCounts.get(assignee) || 0;
      if (count === 0) {
        setAssignee('all');
      }
    }
  }, [assignee, assignedCounts, setAssignee]);

  const userHasTasks = user?.id ? (assignedCounts.get(user.id) || 0) > 0 : false;

  const assigneeSelect = (
    <AppSelect aria-label={t('Responsable')} value={assignee} onChange={(event) => setAssignee(event.target.value)}>
      <option value="all">{t('Todas las tareas')}</option>
      {user?.id && (userHasTasks || !isAdmin) && <option value={user.id}>{t('Mis tareas')}</option>}
      <option value="unassigned">{t('Sin asignar')}</option>
      {activeStaff.map((person) => (
        <option key={person.id} value={person.id}>{person.name}</option>
      ))}
    </AppSelect>
  );
  const assigneeControl = <label>{t('Responsable')}{assigneeSelect}</label>;
  const templateApplied = () => {
    setTemplateOpen(false);
    void onReload();
    void loadFases();
  };

  return <section className={`task-workspace operational-panel ${mode === 'tasks' ? 'task-workspace-split' : ''}`} aria-label={mode === 'agenda' ? t('sidebar.agenda') : t('sidebar.projects')}>
    {mode === 'tasks' && <TaskLocationNav projects={projects} development={selectedVilla?.desarrollo ?? 'all'} projectId={selectedVilla?.id ?? 'all'} revealProjectId={globalSearch ? selectedVilla?.id : undefined} loading={loading} onSelect={(name, villa) => { setDevelopment(name); setProjectId(villa); }} />}
    <div className="task-workspace-content">
    {mode === 'tasks' && (
      <div className="task-location-context">
        <span>{selectedVilla ? <><span>{selectedVilla.desarrollo}</span><ChevronRight size={14} aria-hidden="true" /><strong>{selectedVilla.villa}</strong></> : <strong>{t('Selecciona una villa')}</strong>}</span>
        <div className="task-location-actions">
          {isAdmin && selectedVilla && (
            <button
              type="button"
              className="workspace-button"
              onClick={() => {
                setTaskToEdit(null);
                setTaskCreationDate(undefined);
                setTaskCreationFaseId(undefined);
                setTaskModalOpen(true);
              }}
            >
              <Plus size={15} aria-hidden="true" />
              {t('Nueva Tarea')}
            </button>
          )}
          {isAdmin && selectedVilla && (
            <button
              type="button"
              className="workspace-button"
              disabled={loading}
              onClick={() => setTemplateOpen(true)}
            >
              {t('Elegir plantilla')}
            </button>
          )}
          <button
            type="button"
            className="workspace-button workspace-icon"
            onClick={() => setReportOpen(true)}
            title={t('Informe de tareas')}
            aria-label={t('Informe de tareas')}
          >
            <Download size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    )}
    {mode === 'agenda' && <div className="workspace-filterbar"><div id={filterId} className={`workspace-filters ${mobileFiltersOpen ? 'is-open' : ''}`}>
      {mode === 'agenda' && <div className="workspace-filter-group workspace-location-filters">
        <label>{t('Desarrollo')}<AppSelect aria-label={t('Desarrollo')} value={development} onChange={(event) => { setDevelopment(event.target.value); setProjectId('all'); }}><option value="all">{t('Todos')}</option>{developments.map((item) => <option key={item} value={item}>{item}</option>)}</AppSelect></label>
        <label>{t('Villa')}<AppSelect aria-label={t('Villa')} value={effectiveProject} onChange={(event) => selectVilla(event.target.value)}><option value="all">{t('Todas')}</option>{availableProjects.map((project) => <option key={project.id} value={project.id}>{project.villa}</option>)}</AppSelect></label>
      </div>}
      <div className="workspace-filter-group workspace-work-filters">
      {mode === 'agenda' && assigneeControl}
      <label>{t('Estado')}<AppSelect aria-label={t('Estado')} value={status} onChange={(event) => setStatus(event.target.value)}>{statusOptions.map((option) => <option key={option.value} value={option.value}>{t(option.label)} ({statusCounts[option.value]})</option>)}</AppSelect></label>
      <label>{t('Prioridad')}<AppSelect aria-label={t('Prioridad')} value={priority} onChange={(event) => setPriority(event.target.value)}>{priorityOptions.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}</AppSelect></label>
      </div>
      {mode === 'agenda' && activeFilterCount > 0 && <button type="button" className="workspace-clear-filters" onClick={clearFilters}>{t('Limpiar filtros')}</button>}
    </div><div className="workspace-tools"><button type="button" className="workspace-button workspace-mobile-filter-toggle" aria-expanded={mobileFiltersOpen} aria-controls={filterId} onClick={() => setMobileFiltersOpen((previous) => !previous)}><SlidersHorizontal size={15} aria-hidden="true" />{t('Filtros')}{activeFilterCount > 0 && <span>{activeFilterCount}</span>}</button></div></div>}
    {(error || actionError) && <div role="alert" className="workspace-error">{t(error || actionError || '')}<button type="button" disabled={refreshing} onClick={() => void refresh()}>{t('Reintentar')}</button></div>}
    {mode === 'tasks' && (bulkSelection.selectedCount > 0 ? (
      <TaskBulkActionBar
        selectedCount={bulkSelection.selectedCount}
        allSelected={bulkSelection.allSelected}
        selectableCount={bulkSelection.selectableIds.length}
        showStatusActions={view !== 'board'}
        canEditPriority={bulkSelection.canEditSelectedPriority}
        updating={bulkSelection.updating}
        error={bulkSelection.error}
        onToggleAll={bulkSelection.toggleAll}
        onApplyStatus={(nextStatus) => void bulkSelection.applyStatus(nextStatus)}
        onApplyPriority={(nextPriority) => void bulkSelection.applyPriority(nextPriority)}
        onCancel={bulkSelection.clearSelection}
      />
    ) : (
      <div className="workspace-toolbar task-workspace-toolbar">
        <div className="workspace-view-switch" role="group" aria-label={t('Vista de tareas')}><button type="button" aria-pressed={view === 'list'} onClick={() => changeView('list')}><List size={16} />{t('Lista')}</button><button type="button" aria-pressed={view === 'board'} onClick={() => changeView('board')}><Columns3 size={16} />{t('Tablero')}</button></div>
        <div className="workspace-toolbar-options">
          <span className="workspace-count" role="status">{visible.length} {t(visible.length === 1 ? 'tarea' : 'tareas')}</span>
          <div className="workspace-compact-filters">
            <label className="workspace-compact-assignee"><span className="sr-only">{t('Responsable')}</span>{assigneeSelect}</label>
            {view !== 'board' && (
              <label className="workspace-compact-status"><span className="sr-only">{t('Estado')}</span><AppSelect aria-label={t('Estado')} title={t('Estado')} value={status} onChange={event => setStatus(event.target.value)}>{statusOptions.map(option => <option key={option.value} value={option.value}>{t(option.label)} ({statusCounts[option.value]})</option>)}</AppSelect></label>
            )}
            <label className="workspace-compact-priority"><span className="sr-only">{t('Prioridad')}</span><AppSelect aria-label={t('Prioridad')} title={t('Prioridad')} value={priority} onChange={event => setPriority(event.target.value)}>{priorityOptions.map(option => <option key={option.value} value={option.value}>{t(option.label)}</option>)}</AppSelect></label>
            <button type="button" role="switch" aria-checked={sortOrder === 'desc'} aria-label={t('Orden de títulos dentro de cada prioridad')} title={t(sortOrder === 'asc' ? 'Títulos ascendentes dentro de cada prioridad' : 'Títulos descendentes dentro de cada prioridad')} className="workspace-sort-switch" onClick={() => setSortOrder(previous => previous === 'asc' ? 'desc' : 'asc')}>
              {sortOrder === 'asc' ? <ArrowUpNarrowWide size={16} aria-hidden="true"/> : <ArrowDownWideNarrow size={16} aria-hidden="true"/>}
            </button>
            {activeFilterCount > 0 && <button type="button" className="workspace-compact-reset" onClick={clearFilters} aria-label={t('Limpiar filtros')} title={t('Limpiar filtros')}><RotateCcw size={14} aria-hidden="true"/></button>}
          </div>
        </div>
      </div>
    ))}
    {loading ? <div className="workspace-empty" role="status"><Loader2 size={24} className="animate-spin" /><p>{t('Cargando tareas...')}</p></div>
      : mode === 'agenda' ? <TaskAgenda tasks={visible} projectLabels={projectLabels} fullTaskProjectIds={fullTaskProjectSet} expandedTaskIds={expanded} onToggleExpand={toggleExpand} onTaskUpdated={() => void onReload()} onEditTask={editTask} onCreateTask={createTaskOnDay} selectedDate={agendaDate} view={agendaView} onDateChange={setAgendaDate} onViewChange={setAgendaView} />
      : view === 'board' ? <TaskBoard tasks={visible} showSearch={false} staffList={staff} projectLabels={projectLabels} fullTaskProjectIds={fullTaskProjectSet} expandedTaskIds={expanded} onToggleExpand={toggleExpand} onTaskUpdated={() => void onReload()} onEditTask={editTask} onMoveTask={onMoveTask} selectable={bulkSelection.hasSelectableTasks} selectedIds={bulkSelection.selectedIds} onToggleSelectTask={bulkSelection.toggleTask} />
      : (
        <div className="workspace-task-list">
          {groupedByFase ? (
            <div className="workspace-task-fases space-y-2.5 w-full">
              {groupedByFase.fasesList.map(({ fase, tasks: faseTasks }) => {
                const completedCount = faseTasks.filter((t) => t.estatus === 'completada').length;
                const totalCount = faseTasks.length;
                const percentDone = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
                const isFaseCompleted = totalCount > 0 && completedCount === totalCount;
                const isCollapsed = !expandedFaseIds.has(fase.id);
                const faseSelectableIds = faseTasks.map((t) => t.id).filter((id) => bulkSelection.selectableSet.has(id));
                const faseAllSelected = bulkSelection.isGroupSelected(faseSelectableIds);

                return (
                  <div key={fase.id} className="fase-group-container border border-slate-200 rounded-2xl bg-white shadow-2xs">
                    {/* Fase Header with Jira-style progress bar */}
                    <div className="fase-group-header flex items-center justify-between gap-2 px-3 py-2 bg-slate-50/80 border-b border-slate-100 rounded-t-2xl flex-wrap">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {faseSelectableIds.length > 0 && (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={faseAllSelected}
                            aria-label={`${t('Seleccionar fase')}: ${fase.titulo}`}
                            title={t('Seleccionar fase')}
                            onClick={() => bulkSelection.toggleGroup(faseSelectableIds)}
                            className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                              faseAllSelected
                                ? 'border-brand-500 bg-brand-500 text-white'
                                : 'border-slate-300 bg-white hover:border-brand-400'
                            }`}
                          >
                            {faseAllSelected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleCollapseFase(fase.id)}
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                          aria-label={isCollapsed ? t('Expandir fase') : t('Colapsar fase')}
                        >
                          <ChevronDown size={17} className={`transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''}`} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className={`text-sm font-bold truncate ${isFaseCompleted ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                              {fase.titulo}
                            </h3>
                            <span className="text-[11px] font-semibold text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded-full">
                              {completedCount}/{totalCount} {t(totalCount === 1 ? 'tarea' : 'tareas')}
                            </span>
                          </div>
                          {/* Jira-style progress bar */}
                          <div className="mt-1.5 flex items-center gap-2.5 max-w-xs">
                            <div className="h-1.5 flex-1 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-brand-500 rounded-full transition-all duration-300"
                                style={{ width: `${percentDone}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                              {percentDone}% {t('Done')}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setTaskToEdit(null);
                            setTaskCreationDate(undefined);
                            setTaskCreationFaseId(fase.id);
                            setTaskModalOpen(true);
                          }}
                          className="flex items-center gap-1 h-7 px-2.5 rounded-lg bg-orange-50 border border-orange-200/70 text-brand-700 hover:bg-orange-100 text-xs font-semibold transition-colors cursor-pointer"
                          title={t('Crear tarea en esta fase')}
                        >
                          <Plus size={13} />
                          <span>{t('Tarea')}</span>
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setFaseToEdit(fase);
                                setFaseModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                              title={t('Editar fase')}
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteFase(fase)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              title={t('Eliminar fase')}
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Tasks in this Fase */}
                    {!isCollapsed && (
                      <div className="bg-slate-50/20 rounded-b-2xl">
                        <div className="p-2 space-y-1.5">
                          {faseTasks.length ? (
                            faseTasks.map((task) => (
                              <TaskCard
                                key={task.id}
                                task={task}
                                staffList={staff}
                                canProgress={canProgressTask(task, progressScope)}
                                isExpanded={expanded.has(task.id)}
                                onToggleExpandId={toggleExpand}
                                onTaskUpdated={handleTaskUpdated}
                                onEditTask={editTask}
                                selectable={bulkSelection.hasSelectableTasks}
                                selected={bulkSelection.selectedIds.has(task.id)}
                                selectionDisabled={!bulkSelection.selectableSet.has(task.id)}
                                onToggleSelectId={bulkSelection.toggleTask}
                              />
                            ))
                          ) : (
                            <div className="p-4 text-center text-xs text-slate-400">
                              {t('No hay tareas en esta fase.')}
                            </div>
                          )}
                        </div>

                        {/* Comments section on this Fase (retractable) */}
                        <FaseCommentsSection
                          faseId={fase.id}
                          faseTitle={fase.titulo}
                          currentUser={user}
                          adminProfile={adminProfile}
                          isAdmin={isAdmin}
                          isOpen={openCommentsFaseIds.has(fase.id)}
                          onToggleOpen={() => toggleFaseComments(fase.id)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Unassigned Tasks */}
              {groupedByFase.unassigned.length > 0 && (
                <div className="fase-group-container border border-slate-200 rounded-2xl bg-white shadow-2xs">
                  <div className="flex items-center justify-between px-3 py-2 bg-slate-50/70 border-b border-slate-100 rounded-t-2xl">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-700">
                        {t('Tareas Generales (Sin Fase)')}
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded-full">
                        {groupedByFase.unassigned.length}
                      </span>
                    </div>
                  </div>
                  <div className="p-2 space-y-1.5 bg-slate-50/20">
                    {groupedByFase.unassigned.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        staffList={staff}
                        canProgress={canProgressTask(task, progressScope)}
                        isExpanded={expanded.has(task.id)}
                        onToggleExpandId={toggleExpand}
                        onTaskUpdated={handleTaskUpdated}
                        onEditTask={editTask}
                        selectable={bulkSelection.hasSelectableTasks}
                        selected={bulkSelection.selectedIds.has(task.id)}
                        selectionDisabled={!bulkSelection.selectableSet.has(task.id)}
                        onToggleSelectId={bulkSelection.toggleTask}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : visible.length ? (
            visible.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                staffList={staff}
                canProgress={canProgressTask(task, progressScope)}
                isExpanded={expanded.has(task.id)}
                onToggleExpandId={toggleExpand}
                onTaskUpdated={handleTaskUpdated}
                onEditTask={editTask}
                selectable={bulkSelection.hasSelectableTasks}
                selected={bulkSelection.selectedIds.has(task.id)}
                selectionDisabled={!bulkSelection.selectableSet.has(task.id)}
                onToggleSelectId={bulkSelection.toggleTask}
              />
            ))
          ) : (
            <p className="workspace-empty">{t('No hay tareas que coincidan con los filtros.')}</p>
          )}
        </div>
      )}
    </div>
    {reportOpen && <TaskReportDialog key={user?.id} projects={projects} staff={staff} initialProject={selectedVilla?.id} onClose={() => setReportOpen(false)} />}
    {templateOpen && selectedVilla && <TaskTemplateDialog key={selectedVilla.id} project={selectedVilla} onClose={() => setTemplateOpen(false)} onApplied={templateApplied} />}
    <ProjectCatalog open={catalogOpen} projects={projects} onClose={() => setCatalogOpen(false)} onSelect={(project) => { setDevelopment(project.desarrollo); setProjectId(project.id); }} onCreate={() => { setProjectToEdit(null); setProjectModalOpen(true); }} onEdit={(project) => { setProjectToEdit(project); setProjectModalOpen(true); }} onDelete={(project) => void deleteVilla(project)} deletingId={deletingId} error={actionError} />
    <CreateProjectModal isOpen={projectModalOpen} onClose={() => setProjectModalOpen(false)} onSuccess={() => { void onReload().then(() => { if (taskCreationDate) setTaskModalOpen(true); }); }} existingDesarrollos={developments} projectToEdit={projectToEdit} defaultDesarrollo={development} />
    {modalProject && faseModalOpen && (
      <CreateFaseModal
        isOpen={faseModalOpen}
        onClose={() => {
          setFaseModalOpen(false);
          setFaseToEdit(null);
        }}
        onSuccess={() => {
          void onReload();
          void loadFases();
        }}
        project={modalProject}
        faseToEdit={faseToEdit}
        nextOrder={fases.length + 1}
      />
    )}
    {modalProject && (
      <CreateTaskModal
        isOpen={taskModalOpen}
        onClose={() => {
          setTaskModalOpen(false);
          setTaskCreationDate(undefined);
          setTaskCreationFaseId(undefined);
        }}
        onSuccess={() => {
          void onReload();
          void loadFases();
        }}
        project={modalProject}
        defaultDate={taskCreationDate ?? (mode === 'agenda' && agendaView !== 'unscheduled' ? agendaDate : undefined)}
        defaultFaseId={taskCreationFaseId}
        taskToEdit={taskToEdit}
        staffList={staff}
      />
    )}
  </section>;
}
