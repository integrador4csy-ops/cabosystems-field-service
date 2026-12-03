import { AppSelect } from '../ui/AppSelect';
import { layoutViewport } from '../../lib/layoutViewport';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useTranslation } from '../../context/LanguageContext';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  ChevronDown,
  X,
  UserRound,
  UserPlus,
  Layers,
  AlignLeft,
  MapPin,
  CheckSquare,
} from 'lucide-react';
import type { Tarea, Subtarea } from '../../types/projects';
import type { Profile } from '../../types/fleet';
import { TaskActionsMenu } from './TaskActionsMenu';
import { isOverdue, formatShortDateKey } from '../../lib/taskDates';
import { splitProjectLabel } from '../../lib/projectLocation';
import {
  createSubtask,
  deleteSubtask,
  deleteTask,
  GENERAL_TASK_PROJECT_SENTINEL,
  updateTask,
  recordTaskProgress,
} from '../../lib/projectsApi';
import { taskProgressRequestId } from '../../lib/taskProgress';
import { buildTaskProgressScope, canDeleteTask, canEditTask, canProgressTask } from '../../lib/taskProgressAccess';
import { TaskProgressDialog } from './TaskProgressDialog';
import { TaskProgressHistory } from './TaskProgressHistory';

function formatHour12(timeStr: string): string {
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const h = parseInt(parts[0], 10);
  if (Number.isNaN(h)) return timeStr.slice(0, 5);
  const m = parts[1].slice(0, 2);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 || 12;
  return `${displayH}:${m} ${ampm}`;
}

interface TaskCardProps {
  task: Tarea;
  variant?: 'list' | 'board';
  projectLabel?: string;
  showProject?: boolean;
  showStatus?: boolean;
  canProgress?: boolean;
  showScheduledDate?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onToggleExpandId?: (taskId: string) => void;
  onTaskUpdated: () => void;
  onEditTask: (task: Tarea) => void;
  staffList?: Profile[];
  selectable?: boolean;
  selected?: boolean;
  selectionDisabled?: boolean;
  onToggleSelect?: () => void;
  onToggleSelectId?: (taskId: string) => void;
  defaultDetailOpen?: boolean;
  hideCard?: boolean;
  onDetailClose?: () => void;
}

export const TaskCard: React.FC<TaskCardProps> = React.memo(({
  task,
  variant = 'list',
  projectLabel,
  showProject,
  showStatus,
  canProgress: canProgressProp,
  showScheduledDate = true,
  onTaskUpdated,
  onEditTask,
  staffList,
  selectable = false,
  selected = false,
  selectionDisabled = false,
  onToggleSelect,
  onToggleSelectId,
  defaultDetailOpen = false,
  hideCard = false,
  onDetailClose,
}) => {
  const { t, locale } = useTranslation();
  const { user, adminProfile, isAdmin } = useAdminAuth();
  const canEditThisTask = canEditTask(task, user?.id, adminProfile);
  const canDeleteThisTask = Boolean(isAdmin && canDeleteTask(adminProfile));
  const canProgress = (canProgressProp ?? canProgressTask(task, buildTaskProgressScope(user?.id, adminProfile))) || canEditThisTask;
  const shouldShowProject = showProject ?? Boolean(projectLabel);
  const projectParts = splitProjectLabel(shouldShowProject ? projectLabel : undefined);
  const formattedHour = task.hora_programada ? formatHour12(task.hora_programada) : '';
  const scheduleDisplayLabel = showScheduledDate
    ? task.fecha_programada
      ? `${formatShortDateKey(task.fecha_programada, locale)}${formattedHour ? ` · ${formattedHour}` : ''}`
      : formattedHour || t('Sin fecha')
    : formattedHour || t('Todo el día');
  const [failedAvatar, setFailedAvatar] = useState('');
  const assigneeName = task.profiles?.nombre || t(task.asignado_a ? 'Responsable' : 'Sin asignar');
  const initials = task.profiles?.nombre?.split(' ').filter(Boolean).map(part => part[0]).slice(0, 2).join('');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [isAddingSubtask, setIsAddingSubtask] = useState(false);
  const [detailOpen, setDetailOpen] = useState(Boolean(defaultDetailOpen));
  const closeDetail = () => {
    setDetailOpen(false);
    onDetailClose?.();
  };

  useEffect(() => {
    if (!detailOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDetail();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [detailOpen]);

  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [subtasksState, setSubtasksState] = useState<{
    source: Subtarea[] | undefined;
    list: Subtarea[];
  }>(() => ({
    source: task.subtareas,
    list: task.subtareas || [],
  }));
  if (subtasksState.source !== task.subtareas) {
    setSubtasksState({
      source: task.subtareas,
      list: task.subtareas || [],
    });
  }
  const subtasks = subtasksState.list;
  const setSubtasks = (updater: (prev: Subtarea[]) => Subtarea[]) => {
    setSubtasksState((prev) => ({
      source: prev.source,
      list: updater(prev.list),
    }));
  };
  const [pendingProgress, setPendingProgress] = useState<{
    requestId: string;
    subtask: Subtarea;
  } | null>(null);

  const assignDropdownRef = useRef<HTMLDivElement>(null);
  const assignMenuRef = useRef<HTMLDivElement>(null);
  const [assignDropdownOpen, setAssignDropdownOpen] = useState(false);
  const [assignMenuPos, setAssignMenuPos] = useState<{ top: number; left: number; openUp: boolean; maxListHeight: number } | null>(null);
  const [assignSearch, setAssignSearch] = useState('');
  const [assigning, setAssigning] = useState(false);

  const toggleAssignDropdown = () => {
    if (assignDropdownOpen) {
      setAssignDropdownOpen(false);
      return;
    }
    const layout = layoutViewport();
    const rect = assignDropdownRef.current ? layout.rect(assignDropdownRef.current) : undefined;
    if (rect) {
      const menuWidth = 224;
      const spaceBelow = layout.height - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const neededHeight = 195;
      const openUp = spaceBelow < neededHeight && spaceAbove > spaceBelow;
      const availableHeight = openUp ? spaceAbove : spaceBelow;
      const maxListHeight = Math.max(96, Math.min(152, availableHeight - 52));
      const preferredLeft = rect.left + menuWidth + 12 <= layout.width
        ? rect.left - 12
        : rect.right - menuWidth + 12;
      const left = Math.max(8, Math.min(preferredLeft, layout.width - menuWidth - 8));
      const top = openUp ? rect.top - 6 : rect.bottom + 6;
      setAssignMenuPos({ top, left, openUp, maxListHeight });
    }
    setAssignDropdownOpen(true);
  };

  useEffect(() => {
    if (!assignDropdownOpen) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        assignDropdownRef.current &&
        !assignDropdownRef.current.contains(target) &&
        (!assignMenuRef.current || !assignMenuRef.current.contains(target))
      ) {
        setAssignDropdownOpen(false);
      }
    };
    const handleScrollOrResize = () => setAssignDropdownOpen(false);
    document.addEventListener('mousedown', handleClick);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [assignDropdownOpen]);

  const filteredStaff = useMemo(() => {
    if (!assignDropdownOpen) return [];
    const list = [...(staffList || [])];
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
    if (!assignSearch.trim()) return list;
    const q = assignSearch.toLowerCase();
    return list.filter((s) => {
      const name = (s.nombre || s.full_name || '').toLowerCase();
      const email = (s.email || '').toLowerCase();
      const role = (s.rol || '').toLowerCase();
      return name.includes(q) || email.includes(q) || role.includes(q);
    });
  }, [assignDropdownOpen, staffList, assignSearch, user, adminProfile]);

  const handleQuickAssign = async (staffId: string | null) => {
    try {
      setAssigning(true);
      await updateTask(task.id, { asignado_a: staffId });
      setAssignDropdownOpen(false);
      onTaskUpdated();
    } catch (err) {
      console.error('Error assigning task:', err);
    } finally {
      setAssigning(false);
    }
  };

  const completedSubtasks = subtasks.filter((s) => s.completada).length;
  const totalSubtasks = subtasks.length;
  const hasSubtasks = totalSubtasks > 0;
  const progressPercent =
    totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;

  const handleToggleSubtask = (sub: Subtarea) => {
    if (!canProgress || pendingProgress) return;
    setPendingProgress({ requestId: taskProgressRequestId(), subtask: sub });
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim() || addingSubtask) return;

    setAddingSubtask(true);
    try {
      const created = await createSubtask({
        tarea_id: task.id,
        titulo: newSubtaskTitle.trim(),
      });
      setSubtasks((prev) => [...prev, created]);
      setNewSubtaskTitle('');
      onTaskUpdated();
    } catch (err) {
      console.error('Error creating subtask:', err);
    } finally {
      setAddingSubtask(false);
    }
  };

  const handleDeleteSubtask = async (subId: string) => {
    setSubtasks((prev) => prev.filter((s) => s.id !== subId));
    try {
      await deleteSubtask(subId);
      onTaskUpdated();
    } catch (err) {
      console.error('Error deleting subtask:', err);
    }
  };

  const handleStatusChange = async (
    newStatus: 'pendiente' | 'en_proceso' | 'completada'
  ) => {
    if (newStatus === task.estatus || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      await updateTask(task.id, { estatus: newStatus });
      await onTaskUpdated();
    } catch (err) {
      console.error('Error changing task status:', err);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const confirmProgress = async (comment: string, photo: File | null) => {
    if (!pendingProgress || !user) throw new Error(t('La sesión cambió. Intenta de nuevo.'));
    setUpdatingStatus(true);
    try {
      const subtask = pendingProgress.subtask;
      await recordTaskProgress({
        requestId: pendingProgress.requestId,
        taskId: task.id,
        projectId: task.proyecto_id || GENERAL_TASK_PROJECT_SENTINEL,
        actorId: user.id,
        subtaskId: subtask.id,
        subtaskCompleted: !subtask.completada,
        comment,
        photo,
      });
      setSubtasks((previous) =>
        previous.map((item) =>
          item.id === subtask.id ? { ...item, completada: !subtask.completada } : item
        )
      );
      await onTaskUpdated();
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!window.confirm(t("¿Estás seguro de eliminar la tarea \"{value0}\"?", { value0: task.titulo }))) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteTask(task.id);
      onTaskUpdated();
    } catch (err) {
      console.error('Error deleting task:', err);
      setIsDeleting(false);
    }
  };

  // TailAdmin Pill Badge Configuration (Light theme harmonious with CaboSystems)
  const statusConfig = {
    pendiente: {
      label: t("Pendiente"),
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400',
      icon: <Clock size={11} className="text-slate-500" />,
    },
    en_proceso: {
      label: t("En Proceso"),
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 font-semibold',
      dotClass: 'bg-blue-500',
      icon: <Loader2 size={11} className="animate-spin text-blue-600" />,
    },
    completada: {
      label: t("Completada"),
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/90 font-semibold',
      dotClass: 'bg-emerald-500',
      icon: <CheckCircle2 size={11} className="text-emerald-600" />,
    },
  }[task.estatus] || {
    label: task.estatus,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    icon: null,
  };
  const priorityConfig = {
    alta: { label: t('Alta'), className: 'border-red-200 bg-red-50 text-red-700', dotClass: 'bg-red-500' },
    media: { label: t('Media'), className: 'border-amber-200 bg-amber-50 text-amber-700', dotClass: 'bg-amber-500' },
    baja: { label: t('Baja'), className: 'border-slate-200 bg-white text-slate-500', dotClass: 'bg-slate-400' },
  }[task.prioridad || 'media'];
  const headerDotClass = task.estatus === 'completada' ? 'bg-emerald-500' : priorityConfig.dotClass;
  const priorityBadge = <span className={`task-priority-badge inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${priorityConfig.className}`}>{priorityConfig.label}</span>;

  const historyVersion = `${task.estatus}:${subtasks.map(subtask => `${subtask.id}:${subtask.completada}`).join(',')}`;

  const selectionCheckbox = selectable ? (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      disabled={selectionDisabled}
      onClick={(e) => {
        e.stopPropagation();
        if (selectionDisabled) return;
        if (onToggleSelectId) onToggleSelectId(task.id);
        else onToggleSelect?.();
      }}
      title={
        selectionDisabled
          ? t('Sin permiso para cambiar el estatus de esta tarea')
          : selected
          ? t('Deseleccionar tarea')
          : t('Seleccionar tarea')
      }
      aria-label={
        selectionDisabled
          ? t('Sin permiso para cambiar el estatus de esta tarea')
          : selected
          ? t('Deseleccionar tarea')
          : t('Seleccionar tarea')
      }
      className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition-colors ${
        selectionDisabled
          ? 'border-slate-200 bg-slate-100 opacity-50 cursor-not-allowed'
          : selected
          ? 'border-brand-500 bg-brand-500 text-white cursor-pointer'
          : 'border-slate-300 bg-white hover:border-brand-400 cursor-pointer'
      }`}
    >
      {selected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
    </button>
  ) : null;

  return (
    <>
    {!hideCard && (
    <div
      id={`task-card-${task.id}`}
      tabIndex={-1}
      className={`${variant === 'board' ? 'task-card-board' : ''} ${hasSubtasks ? 'has-subtasks' : 'no-subtasks'} rounded-2xl border bg-white transition-all duration-200 shadow-2xs hover:shadow-xs hover:border-slate-300 ${
        selected
          ? 'border-brand-400 ring-1 ring-brand-200 bg-orange-50/20'
          : task.estatus === 'completada'
          ? 'border-emerald-200 bg-emerald-50/15'
          : 'border-slate-200'
      }`}
    >
      {/* Compact 3-Row Card Layout matching Mobile */}
      <div
        role="button"
        tabIndex={0}
        aria-label={t("Ver detalles de {value0}", { value0: task.titulo })}
        onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setDetailOpen(true); } }}
        onClick={() => setDetailOpen(true)}
        className={`task-card-header select-none cursor-pointer ${variant === 'board' ? 'task-card-header-board' : 'flex items-stretch'}`}
      >
        {variant !== 'board' && selectionCheckbox ? (
          <div
            className="flex items-center justify-center px-3 border-r border-slate-200 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {selectionCheckbox}
          </div>
        ) : null}
        <div className={variant === 'board' ? 'contents' : 'flex-1 min-w-0 flex flex-col items-stretch gap-1.5 px-3 py-2'}>
        {/* Row 1: In board view (narrow columns) stack date/priority above full-width title; in list view keep 1 compact row */}
        {variant === 'board' ? (
          <>
            <div className="flex items-center justify-between gap-2 min-w-0 w-full">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {selectionCheckbox}
                <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${headerDotClass}`} aria-hidden="true" />
                <span
                  className={`task-card-context text-[11px] font-semibold truncate ${
                    isOverdue(task) ? 'task-overdue text-red-600' : 'text-slate-500'
                  }`}
                  title={scheduleDisplayLabel}
                >
                  {scheduleDisplayLabel}
                  {isOverdue(task) && <span> · {t('Vencida')}</span>}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {priorityBadge}
              </div>
            </div>
            <h4
              title={task.titulo}
              className={`min-w-0 w-full text-[13.5px] font-semibold text-slate-900 leading-snug line-clamp-2 ${
                task.estatus === 'completada' ? 'line-through text-slate-400' : ''
              }`}
            >
              {task.titulo}
            </h4>
            {task.fases?.titulo && (
              <div className="flex items-center w-full min-w-0">
                <span
                  title={task.fases.titulo}
                  className="inline-flex items-center gap-1 max-w-full rounded-md border border-slate-200/80 bg-slate-100/80 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600"
                >
                  <Layers size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="truncate">{task.fases.titulo}</span>
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="flex items-start justify-between gap-2 min-w-0 w-full">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <h4
                title={task.titulo}
                className={`min-w-0 text-[13.5px] font-semibold text-slate-900 leading-snug line-clamp-2 ${
                  task.estatus === 'completada' ? 'line-through text-slate-400' : ''
                }`}
              >
                {task.titulo}
              </h4>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${headerDotClass}`} aria-hidden="true" />
              <span
                className={`task-card-context text-[11px] font-semibold whitespace-nowrap ${
                  isOverdue(task) ? 'task-overdue text-red-600' : 'text-slate-500'
                }`}
                title={scheduleDisplayLabel}
              >
                {scheduleDisplayLabel}
                {isOverdue(task) && <span> · {t('Vencida')}</span>}
              </span>
              {priorityBadge}
            </div>
          </div>
        )}

        {/* Row 2: Development Initials + Villa + Status Pill | Subtasks, Assignee & Actions */}
        <div className="task-card-board-footer flex items-center justify-between gap-2 w-full min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
            {shouldShowProject && (projectParts.developmentInitials || projectParts.villa) && (
              <span
                className="inline-flex items-center gap-1.5 min-w-0 max-w-full"
                title={projectLabel || ''}
              >
                {projectParts.developmentInitials && (
                  <span className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-600 shrink-0">
                    {projectParts.developmentInitials}
                  </span>
                )}
                {projectParts.villa && (
                  <span className="text-xs font-semibold text-slate-800 truncate">
                    {projectParts.villa}
                  </span>
                )}
              </span>
            )}

            {(showStatus ?? variant === 'list') && (
              <div className="relative inline-flex items-center shrink-0" onClick={(e) => e.stopPropagation()}>
                <AppSelect
                  id={`task-status-${task.id}`}
                  value={task.estatus}
                  onChange={(event) => handleStatusChange(event.target.value as Tarea['estatus'])}
                  disabled={updatingStatus || !canProgress}
                  aria-label={t("Cambiar estatus de la tarea")}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] uppercase tracking-wide ${statusConfig.badgeClass}`}
                  triggerContent={<>
                  <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dotClass}`} />
                  <span>{statusConfig.label}</span>
                  <ChevronDown size={11} className="opacity-60 -mr-0.5" />
                  </>}
                >
                  <option value="pendiente">{t("Pendiente")}</option>
                  <option value="en_proceso">{t("En Proceso")}</option>
                  <option value="completada">{t("Completada")}</option>
                </AppSelect>
              </div>
            )}
          </div>

          <div className="task-card-board-footer-right flex items-center gap-1.5 shrink-0">
            {totalSubtasks > 0 && (
              <span
                aria-label={`${t('Subtareas')} ${completedSubtasks}/${totalSubtasks}`}
                className="task-subtasks-count text-[11px] font-medium text-slate-600 px-2 py-0.5 rounded-md bg-slate-100"
              >
                {completedSubtasks}/{totalSubtasks}
              </span>
            )}
            {isAdmin && staffList ? (
              <div className="relative shrink-0 flex items-center" ref={assignDropdownRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleAssignDropdown();
                  }}
                  className={`task-assignee-avatar flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full transition-all cursor-pointer ${
                    assignDropdownOpen
                      ? 'ring-2 ring-blue-500 ring-offset-1'
                      : 'hover:ring-2 hover:ring-brand-400/60'
                  } ${
                    !task.asignado_a
                      ? 'border border-orange-200 bg-orange-50 text-brand-600 hover:bg-orange-100'
                      : 'bg-slate-100 text-[10px] font-medium text-slate-700'
                  }`}
                  title={task.asignado_a ? `${assigneeName} · ${t('Cambiar asignado')}` : t('Asignar ya')}
                  aria-label={task.asignado_a ? `${assigneeName} · ${t('Cambiar asignado')}` : t('Asignar ya')}
                  aria-expanded={assignDropdownOpen}
                >
                  {!task.asignado_a ? (
                    <UserPlus size={12} aria-hidden="true" />
                  ) : task.profiles?.avatar_url && task.profiles.avatar_url !== failedAvatar ? (
                    <img src={task.profiles.avatar_url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" onError={() => setFailedAvatar(task.profiles?.avatar_url || '')} />
                  ) : (
                    initials || <UserRound size={13} aria-hidden="true" />
                  )}
                </button>
                {assignDropdownOpen && assignMenuPos && createPortal(
                  <div
                    ref={assignMenuRef}
                    style={{
                      position: 'fixed',
                      top: assignMenuPos.top,
                      left: assignMenuPos.left,
                      transform: assignMenuPos.openUp ? 'translateY(-100%)' : undefined,
                    }}
                    className="z-[9999] w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl animate-in fade-in"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Jira-style Search Input with current assignee avatar */}
                    <div className="relative mb-1.5 flex items-center gap-2 rounded-lg border-2 border-blue-500 bg-white px-2 py-1">
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-semibold text-[9px] shrink-0 overflow-hidden">
                        {task.asignado_a && task.profiles?.avatar_url && task.profiles.avatar_url !== failedAvatar ? (
                          <img src={task.profiles.avatar_url} alt="" className="h-full w-full object-cover" />
                        ) : task.asignado_a && initials ? (
                          initials
                        ) : (
                          <UserRound size={12} />
                        )}
                      </span>
                      <input
                        type="text"
                        autoFocus
                        placeholder={task.asignado_a ? assigneeName : t('Buscar colaborador...')}
                        value={assignSearch}
                        onChange={(e) => setAssignSearch(e.target.value)}
                        className="w-full min-w-0 bg-transparent text-xs text-slate-800 placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                    <div
                      style={{ maxHeight: assignMenuPos.maxListHeight }}
                      className="overflow-y-auto space-y-0.5 pr-1"
                    >
                      {!assignSearch.trim() && (
                        <button
                          type="button"
                          disabled={assigning}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setAssignDropdownOpen(false);
                            setAssignSearch('');
                            await handleQuickAssign(null);
                          }}
                          className="w-full flex items-center gap-2 px-1.5 py-1 rounded-md text-[11.5px] hover:bg-slate-100 text-left transition-colors cursor-pointer"
                        >
                          <span className="w-5 h-5 rounded-full bg-slate-200/80 text-slate-500 flex items-center justify-center shrink-0">
                            <UserRound size={12} />
                          </span>
                          <span className="text-slate-700">{t('Sin asignar')}</span>
                        </button>
                      )}
                      {filteredStaff.length === 0 ? (
                        <p className="p-2 text-center text-xs text-slate-400">{t('No se encontraron colaboradores')}</p>
                      ) : (
                        filteredStaff.map((person, idx) => {
                          const personName = person.nombre || person.full_name || t('Sin nombre');
                          const isCurrent = person.id === task.asignado_a;
                          const isMe = Boolean(user && person.id === user.id);
                          const avatarColors = [
                            'bg-indigo-600 text-white',
                            'bg-amber-500 text-white',
                            'bg-emerald-600 text-white',
                            'bg-sky-600 text-white',
                            'bg-rose-600 text-white',
                            'bg-violet-600 text-white',
                          ];
                          const colorClass = avatarColors[idx % avatarColors.length];
                          return (
                            <button
                              key={person.id}
                              type="button"
                              disabled={assigning}
                              onClick={async (e) => {
                                e.stopPropagation();
                                setAssignDropdownOpen(false);
                                setAssignSearch('');
                                if (!isCurrent) await handleQuickAssign(person.id);
                              }}
                              className={`w-full flex items-center gap-2 px-1.5 py-1 rounded-md text-[11.5px] text-left transition-colors cursor-pointer ${
                                isCurrent ? 'bg-blue-50/70' : 'hover:bg-slate-100'
                              }`}
                            >
                              <span className={`w-5 h-5 rounded-full flex items-center justify-center font-semibold text-[9px] shrink-0 overflow-hidden ${person.avatar_url ? 'bg-slate-100' : colorClass}`}>
                                {person.avatar_url ? (
                                  <img src={person.avatar_url} alt="" className="h-full w-full object-cover" />
                                ) : (
                                  (personName || person.email || 'U').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase()
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <span className="text-slate-800 block truncate">
                                  {personName}
                                  {isMe && <span className="text-slate-500 text-[11px]"> ({t('asignarme a mí')})</span>}
                                </span>
                                {isMe && person.email && (
                                  <span className="text-[10px] text-slate-500 block truncate">{person.email}</span>
                                )}
                              </div>
                              {isCurrent && <Check size={12} className="text-blue-600 shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>,
                  document.body
                )}
              </div>
            ) : !task.asignado_a && isAdmin ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditTask(task);
                }}
                className="task-assignee-avatar inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-orange-200 bg-orange-50 text-brand-600 hover:bg-orange-100 hover:border-orange-300 transition-all cursor-pointer shadow-2xs"
                title={t("Asignar ya")}
                aria-label={t("Asignar ya")}
              >
                <UserPlus size={12} aria-hidden="true" />
              </button>
            ) : (
              <span
                className="task-assignee-avatar inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-[11px] font-medium text-slate-700"
                role="img"
                aria-label={assigneeName}
                title={assigneeName}
              >
                {task.profiles?.avatar_url && task.profiles.avatar_url !== failedAvatar ? (
                  <img src={task.profiles.avatar_url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" onError={() => setFailedAvatar(task.profiles?.avatar_url || '')} />
                ) : (
                  initials || <UserRound size={13} aria-hidden="true" />
                )}
              </span>
            )}
            {canEditThisTask && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsAddingSubtask(true);
                  setDetailOpen(true);
                }}
                className="task-board-action-btn flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                title={t("Añadir subtarea")}
              >
                <Plus size={14} />
              </button>
            )}
            {variant === 'board' ? (
              (canEditThisTask || canDeleteThisTask) && (
                <div onClick={(e) => e.stopPropagation()}>
                  <TaskActionsMenu
                    title={task.titulo}
                    deleting={isDeleting}
                    canEdit={canEditThisTask}
                    canDelete={canDeleteThisTask}
                    onEdit={() => onEditTask(task)}
                    onDelete={handleDeleteTask}
                  />
                </div>
              )
            ) : (
              <>
                {canEditThisTask && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditTask(task);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                    title={t("Editar tarea")}
                  >
                    <Edit2 size={13.5} />
                  </button>
                )}
                {canDeleteThisTask && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteTask();
                    }}
                    disabled={isDeleting}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                    title={t("Eliminar tarea")}
                  >
                    {isDeleting ? <Loader2 size={13.5} className="animate-spin" /> : <Trash2 size={13.5} />}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
    )}

      {/* Task Detail Modal (Schedule-style card) */}
      {detailOpen && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-4"
          onClick={closeDetail}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={task.titulo}
            className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Orange Accent Bar */}
            <div className="h-1.5 w-full bg-[#F78C26]" />

            {/* Header: Assignee pill + Edit / Delete / Close */}
            <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 min-w-0 max-w-[260px]">
                <span className={`h-2 w-2 rounded-full shrink-0 ${headerDotClass}`} aria-hidden="true" />
                {task.asignado_a && task.profiles?.avatar_url && task.profiles.avatar_url !== failedAvatar ? (
                  <img
                    src={task.profiles.avatar_url}
                    alt=""
                    className="h-4 w-4 rounded-full object-cover shrink-0"
                  />
                ) : null}
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700 truncate">
                  {assigneeName}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canEditThisTask && (
                  <button
                    type="button"
                    onClick={() => {
                      closeDetail();
                      onEditTask(task);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 transition-colors cursor-pointer"
                    title={t("Editar tarea")}
                  >
                    <Edit2 size={14} />
                  </button>
                )}
                {canDeleteThisTask && (
                  <button
                    type="button"
                    onClick={() => {
                      closeDetail();
                      void handleDeleteTask();
                    }}
                    disabled={isDeleting}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                    title={t("Eliminar tarea")}
                  >
                    {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeDetail}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#F78C26]/70 bg-white text-slate-600 hover:bg-orange-50 transition-colors cursor-pointer"
                  aria-label={t("Cerrar")}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="px-5 pb-5 space-y-3 max-h-[75vh] overflow-y-auto">
              {/* Title + Schedule + Status & Priority */}
              <div className="space-y-2">
                <h3 className={`text-[17px] font-bold text-slate-900 leading-snug ${task.estatus === 'completada' ? 'line-through text-slate-400' : ''}`}>
                  {task.titulo}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className={`inline-flex items-center gap-1.5 ${isOverdue(task) ? 'text-red-600 font-semibold' : ''}`}>
                    <Clock size={14} className={isOverdue(task) ? 'text-red-500' : 'text-slate-400'} />
                    <span>{scheduleDisplayLabel}{isOverdue(task) ? ` · ${t('Vencida')}` : ''}</span>
                  </span>
                  <div className="inline-flex items-center gap-1.5 ml-auto">
                    <AppSelect
                      id={`modal-task-status-${task.id}`}
                      value={task.estatus}
                      onChange={(event) => handleStatusChange(event.target.value as Tarea['estatus'])}
                      disabled={updatingStatus || !canProgress}
                      aria-label={t("Cambiar estatus de la tarea")}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] uppercase tracking-wide ${statusConfig.badgeClass}`}
                      triggerContent={
                        <>
                          <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dotClass}`} />
                          <span>{statusConfig.label}</span>
                        </>
                      }
                    >
                      <option value="pendiente">{t("Pendiente")}</option>
                      <option value="en_proceso">{t("En Proceso")}</option>
                      <option value="completada">{t("Completada")}</option>
                    </AppSelect>
                    {priorityBadge}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100" />

              {/* Project / Villa & Phase */}
              {(shouldShowProject || task.fases?.titulo) && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                  <MapPin size={15} className="text-[#F78C26] shrink-0" />
                  {shouldShowProject && (
                    <span className="font-medium text-slate-800">{projectLabel || t('General')}</span>
                  )}
                  {task.fases?.titulo && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      <Layers size={11} className="text-slate-400" />
                      <span>{task.fases.titulo}</span>
                    </span>
                  )}
                </div>
              )}

              {/* Optional Task Description */}
              {task.descripcion && (
                <div className="flex items-start gap-2.5">
                  <AlignLeft size={15} className="text-slate-400 mt-2.5 shrink-0" />
                  <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {task.descripcion}
                  </div>
                </div>
              )}

              {/* Subtasks / Checklist */}
              {(totalSubtasks > 0 || canEditThisTask) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <CheckSquare size={14} className="text-slate-400" />
                      <span>{t('Subtareas')}</span>
                      {totalSubtasks > 0 && (
                        <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md tabular-nums">
                          {completedSubtasks}/{totalSubtasks}
                        </span>
                      )}
                    </div>
                    {canEditThisTask && !isAddingSubtask && (
                      <button
                        type="button"
                        onClick={() => setIsAddingSubtask(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F78C26] hover:text-orange-700 cursor-pointer"
                      >
                        <Plus size={12} />
                        <span>{t('Añadir subtarea')}</span>
                      </button>
                    )}
                  </div>

                  {totalSubtasks > 0 && (
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 rounded-full ${
                          progressPercent === 100 ? 'bg-emerald-500' : 'bg-brand-500'
                        }`}
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  )}

                  {subtasks.length > 0 && (
                    <div className="space-y-1">
                      {subtasks.map((sub) => (
                        <div
                          key={sub.id}
                          className="group flex items-start justify-between gap-2 rounded-lg border border-slate-200/70 bg-slate-50/40 px-2.5 py-1.5 transition-all hover:bg-white hover:border-slate-300"
                        >
                          <label className="flex items-start gap-2 flex-1 min-w-0 cursor-pointer select-none">
                            <div className="relative mt-0.5 flex items-center justify-center w-4.5 h-4.5 shrink-0">
                              <input
                                id={`task-subtask-${sub.id}`}
                                type="checkbox"
                                className="w-4.5 h-4.5 appearance-none cursor-pointer border border-slate-300 rounded-md checked:bg-brand-500 checked:border-transparent transition-all focus:outline-hidden focus:ring-2 focus:ring-orange-500/20"
                                checked={sub.completada}
                                disabled={!canProgress}
                                onChange={() => handleToggleSubtask(sub)}
                              />
                              {sub.completada && (
                                <svg
                                  className="pointer-events-none absolute inset-0 m-auto"
                                  xmlns="http://www.w3.org/2000/svg"
                                  width="12"
                                  height="12"
                                  viewBox="0 0 14 14"
                                  fill="none"
                                >
                                  <path
                                    d="M11.6666 3.5L5.24992 9.91667L2.33325 7"
                                    stroke="white"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                              )}
                            </div>

                            <span
                              className={`text-xs ${
                                sub.completada
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-700 font-medium'
                              } min-w-0 whitespace-normal wrap-anywhere leading-5`}
                            >
                              {sub.titulo}
                            </span>
                          </label>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSubtask(sub.id)}
                              className="opacity-0 group-hover:opacity-100 flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all shrink-0 cursor-pointer"
                              title={t("Eliminar subtarea")}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canEditThisTask && isAddingSubtask && (
                    <form onSubmit={handleAddSubtask} className="flex items-center gap-1.5 pt-1 w-full min-w-0">
                      <input
                        type="text"
                        placeholder={t("Nueva subtarea...")}
                        value={newSubtaskTitle}
                        onChange={(e) => setNewSubtaskTitle(e.target.value)}
                        disabled={addingSubtask}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            setIsAddingSubtask(false);
                            setNewSubtaskTitle('');
                          }
                        }}
                        className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#f78c26] focus:outline-hidden focus:ring-2 focus:ring-orange-500/10 shadow-2xs transition-all"
                      />
                      <button
                        type="submit"
                        disabled={!newSubtaskTitle.trim() || addingSubtask}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500 text-white shadow-2xs hover:bg-brand-700 focus:ring-2 focus:ring-orange-500/20 transition-all disabled:opacity-40 shrink-0 cursor-pointer"
                        title={t("Guardar")}
                      >
                        {addingSubtask ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingSubtask(false);
                          setNewSubtaskTitle('');
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors shrink-0 cursor-pointer"
                        title={t("Cancelar")}
                      >
                        <X size={14} />
                      </button>
                    </form>
                  )}
                </div>
              )}

              <TaskProgressHistory taskId={task.id} version={historyVersion} />
            </div>
          </div>
        </div>,
        document.body
      )}
    {pendingProgress ? (
      <TaskProgressDialog
        title={task.titulo}
        actionLabel={
          pendingProgress.subtask.completada
            ? t('Reabrir subtarea: {value0}', { value0: pendingProgress.subtask.titulo })
            : t('Completar subtarea: {value0}', { value0: pendingProgress.subtask.titulo })
        }
        returnFocusId={`task-subtask-${pendingProgress.subtask.id}`}
        onClose={() => {
          if (!updatingStatus) setPendingProgress(null);
        }}
        onConfirm={confirmProgress}
      />
    ) : null}
    </>
  );
});
