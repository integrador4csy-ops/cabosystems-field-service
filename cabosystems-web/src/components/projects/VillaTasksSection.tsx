import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns3,
  List,
  Plus,
  Loader2,
  ChevronDown,
  ChevronRight,
  Edit2,
  Trash2,
  Download,
  FolderOpen,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getTasksByProject, getFasesByProject, deleteFase } from '../../lib/projectsApi';
import { buildTaskProgressScope, canEditTask, canProgressTask } from '../../lib/taskProgressAccess';
import { applyBulkPatchToTasks } from '../../lib/taskSelection';
import { useTaskBulkSelection } from '../../hooks/useTaskBulkSelection';
import { useTranslation } from '../../context/LanguageContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import type { ProjectVilla } from '../../types/projectAccess';
import type { Proyecto, Tarea, Fase } from '../../types/projects';
import type { Profile } from '../../types/fleet';
import { TaskBoard } from './TaskBoard';
import { TaskBulkActionBar } from './TaskBulkActionBar';
import { TaskCard } from './TaskCard';
import { CreateTaskModal } from './CreateTaskModal';
import { CreateFaseModal } from './CreateFaseModal';
import { FaseCommentsSection } from './FaseCommentsSection';
import { TaskTemplateDialog } from './TaskTemplateDialog';
import { TaskReportDialog } from './TaskReportDialog';
import { AppSelect } from '../ui/AppSelect';
import './TaskWorkspace.css';

interface VillaTasksSectionProps {
  villa: ProjectVilla;
  staff: Profile[];
  admin: boolean;
  onTaskCountChange?: (count: number) => void;
}

export function VillaTasksSection({
  villa,
  staff,
  admin,
  onTaskCountChange,
}: VillaTasksSectionProps) {
  const { t } = useTranslation();
  const { user, adminProfile, isAdmin } = useAdminAuth();

  const [tasks, setTasks] = useState<Tarea[]>([]);
  const [fases, setFases] = useState<Fase[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'list' | 'board'>('list');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
  const [expandedFaseIds, setExpandedFaseIds] = useState<Set<string>>(new Set());
  const [openCommentsFaseIds, setOpenCommentsFaseIds] = useState<Set<string>>(new Set());

  // Dialogs
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<Tarea | null>(null);
  const [taskCreationFaseId, setTaskCreationFaseId] = useState<string | undefined>(undefined);
  const [faseModalOpen, setFaseModalOpen] = useState(false);
  const [faseToEdit, setFaseToEdit] = useState<Fase | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const projectAdapter = useMemo<Proyecto>(() => ({
    id: villa.id,
    desarrollo: villa.desarrollo,
    desarrollo_id: villa.desarrollo_id,
    villa: villa.villa,
    integrador_id: villa.integrador_id,
    tecnico_id: villa.tecnico_id,
    numero_proyecto: villa.numero_proyecto,
    cliente: villa.cliente,
    descripcion: villa.descripcion || null,
    estatus: villa.estatus,
    latitud: villa.latitud,
    longitud: villa.longitud,
    radio_geocerca_m: villa.radio_geocerca_m,
  }), [villa]);

  const progressScope = useMemo(
    () => buildTaskProgressScope(user?.id, adminProfile, new Set([villa.id])),
    [user?.id, adminProfile, villa.id]
  );

  const loadData = useCallback(async () => {
    try {
      const [fetchedTasks, fetchedFases] = await Promise.all([
        getTasksByProject(villa.id, undefined, 'villa'),
        getFasesByProject(villa.id),
      ]);
      setTasks(fetchedTasks);
      setFases(fetchedFases);
      onTaskCountChange?.(fetchedTasks.length);
    } catch (err) {
      console.error('Error loading villa tasks and fases:', err);
    } finally {
      setLoading(false);
    }
  }, [villa.id, onTaskCountChange]);

  const taskIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    taskIdsRef.current = new Set(tasks.map((t) => t.id));
  }, [tasks]);

  useEffect(() => {
    setLoading(true);
    void loadData();

    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => { void loadData(); }, 400);
    };

    const channel = supabase
      .channel(`villa_tasks_${villa.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tareas', filter: `proyecto_id=eq.${villa.id}` }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fases', filter: `proyecto_id=eq.${villa.id}` }, scheduleReload)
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
  }, [villa.id, loadData]);

  const toggleExpandTask = useCallback((id: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleEditTask = useCallback((task: Tarea) => {
    setTaskToEdit(task);
    setTaskModalOpen(true);
  }, []);

  const toggleCollapseFase = (id: string) => {
    setExpandedFaseIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleFaseComments = (id: string) => {
    setOpenCommentsFaseIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMoveTask = async (task: Tarea, newStatus: Tarea['estatus']) => {
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, estatus: newStatus } : t)));
    try {
      await supabase.from('tareas').update({ estatus: newStatus }).eq('id', task.id);
    } catch (err) {
      console.error('Failed to move task:', err);
      void loadData();
    }
  };

  const handleDeleteFase = async (fase: Fase) => {
    if (!window.confirm(t('¿Eliminar la fase "{value0}" y todas sus tareas asociadas?', { value0: fase.titulo }))) {
      return;
    }
    try {
      await deleteFase(fase.id);
      await loadData();
    } catch (err) {
      console.error('Error deleting fase:', err);
      alert(t('Error al eliminar la fase.'));
    }
  };

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (statusFilter !== 'all' && task.estatus !== statusFilter) return false;
      if (priorityFilter !== 'all' && task.prioridad !== priorityFilter) return false;
      return true;
    });
  }, [tasks, statusFilter, priorityFilter]);

  const tasksByFase = useMemo(() => {
    const map = new Map<string, Tarea[]>();
    for (const task of filteredTasks) {
      const key = task.fase_id || 'no-fase';
      const list = map.get(key) || [];
      list.push(task);
      map.set(key, list);
    }
    return map;
  }, [filteredTasks]);

  const projectLabels = useMemo(() => ({
    [villa.id]: `${villa.desarrollo} · ${villa.villa}`,
  }), [villa]);

  const fullTaskProjectSet = useMemo(() => new Set([villa.id]), [villa.id]);

  const canSelectTask = useCallback(
    (task: Tarea) => canProgressTask(task, progressScope) || canEditTask(task, user?.id, adminProfile),
    [progressScope, user?.id, adminProfile],
  );
  const canEditPriorityTask = useCallback(
    (task: Tarea) => canEditTask(task, user?.id, adminProfile),
    [user?.id, adminProfile],
  );

  const bulkSelection = useTaskBulkSelection({
    tasks: filteredTasks,
    canSelectTask,
    canEditPriorityTask,
    onOptimisticUpdate: useCallback((updatedIds, patch) => {
      setTasks((prev) => applyBulkPatchToTasks(prev, updatedIds, patch));
    }, []),
    onReload: loadData,
    statusErrorMessage: t('No se pudo actualizar el estatus de las tareas seleccionadas.'),
    priorityErrorMessage: t('No se pudo actualizar la prioridad de las tareas seleccionadas.'),
  });

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500 gap-2">
        <Loader2 size={20} className="animate-spin" />
        <span className="text-sm">{t('Cargando tareas de la villa...')}</span>
      </div>
    );
  }

  return (
    <div className="villa-tasks-section flex flex-col min-h-0 flex-1">
      {/* Top Toolbar (temporarily replaced by bulk selection bar when tasks are selected) */}
      {bulkSelection.selectedCount > 0 ? (
        <TaskBulkActionBar
          selectedCount={bulkSelection.selectedCount}
          allSelected={bulkSelection.allSelected}
          selectableCount={bulkSelection.selectableIds.length}
          showStatusActions={view !== 'board'}
          canEditPriority={bulkSelection.canEditSelectedPriority}
          updating={bulkSelection.updating}
          error={bulkSelection.error}
          className="p-3.5 min-h-[61px] bg-slate-50/60"
          onToggleAll={bulkSelection.toggleAll}
          onApplyStatus={(status) => void bulkSelection.applyStatus(status)}
          onApplyPriority={(priority) => void bulkSelection.applyPriority(priority)}
          onCancel={bulkSelection.clearSelection}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 border-b border-slate-200 bg-slate-50/60">
          <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
            {/* View switcher: Lista primero, solo iconos */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                className={`p-1.5 rounded-md transition-colors ${
                  view === 'list' ? 'bg-orange-50 text-brand-600' : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setView('list')}
                title={t('Lista')}
                aria-label={t('Lista')}
              >
                <List size={15} />
              </button>
              <button
                type="button"
                className={`p-1.5 rounded-md transition-colors ${
                  view === 'board' ? 'bg-orange-50 text-brand-600' : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setView('board')}
                title={t('Tablero')}
                aria-label={t('Tablero')}
              >
                <Columns3 size={15} />
              </button>
            </div>

            {/* Status Filter (only needed in List view; Board already has columns) */}
            {view !== 'board' && (
              <div className="w-32">
                <AppSelect
                  aria-label={t('Estatus')}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">{t('Todas')}</option>
                  <option value="pendiente">{t('Pendientes')}</option>
                  <option value="en_proceso">{t('En proceso')}</option>
                  <option value="completada">{t('Completadas')}</option>
                </AppSelect>
              </div>
            )}

            {/* Priority Filter */}
            <div className="w-32">
              <AppSelect
                aria-label={t('Prioridad')}
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">{t('Prioridades')}</option>
                <option value="alta">{t('Alta')}</option>
                <option value="media">{t('Media')}</option>
                <option value="baja">{t('Baja')}</option>
              </AppSelect>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {admin && (
              <>
                <button
                  type="button"
                  onClick={() => setTemplateOpen(true)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  title={t('Elegir plantilla')}
                >
                  <FolderOpen size={14} className="text-amber-500" />
                  <span>{t('Plantilla')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  title={t('Descargar reporte')}
                >
                  <Download size={14} className="text-slate-500" />
                  <span>{t('Reporte')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFaseToEdit(null);
                    setFaseModalOpen(true);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Plus size={14} />
                  <span>{t('Fase')}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Content: Board or List */}
      <div className="flex-1 min-h-0 overflow-auto p-4 bg-slate-50/30">
        {view === 'board' ? (
          <TaskBoard
            tasks={filteredTasks}
            showSearch={false}
            staffList={staff}
            projectLabels={projectLabels}
            fullTaskProjectIds={fullTaskProjectSet}
            expandedTaskIds={expandedTaskIds}
            onToggleExpand={toggleExpandTask}
            onMoveTask={handleMoveTask}
            onTaskUpdated={loadData}
            onEditTask={handleEditTask}
            selectable={bulkSelection.hasSelectableTasks}
            selectedIds={bulkSelection.selectedIds}
            onToggleSelectTask={bulkSelection.toggleTask}
          />
        ) : (
          /* List View by Fases */
          <div className="space-y-4 max-w-4xl mx-auto">
            {/* Render all Fases */}
            {fases.map((fase) => {
              const faseTasks = tasksByFase.get(fase.id) || [];
              const faseTaskIds = faseTasks.map((item) => item.id);
              const faseSelectableIds = faseTaskIds.filter((id) => bulkSelection.selectableSet.has(id));
              const faseAllSelected = bulkSelection.isGroupSelected(faseSelectableIds);
              const isCollapsed = !expandedFaseIds.has(fase.id);
              const completedCount = faseTasks.filter((t) => t.estatus === 'completada').length;
              const totalCount = faseTasks.length;
              const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
              const isFaseCompleted = totalCount > 0 && completedCount === totalCount;

              return (
                <div key={fase.id} className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                  {/* Fase Header */}
                  <div className="flex items-center justify-between p-3.5 bg-slate-50/80 border-b border-slate-200 gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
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
                        className="flex items-center gap-2 text-left font-semibold text-slate-800 text-sm flex-1 min-w-0"
                        onClick={() => toggleCollapseFase(fase.id)}
                      >
                        {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                        <span className={`truncate ${isFaseCompleted ? 'line-through text-slate-400' : ''}`}>{fase.titulo}</span>
                        <span className="text-xs font-normal text-slate-500">
                          ({completedCount}/{totalCount} · {percent}%)
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {admin && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setTaskToEdit(null);
                              setTaskCreationFaseId(fase.id);
                              setTaskModalOpen(true);
                            }}
                            className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-orange-600 hover:bg-orange-50 transition-colors"
                          >
                            <Plus size={13} />
                            <span>{t('Tarea')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFaseToEdit(fase);
                              setFaseModalOpen(true);
                            }}
                            className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors"
                            title={t('Editar fase')}
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFase(fase)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                            title={t('Eliminar fase')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Tasks List */}
                  {!isCollapsed && (
                    <div className="p-3 space-y-2">
                      {faseTasks.length > 0 ? (
                        faseTasks.map((task) => (
                          <TaskCard
                            key={task.id}
                            task={task}
                            staffList={staff}
                            canProgress={canProgressTask(task, progressScope)}
                            isExpanded={expandedTaskIds.has(task.id)}
                            onToggleExpandId={toggleExpandTask}
                            onTaskUpdated={loadData}
                            onEditTask={handleEditTask}
                            selectable={bulkSelection.hasSelectableTasks}
                            selected={bulkSelection.selectedIds.has(task.id)}
                            selectionDisabled={!bulkSelection.selectableSet.has(task.id)}
                            onToggleSelectId={bulkSelection.toggleTask}
                          />
                        ))
                      ) : (
                        <p className="text-xs text-slate-400 p-2 text-center">{t('No hay tareas en esta fase.')}</p>
                      )}

                      {/* Comments for this Fase */}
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

            {/* Tasks with No Fase */}
            {(() => {
              const noFaseTasks = tasksByFase.get('no-fase') || [];
              if (noFaseTasks.length === 0) return null;
              const noFaseSelectableIds = noFaseTasks
                .map((item) => item.id)
                .filter((id) => bulkSelection.selectableSet.has(id));
              const noFaseAllSelected = bulkSelection.isGroupSelected(noFaseSelectableIds);
              return (
              <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                <div className="flex items-center justify-between p-3.5 bg-slate-50/80 border-b border-slate-200 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {noFaseSelectableIds.length > 0 && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={noFaseAllSelected}
                        aria-label={`${t('Seleccionar fase')}: ${t('Tareas generales (Sin fase)')}`}
                        title={t('Seleccionar fase')}
                        onClick={() => bulkSelection.toggleGroup(noFaseSelectableIds)}
                        className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                          noFaseAllSelected
                            ? 'border-brand-500 bg-brand-500 text-white'
                            : 'border-slate-300 bg-white hover:border-brand-400'
                        }`}
                      >
                        {noFaseAllSelected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                      </button>
                    )}
                    <h4 className="font-semibold text-slate-700 text-sm truncate">{t('Tareas generales (Sin fase)')}</h4>
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">
                    {noFaseTasks.length} {t('tareas')}
                  </span>
                </div>
                <div className="p-3 space-y-2">
                  {noFaseTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      staffList={staff}
                      canProgress={canProgressTask(task, progressScope)}
                      isExpanded={expandedTaskIds.has(task.id)}
                      onToggleExpandId={toggleExpandTask}
                      onTaskUpdated={loadData}
                      onEditTask={handleEditTask}
                      selectable={bulkSelection.hasSelectableTasks}
                      selected={bulkSelection.selectedIds.has(task.id)}
                      selectionDisabled={!bulkSelection.selectableSet.has(task.id)}
                      onToggleSelectId={bulkSelection.toggleTask}
                    />
                  ))}
                </div>
              </div>
              );
            })()}

            {filteredTasks.length === 0 && (
              <div className="p-8 text-center text-slate-400 text-sm">
                {t('No hay tareas que coincidan con los filtros seleccionados.')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Task Modal */}
      {taskModalOpen && (
        <CreateTaskModal
          isOpen={taskModalOpen}
          onClose={() => setTaskModalOpen(false)}
          onSuccess={() => {
            setTaskModalOpen(false);
            void loadData();
          }}
          project={projectAdapter}
          defaultFaseId={taskCreationFaseId}
          taskToEdit={taskToEdit}
          staffList={staff}
        />
      )}

      {/* Fase Modal */}
      {faseModalOpen && (
        <CreateFaseModal
          isOpen={faseModalOpen}
          onClose={() => setFaseModalOpen(false)}
          onSuccess={() => {
            setFaseModalOpen(false);
            void loadData();
          }}
          project={projectAdapter}
          faseToEdit={faseToEdit}
        />
      )}

      {/* Template Dialog */}
      {templateOpen && (
        <TaskTemplateDialog
          project={projectAdapter}
          onClose={() => setTemplateOpen(false)}
          onApplied={() => {
            setTemplateOpen(false);
            void loadData();
          }}
        />
      )}

      {/* Report Dialog */}
      {reportOpen && (
        <TaskReportDialog
          projects={[projectAdapter]}
          staff={staff}
          initialProject={villa.id}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
}
