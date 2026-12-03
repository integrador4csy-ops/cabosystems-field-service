import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import {
  X,
  CheckSquare,
  AlertCircle,
  Loader2,
  GripHorizontal,
  Clock,
  UserPlus,
  Flag,
  AlignLeft,
  Plus,
  Layers,
  Building2,
  Search,
  Check,
  ChevronDown,
  MapPin,
} from 'lucide-react';
import { AppSelect } from '../ui/AppSelect';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { getRoleLabel, getTaskStatusLabel } from '../../lib/uiTranslations';
import { useTranslation } from '../../context/LanguageContext';
import { useDialog } from '../ui/useDialog';
import { AgendaDateTimeField } from '../agenda/AgendaDateTimeField';
import { TimeSelect15 } from '../agenda/AgendaScheduleChips';
import { addOneHour, formatDateChip } from '../../lib/agendaDates';
import { dateKey } from '../../lib/taskDates';
import { canEditTask } from '../../lib/taskProgressAccess';
import { createTask, updateTask, createSubtask, deleteSubtask, getFasesByProject, createFase } from '../../lib/projectsApi';
import type { Proyecto, Tarea, Fase, Subtarea } from '../../types/projects';
import type { Profile } from '../../types/fleet';
import './CreateTaskModal.css';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  project?: Proyecto | null;
  defaultDate?: string;
  defaultFaseId?: string;
  taskToEdit?: Tarea | null;
  staffList: Profile[];
  projectsList?: Proyecto[];
  isDailyTask?: boolean;
}

export const CreateTaskModal: React.FC<CreateTaskModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  project = null,
  defaultDate,
  defaultFaseId,
  taskToEdit,
  staffList,
  projectsList,
  isDailyTask = false,
}) => {
  const { t, locale } = useTranslation();
  const [currentProject, setCurrentProject] = useState<Proyecto | null>(project);
  const [dailyProjectId, setDailyProjectId] = useState('');

  useEffect(() => {
    setCurrentProject(project ?? null);
  }, [project]);

  const [villaPickerOpen, setVillaPickerOpen] = useState(false);
  const [villaSearch, setVillaSearch] = useState('');
  const villaPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!villaPickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (villaPickerRef.current && !villaPickerRef.current.contains(e.target as Node)) {
        setVillaPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [villaPickerOpen]);

  const filteredProjects = useMemo(() => {
    if (!projectsList) return [];
    if (!villaSearch.trim()) return projectsList;
    const q = villaSearch.toLowerCase();
    return projectsList.filter(
      (p) => p.desarrollo.toLowerCase().includes(q) || p.villa.toLowerCase().includes(q)
    );
  }, [projectsList, villaSearch]);

  const [staffSearchQuery, setStaffSearchQuery] = useState('');
  const [staffDropdownOpen, setStaffDropdownOpen] = useState(false);
  const staffDropdownRef = useRef<HTMLDivElement>(null);
  const staffInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!staffDropdownOpen) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (staffDropdownRef.current && !staffDropdownRef.current.contains(ev.target as Node)) {
        setStaffDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [staffDropdownOpen]);

  const { user, adminProfile } = useAdminAuth();
  const isReadOnly = Boolean(taskToEdit && !canEditTask(taskToEdit, user?.id, adminProfile));

  const availableStaff = useMemo(() => {
    const list = staffList.filter((s) => s.rol !== 'admin');
    if (user && adminProfile?.rol !== 'admin' && !list.some((s) => s.id === user.id)) {
      list.unshift({
        id: user.id,
        nombre: adminProfile?.nombre || user.email || 'User',
        email: user.email || adminProfile?.email || '',
        avatar_url: adminProfile?.avatar_url || null,
        rol: adminProfile?.rol || 'integrador',
        activo: true,
      } as Profile);
    }
    return list;
  }, [staffList, user, adminProfile]);

  const matchingStaff = useMemo(() => {
    if (!staffSearchQuery.trim()) return availableStaff;
    const q = staffSearchQuery.toLowerCase();
    return availableStaff.filter((person) => {
      const name = (person.nombre || person.full_name || '').toLowerCase();
      const email = (person.email || '').toLowerCase();
      const role = (person.rol || '').toLowerCase();
      return name.includes(q) || email.includes(q) || role.includes(q);
    });
  }, [availableStaff, staffSearchQuery]);

  const [fases, setFases] = useState<Fase[]>([]);
  const [faseId, setFaseId] = useState('');
  const [isCreatingFase, setIsCreatingFase] = useState(false);
  const [newFaseName, setNewFaseName] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [asignadoA, setAsignadoA] = useState('');
  const [assignedStaffIds, setAssignedStaffIds] = useState<string[]>([]);

  const assignedStaffList = useMemo(() => {
    return assignedStaffIds
      .map((id) => {
        const found = availableStaff.find((p) => p.id === id);
        if (found) return found;
        if (taskToEdit?.asignado_a === id && taskToEdit.profiles) {
          return {
            id,
            nombre: taskToEdit.profiles.nombre,
            email: (taskToEdit.profiles as { email?: string }).email || '',
            avatar_url: taskToEdit.profiles.avatar_url,
            rol: taskToEdit.profiles.rol,
            activo: true,
          } as Profile;
        }
        return null;
      })
      .filter(Boolean) as Profile[];
  }, [availableStaff, assignedStaffIds, taskToEdit]);

  const handleToggleStaff = (personId: string) => {
    setAssignedStaffIds((prev) => {
      const next = prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId];
      setAsignadoA(next[0] || '');
      return next;
    });
    setStaffSearchQuery('');
    setStaffDropdownOpen(false);
  };

  const handleRemoveStaff = (personId: string) => {
    setAssignedStaffIds((prev) => {
      const next = prev.filter((id) => id !== personId);
      setAsignadoA(next[0] || '');
      return next;
    });
  };

  const handleClearStaff = () => {
    setAssignedStaffIds([]);
    setAsignadoA('');
    setStaffSearchQuery('');
    setStaffDropdownOpen(false);
  };
  const [estatus, setEstatus] = useState<'pendiente' | 'en_proceso' | 'completada'>('pendiente');
  const [prioridad, setPrioridad] = useState<'baja' | 'media' | 'alta'>('media');
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledEndDate, setScheduledEndDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [scheduledEndTime, setScheduledEndTime] = useState('');
  const [allDay, setAllDay] = useState(true);
  const [initialSubtasks, setInitialSubtasks] = useState<string[]>(['']);
  const [existingSubtasks, setExistingSubtasks] = useState<Subtarea[]>([]);
  const [removedSubtaskIds, setRemovedSubtaskIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDescription, setShowDescription] = useState(false);
  const [showStaff, setShowStaff] = useState(false);
  const [showSubtasks, setShowSubtasks] = useState(false);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const firstSubtaskRef = useRef<HTMLInputElement>(null);

  const resizeDescription = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${Math.max(58, el.scrollHeight + border)}px`;
  };

  useLayoutEffect(() => {
    if (isOpen && (showDescription || descripcion)) resizeDescription(descriptionRef.current);
  }, [isOpen, showDescription, descripcion]);

  useEffect(() => {
    if (!isOpen || isDailyTask || !currentProject?.id) {
      setFases([]);
      return;
    }
    void getFasesByProject(currentProject.id)
      .then(setFases)
      .catch((err) => console.error('Error loading fases:', err));
  }, [isOpen, isDailyTask, currentProject?.id]);

  useEffect(() => {
    const todayKey = dateKey(new Date());
    if (taskToEdit) {
      const initialDate = taskToEdit.fecha_programada || todayKey;
      setScheduledDate(initialDate);
      setScheduledEndDate(taskToEdit.fecha_fin || initialDate);
      const existingTime = taskToEdit.hora_programada ? taskToEdit.hora_programada.slice(0, 5) : '';
      setScheduledTime(existingTime);
      setScheduledEndTime(existingTime ? addOneHour(existingTime) : '');
      setAllDay(!existingTime);
      setTitulo(taskToEdit.titulo);
      setDescripcion(taskToEdit.descripcion || '');
      setShowDescription(Boolean(taskToEdit.descripcion));
      setFaseId(taskToEdit.fase_id || '');
      setDailyProjectId(taskToEdit.proyecto_id || '');
      const currentAssignee = taskToEdit.asignado_a || '';
      setAsignadoA(currentAssignee);
      setAssignedStaffIds(currentAssignee ? [currentAssignee] : []);
      setShowStaff(Boolean(currentAssignee));
      setEstatus(taskToEdit.estatus);
      setPrioridad(taskToEdit.prioridad || 'media');
      setExistingSubtasks(taskToEdit.subtareas || []);
      setRemovedSubtaskIds([]);
      setInitialSubtasks(['']);
      setShowSubtasks(Boolean(taskToEdit.subtareas?.length));
    } else {
      const initialDate = defaultDate || todayKey;
      setScheduledDate(initialDate);
      setScheduledEndDate(initialDate);
      setScheduledTime('');
      setScheduledEndTime('');
      setAllDay(true);
      setTitulo('');
      setDescripcion('');
      setShowDescription(false);
      setFaseId(defaultFaseId || '');
      setDailyProjectId('');
      setAsignadoA('');
      setAssignedStaffIds([]);
      setShowStaff(false);
      setEstatus('pendiente');
      setPrioridad('media');
      setExistingSubtasks([]);
      setRemovedSubtaskIds([]);
      setInitialSubtasks(['']);
      setShowSubtasks(false);
    }
    setStaffSearchQuery('');
    setStaffDropdownOpen(false);
    setIsCreatingFase(false);
    setNewFaseName('');
    setError(null);
  }, [isOpen, taskToEdit, currentProject?.id, defaultDate, defaultFaseId, staffList]);

  const handleQuickCreateFase = async () => {
    if (!newFaseName.trim() || !currentProject?.id) return;
    try {
      const created = await createFase({
        proyecto_id: currentProject.id,
        titulo: newFaseName.trim(),
        orden: fases.length + 1,
      });
      setFases((prev) => [...prev, created]);
      setFaseId(created.id);
      setIsCreatingFase(false);
      setNewFaseName('');
    } catch (err: any) {
      console.error('Error creating fase:', err);
      setError(err?.message || t('Error al crear la fase.'));
    }
  };

  const dialogRef = useDialog(isOpen, () => { if (!loading) onClose(); });

  if (!isOpen) return null;

  const handleAddSubtaskInput = () => {
    setInitialSubtasks([...initialSubtasks, '']);
  };

  const handleSubtaskChange = (index: number, val: string) => {
    const updated = [...initialSubtasks];
    updated[index] = val;
    setInitialSubtasks(updated);
  };

  const handleRemoveSubtask = (index: number) => {
    setInitialSubtasks(initialSubtasks.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setError(null);

    if (!titulo.trim()) {
      setError(t("El título de la tarea es obligatorio."));
      return;
    }

    if (!scheduledDate) {
      setError(locale.startsWith('en') ? 'Select a scheduled date for the task.' : 'La fecha programada es obligatoria.');
      return;
    }

    if (allDay && scheduledEndDate && scheduledDate && scheduledEndDate < scheduledDate) {
      setError(locale.startsWith('en') ? 'End date must be on or after start date.' : 'La fecha de fin debe ser igual o posterior a la fecha de inicio.');
      return;
    }

    if (!allDay && (!scheduledTime || !scheduledEndTime || scheduledEndTime <= scheduledTime)) {
      setError(locale.startsWith('en') ? 'End time must be after start time.' : 'La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }

    const assigneeId = asignadoA.trim() ? asignadoA.trim() : null;
    if (!assigneeId) {
      setError(locale.startsWith('en') ? 'Assign at least one person to the task.' : 'Debes asignar la tarea a un responsable.');
      return;
    }

    setLoading(true);
    try {
      const resolvedGeneral = isDailyTask || Boolean(taskToEdit?.es_general);
      const resolvedProjectId = resolvedGeneral ? (dailyProjectId || null) : (currentProject?.id ?? null);
      const resolvedEndDate = allDay && scheduledEndDate && scheduledDate && scheduledEndDate > scheduledDate
        ? scheduledEndDate
        : null;

      if (taskToEdit) {
        await updateTask(taskToEdit.id, {
          proyecto_id: resolvedProjectId,
          es_general: resolvedGeneral,
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          asignado_a: assigneeId,
          fase_id: resolvedGeneral ? null : (faseId || null),
          estatus,
          prioridad,
          fecha_programada: scheduledDate || null,
          fecha_fin: resolvedEndDate,
          hora_programada: allDay ? null : (scheduledTime || null),
        });
        for (const subId of removedSubtaskIds) {
          try {
            await deleteSubtask(subId);
          } catch (subErr) {
            console.warn('Error al eliminar subtarea:', subErr);
          }
        }
        const newSubtasks = initialSubtasks.map((s) => s.trim()).filter(Boolean);
        for (const sub of newSubtasks) {
          try {
            await createSubtask({
              tarea_id: taskToEdit.id,
              titulo: sub,
            });
          } catch (subErr) {
            console.warn('Error al crear subtarea:', subErr);
          }
        }
      } else {
        const createdTask = await createTask({
          proyecto_id: resolvedProjectId,
          es_general: resolvedGeneral,
          fase_id: resolvedGeneral ? null : (faseId || null),
          asignado_a: assigneeId,
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || undefined,
          estatus,
          prioridad,
          fecha_programada: scheduledDate || null,
          fecha_fin: resolvedEndDate,
          hora_programada: allDay ? null : (scheduledTime || null),
        });

        // Crear subtareas iniciales si se ingresaron
        const validSubtasks = initialSubtasks.map((s) => s.trim()).filter(Boolean);
        for (const sub of validSubtasks) {
          try {
            await createSubtask({
              tarea_id: createdTask.id,
              titulo: sub,
            });
          } catch (subErr) {
            console.warn('Error al crear subtarea inicial:', subErr);
          }
        }
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err?.message || t("Error al guardar la tarea"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="task-gcal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={isReadOnly ? t("Detalles de Tarea") : taskToEdit ? t("Editar Tarea") : t("Nueva Tarea")}
        tabIndex={-1}
        className="task-gcal-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Topbar: Drag handle & Close button */}
        <header className="task-gcal-topbar">
          <div className="task-gcal-drag-handle" aria-hidden="true" title="CaboSystems">
            <GripHorizontal size={18} />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label={t("Cerrar ventana")}
            className="task-gcal-close-btn"
          >
            <X size={18} />
          </button>
        </header>

        {/* Form */}
        <form onSubmit={handleSubmit} className="task-gcal-form">
          <fieldset disabled={isReadOnly} className="contents">
          {/* Header: Title, Project badge & Status pills */}
          <div className="task-gcal-header">
            <div className="flex items-center gap-2 mb-1.5">
              <h3 className="text-sm font-semibold text-slate-800">
                {isReadOnly ? t("Detalles de Tarea") : taskToEdit ? t("Editar Tarea") : t("Nueva Tarea")}
              </h3>
              {!isDailyTask && currentProject && (
                !taskToEdit && projectsList && projectsList.length > 1 ? (
                  <div className="relative" ref={villaPickerRef}>
                    <button
                      type="button"
                      onClick={() => setVillaPickerOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-orange-100 hover:border-orange-300 transition-all cursor-pointer shadow-2xs"
                      title={t('Asignar villa')}
                    >
                      <Building2 size={12} className="text-brand-600" />
                      <span>{currentProject.desarrollo} · {currentProject.villa}</span>
                      <ChevronDown
                        size={11}
                        className={`text-brand-600 transition-transform ${villaPickerOpen ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {/* Dropdown flotante con buscador al presionar el botón */}
                    {villaPickerOpen && (
                      <div className="absolute left-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-2xl animate-in fade-in">
                        <div className="relative mb-2">
                          <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                          <input
                            type="text"
                            autoFocus
                            placeholder={t('Buscar villa o desarrollo...')}
                            value={villaSearch}
                            onChange={(e) => setVillaSearch(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs focus:border-brand-500 focus:outline-none placeholder-slate-400"
                          />
                        </div>
                        <div className="max-h-52 overflow-y-auto space-y-0.5">
                          {filteredProjects.length === 0 ? (
                            <p className="p-3 text-center text-xs text-slate-400">{t('No se encontraron villas')}</p>
                          ) : (
                            filteredProjects.map((p) => {
                              const isSelected = p.id === currentProject.id;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    setCurrentProject(p);
                                    setVillaPickerOpen(false);
                                    setVillaSearch('');
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                                    isSelected
                                      ? 'bg-orange-50 text-brand-700 font-bold'
                                      : 'text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 truncate">
                                    <Building2 size={13} className={isSelected ? 'text-brand-600' : 'text-slate-400'} />
                                    <span className="truncate">
                                      <span className="text-slate-500 font-normal">{p.desarrollo} · </span>
                                      <span className="font-semibold">{p.villa}</span>
                                    </span>
                                  </div>
                                  {isSelected && <Check size={13} className="text-brand-600 shrink-0" />}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs font-semibold text-brand-700 border border-orange-200/70 flex items-center gap-1">
                    <Building2 size={12} className="text-brand-600" />
                    {currentProject.desarrollo} · {currentProject.villa}
                  </span>
                )
              )}
            </div>

            {/* Task Title Input */}
            <input
              id="task-titulo"
              type="text"
              required
              placeholder={t("Título de la tarea")}
              aria-label={t("Título de la tarea")}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              className="task-gcal-title-input"
            />

            {/* Status / Estatus Pills */}
            <div role="radiogroup" aria-label={t("Estatus")} className="mt-2 flex w-full items-center gap-2">
              {(['pendiente', 'en_proceso', 'completada'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  disabled={loading}
                  aria-checked={estatus === st}
                  onClick={() => setEstatus(st)}
                  className={`flex h-8 items-center justify-center rounded-lg px-3.5 text-xs font-semibold transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 capitalize cursor-pointer ${
                    estatus === st
                      ? 'bg-brand-100 text-brand-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {getTaskStatusLabel(st, t)}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="task-gcal-body">
            {error && (
              <div role="alert" className="rounded-lg bg-orange-50 border border-orange-200 px-3.5 py-2 text-xs font-medium text-orange-700 flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{t(error)}</span>
              </div>
            )}

            {/* Row 0: Fase (Layers) */}
            {!isDailyTask && (
              <div className="task-gcal-row is-centered">
                <Layers className="task-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="task-gcal-row-content">
                  <div className="flex items-center gap-2 w-full">
                    {!isCreatingFase ? (
                      <>
                        <AppSelect
                          id="task-fase"
                          aria-label={t('Fase')}
                          value={faseId}
                          onChange={(event) => setFaseId(event.target.value)}
                          style={{ height: 38, minHeight: 38, fontSize: 13.5 }}
                          className="flex-1 min-w-0"
                        >
                          <option value="">{t('Sin fase (Tarea general)')}</option>
                          {fases.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.titulo}
                            </option>
                          ))}
                        </AppSelect>
                        <button
                          type="button"
                          onClick={() => setIsCreatingFase(true)}
                          className="flex h-[38px] px-3 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-semibold text-brand-600 hover:text-brand-700 hover:bg-orange-50/50 transition-colors shrink-0 cursor-pointer"
                          title={t('Crear nueva fase')}
                        >
                          + {t('Fase')}
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 w-full">
                        <input
                          type="text"
                          value={newFaseName}
                          onChange={(e) => setNewFaseName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleQuickCreateFase();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setIsCreatingFase(false);
                              setNewFaseName('');
                            }
                          }}
                          placeholder={t('Nombre de la fase (ej. 3. Diseño de Proyecto)...')}
                          className="task-gcal-input flex-1 min-w-0"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void handleQuickCreateFase()}
                          disabled={!newFaseName.trim()}
                          className="flex h-[38px] px-3 items-center justify-center rounded-lg bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 transition-colors shrink-0 disabled:opacity-50"
                        >
                          {t('Crear')}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setIsCreatingFase(false); setNewFaseName(''); }}
                          className="flex h-[38px] px-2.5 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs text-slate-500 hover:bg-slate-50"
                        >
                          {t('Cancelar')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Row 1: Fecha programada y Hora (Clock) */}
            <div className="task-gcal-row is-top relative z-30">
              <Clock className="task-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="task-gcal-row-content">
                {allDay ? (
                  <div className="gcal-date-row">
                    <AgendaDateTimeField
                      type="date"
                      required
                      min="1900-01-01"
                      max="9999-12-31"
                      label={t('Fecha programada')}
                      locale={locale}
                      value={scheduledDate}
                      formatDisplay={(val) => formatDateChip(val, locale, 'long')}
                      onChange={(fecha) => {
                        setScheduledDate(fecha);
                        setScheduledEndDate((prev) => (!prev || prev < fecha ? fecha : prev));
                      }}
                      disabled={loading}
                    />
                    <span className="gcal-date-dash">–</span>
                    <AgendaDateTimeField
                      type="date"
                      min={scheduledDate}
                      max="9999-12-30"
                      label={locale.startsWith('en') ? 'End date' : 'Fecha fin'}
                      locale={locale}
                      value={scheduledEndDate || scheduledDate}
                      formatDisplay={(val) => formatDateChip(val, locale, 'long')}
                      onChange={setScheduledEndDate}
                      disabled={loading}
                    />
                  </div>
                ) : (
                  <div className="gcal-date-row">
                    <AgendaDateTimeField
                      type="date"
                      required
                      min="1900-01-01"
                      max="9999-12-31"
                      label={t('Fecha programada')}
                      locale={locale}
                      value={scheduledDate}
                      formatDisplay={(val) => formatDateChip(val, locale, 'long')}
                      onChange={(fecha) => {
                        setScheduledDate(fecha);
                        setScheduledEndDate(fecha);
                      }}
                      disabled={loading}
                    />
                    <div className="gcal-time-chips">
                      <TimeSelect15
                        value={scheduledTime || '09:00'}
                        disabled={loading}
                        label={locale.startsWith('en') ? 'Start time' : 'Hora de inicio'}
                        onChange={(hora) => {
                          setScheduledTime(hora);
                          setScheduledEndTime((prev) => (!prev || prev <= hora ? addOneHour(hora) : prev));
                        }}
                      />
                      <span className="gcal-date-dash">–</span>
                      <TimeSelect15
                        value={scheduledEndTime || addOneHour(scheduledTime || '09:00')}
                        disabled={loading}
                        label={locale.startsWith('en') ? 'End time' : 'Hora de fin'}
                        onChange={setScheduledEndTime}
                      />
                    </div>
                  </div>
                )}

                <div className="gcal-checkbox-row">
                  <label className="gcal-checkbox-label">
                    <input
                      type="checkbox"
                      checked={allDay}
                      disabled={loading}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAllDay(checked);
                        if (checked) {
                          setScheduledTime('');
                          setScheduledEndTime('');
                        } else {
                          const start = scheduledTime || '09:00';
                          setScheduledTime(start);
                          setScheduledEndTime(scheduledEndTime || addOneHour(start));
                          setScheduledEndDate(scheduledDate);
                        }
                      }}
                    />
                    <span className={`gcal-checkbox-box ${allDay ? 'is-checked' : ''}`}>
                      {allDay && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                    </span>
                    <span className="gcal-checkbox-text">
                      {locale.startsWith('en') ? 'All day' : 'Todo el día'}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* Row 2: Colaboradores asignados (UserPlus) - Asignar o invitar adaptativo */}
            <div className={`task-gcal-row ${!showStaff && assignedStaffIds.length === 0 ? 'is-centered' : 'is-top'} relative z-20`}>
              <UserPlus className="task-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="task-gcal-row-content">
                {!showStaff && assignedStaffIds.length === 0 ? (
                  <button
                    type="button"
                    className="task-gcal-add-btn"
                    onClick={() => {
                      setShowStaff(true);
                      setTimeout(() => staffInputRef.current?.focus(), 60);
                    }}
                  >
                    {locale.startsWith('en') ? 'Add guests' : 'Agregar invitados'}
                  </button>
                ) : (
                  <div className="company-attendees-field w-full" ref={staffDropdownRef}>
                  <div className="company-attendees-input-wrap">
                    <input
                      ref={staffInputRef}
                      type="text"
                      className="task-gcal-input w-full"
                      placeholder={t("Asignar o invitar...")}
                      value={staffSearchQuery}
                      onChange={(e) => {
                        setStaffSearchQuery(e.target.value);
                        setStaffDropdownOpen(true);
                      }}
                      onFocus={() => setStaffDropdownOpen(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (matchingStaff.length > 0) {
                            handleToggleStaff(matchingStaff[0].id);
                          }
                        } else if (e.key === 'Escape') {
                          setStaffDropdownOpen(false);
                        }
                      }}
                    />
                    {staffDropdownOpen && (
                      <div className="company-attendees-dropdown" role="listbox" onMouseDown={(e) => e.preventDefault()}>
                        {assignedStaffIds.length > 0 && (
                          <button
                            type="button"
                            className="company-attendee-option text-slate-500 hover:text-slate-800"
                            onClick={handleClearStaff}
                          >
                            <span className="company-attendee-avatar bg-slate-100 text-slate-500">
                              <X size={13} />
                            </span>
                            <span className="company-attendee-info">
                              <span className="company-attendee-name font-medium">{t('Sin asignar')}</span>
                            </span>
                          </button>
                        )}
                        {matchingStaff.length === 0 ? (
                          <p className="p-3 text-center text-xs text-slate-400">
                            {t('No se encontraron colaboradores')}
                          </p>
                        ) : (
                          matchingStaff.map((person) => {
                            const isSelected = assignedStaffIds.includes(person.id);
                            const name = person.nombre || person.full_name || person.email || t('Técnico');
                            const initials = (name || 'U').slice(0, 2).toUpperCase();
                            return (
                              <button
                                type="button"
                                key={person.id}
                                className={`company-attendee-option ${isSelected ? 'is-selected' : ''}`}
                                onClick={() => handleToggleStaff(person.id)}
                              >
                                {person.avatar_url ? (
                                  <img className="company-attendee-avatar" src={person.avatar_url} alt="" />
                                ) : (
                                  <span className="company-attendee-avatar">{initials}</span>
                                )}
                                <span className="company-attendee-info">
                                  <span className="company-attendee-name">{name}</span>
                                  <span className="company-attendee-email">
                                    {getRoleLabel(person.rol, t)}{person.email ? ` · ${person.email}` : ''}
                                  </span>
                                </span>
                                {isSelected && (
                                  <Check size={14} className="text-brand-600 shrink-0" />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* Chips de colaboradores asignados (adaptativo con soporte para múltiples participantes) */}
                  {assignedStaffList.length > 0 && (
                    <div className="company-attendees-chips">
                      {assignedStaffList.map((person) => (
                        <span key={person.id} className="company-attendee-chip">
                          {person.avatar_url ? (
                            <img className="company-attendee-chip-avatar" src={person.avatar_url} alt="" />
                          ) : (
                            <span className="company-attendee-chip-avatar">
                              {(person.nombre || person.full_name || person.email || 'U').slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="company-attendee-chip-name" title={person.email || ''}>
                            {person.nombre || person.full_name || person.email}
                            {person.rol ? ` (${getRoleLabel(person.rol, t)})` : ''}
                          </span>
                          <button
                            type="button"
                            className="company-attendee-chip-remove"
                            onClick={() => handleRemoveStaff(person.id)}
                            title={t('Quitar')}
                            aria-label={t('Quitar')}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  </div>
                )}
              </div>
            </div>

            {/* Row 3: Prioridad (Flag) */}
            <div className="task-gcal-row is-centered">
              <Flag className="task-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="task-gcal-row-content">
                <div role="radiogroup" aria-label={t("Prioridad")} className="flex w-full items-center gap-2">
                  {(['baja', 'media', 'alta'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      disabled={loading}
                      aria-checked={prioridad === p}
                      onClick={() => setPrioridad(p)}
                      className={`flex h-9 flex-1 items-center justify-center rounded-lg px-3 text-xs font-semibold transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 capitalize cursor-pointer ${
                        prioridad === p
                          ? 'bg-brand-100 text-brand-700 border border-brand-200/70'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 border border-slate-200/60'
                      }`}
                    >
                      {p === 'alta' ? t('Alta') : p === 'media' ? t('Media') : t('Baja')}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 3B: Ubicación / Villa opcional en Tareas generales */}
            {isDailyTask && projectsList && projectsList.length > 0 && (
              <div className="task-gcal-row is-centered">
                <MapPin className="task-gcal-row-icon" size={20} aria-hidden="true" />
                <div className="task-gcal-row-content">
                  <AppSelect
                    id="task-daily-villa"
                    aria-label={locale.startsWith('en') ? 'Location / Villa' : 'Ubicación / Villa'}
                    value={dailyProjectId}
                    onChange={(event) => setDailyProjectId(event.target.value)}
                    disabled={loading}
                    searchable
                    searchPlaceholder={locale.startsWith('en') ? 'Search villa or project...' : 'Buscar villa o proyecto...'}
                    className="w-full text-xs font-medium text-slate-700"
                  >
                    <option value="">
                      {locale.startsWith('en') ? 'No villa (General)' : 'Sin villa (General)'}
                    </option>
                    {projectsList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.desarrollo} · {p.villa}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              </div>
            )}

            {/* Row 4: Descripción / Instrucciones (AlignLeft) */}
            <div className={`task-gcal-row ${!showDescription && !descripcion ? 'is-centered' : 'is-top'}`}>
              <AlignLeft className="task-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="task-gcal-row-content">
                {!showDescription && !descripcion ? (
                  <button
                    type="button"
                    className="task-gcal-add-btn"
                    onClick={() => {
                      setShowDescription(true);
                      setTimeout(() => descriptionRef.current?.focus(), 60);
                    }}
                  >
                    {locale.startsWith('en') ? 'Add description' : 'Agregar descripción'}
                  </button>
                ) : (
                  <textarea
                    ref={descriptionRef}
                    rows={2}
                    placeholder={locale.startsWith('en') ? 'Add description or notes...' : 'Escribe una descripción o notas...'}
                    id="task-descripcion"
                    aria-label={t("Descripción")}
                    value={descripcion}
                    onChange={(e) => {
                      setDescripcion(e.target.value);
                      resizeDescription(e.target);
                    }}
                    className="task-gcal-textarea"
                  />
                )}
              </div>
            </div>

            {/* Row 5: Subtareas / Checklist (CheckSquare) */}
            <div className={`task-gcal-row ${!showSubtasks && existingSubtasks.length === 0 && initialSubtasks.every((s) => !s.trim()) ? 'is-centered' : 'is-top'}`}>
              <CheckSquare className="task-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="task-gcal-row-content">
                {!showSubtasks && existingSubtasks.length === 0 && initialSubtasks.every((s) => !s.trim()) ? (
                  <button
                    type="button"
                    className="task-gcal-add-btn"
                    onClick={() => {
                      setShowSubtasks(true);
                      setTimeout(() => firstSubtaskRef.current?.focus(), 60);
                    }}
                  >
                    {locale.startsWith('en') ? 'Add subtasks' : 'Agregar subtareas'}
                  </button>
                ) : (
                  <div className="space-y-2 w-full">
                    {existingSubtasks.map((sub) => (
                      <div key={sub.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                        <span className={`text-xs truncate ${sub.completada ? 'line-through text-slate-400' : 'text-slate-700 font-medium'}`}>
                          {sub.titulo}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setExistingSubtasks((prev) => prev.filter((item) => item.id !== sub.id));
                            setRemovedSubtaskIds((prev) => [...prev, sub.id]);
                          }}
                          className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                          title={t("Eliminar subtarea")}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    {initialSubtasks.map((sub, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          ref={idx === 0 ? firstSubtaskRef : undefined}
                          type="text"
                          placeholder={t("Paso {value0} (ej. Ponchado de cable, prueba de señal)...", { value0: existingSubtasks.length + idx + 1 })}
                          value={sub}
                          onChange={(e) => handleSubtaskChange(idx, e.target.value)}
                          className="task-gcal-input"
                        />
                        {idx === 0 && (
                          <button
                            type="button"
                            onClick={handleAddSubtaskInput}
                            className="inline-flex h-[38px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <Plus size={13} />
                            <span>{t("Añadir paso")}</span>
                          </button>
                        )}
                        {initialSubtasks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSubtask(idx)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          </fieldset>

          {/* Footer Actions */}
          <footer className="task-gcal-footer">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="task-gcal-btn-cancel"
            >
              {isReadOnly ? t("Cerrar") : t("Cancelar")}
            </button>
            {!isReadOnly && (
              <button
                type="submit"
                disabled={loading}
                className="task-gcal-btn-primary"
              >
                {loading && <Loader2 size={15} className="animate-spin" />}
                <span>{taskToEdit ? t("Guardar Cambios") : t("Crear Tarea")}</span>
              </button>
            )}
          </footer>
        </form>
      </div>
    </div>
  );
};
