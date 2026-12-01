import { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Plus,
  X,
  ChevronDown,
  Check,
  CheckCheck,
  Edit2,
  AlertCircle,
  CornerDownRight,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Search,
  Copy,
  FileText,
} from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { useDialog } from '../ui/useDialog';
import {
  applyVillaTaskTemplate,
  createTaskTemplate,
  deleteTaskTemplate,
  getVillaTemplateApplications,
  listTaskTemplates,
  saveTaskTemplate,
} from '../../lib/taskTemplatesApi';
import {
  templateSelectionCounts,
  validTaskTemplate,
  normalizeTemplateTask,
  type ApplyTemplateResult,
  type TaskTemplate,
  type TaskTemplateApplication,
  type TaskTemplateStage,
} from '../../lib/taskTemplates';
import type { Proyecto } from '../../types/projects';
import './TaskTemplateDialog.css';

interface TaskTemplateDialogProps {
  project: Proyecto;
  onClose: () => void;
  onApplied: (result: ApplyTemplateResult) => void;
}

export function TaskTemplateDialog({ project, onClose, onApplied }: TaskTemplateDialogProps) {
  const { t } = useTranslation();

  // Dialog navigation: 'select' = initial template chooser; 'apply' = preview & apply; 'edit' = full visual editor
  const [view, setView] = useState<'select' | 'apply' | 'edit'>('select');

  // Multi-template data
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [applications, setApplications] = useState<Record<string, TaskTemplateApplication>>({});
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

  // Application / Selection state
  const [selected, setSelected] = useState<number[]>([]);
  const [expandedStages, setExpandedStages] = useState<Set<number>>(new Set());

  // Full Editor state
  const [draft, setDraft] = useState<TaskTemplate | null>(null);

  // Inline editing state for Phase, Task, and Subtask in apply view
  const [editingPhaseNumber, setEditingPhaseNumber] = useState<number | null>(null);
  const [editingPhaseTitle, setEditingPhaseTitle] = useState('');
  const [editingTaskKey, setEditingTaskKey] = useState<string | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState('');
  const [editingSubtaskKey, setEditingSubtaskKey] = useState<string | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState('');

  // Create new template form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateSource, setNewTemplateSource] = useState<'duplicate' | 'blank'>('duplicate');
  const [searchQuery, setSearchQuery] = useState('');

  // Request & Status state
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  const close = () => {
    if (!inFlight.current) onClose();
  };
  const dialog = useDialog(true, close);

  // Fetch all templates and applications for this project
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listTaskTemplates(controller.signal),
      getVillaTemplateApplications(project.id, controller.signal),
    ])
      .then(([allTemplates, villaApplications]) => {
        if (controller.signal.aborted) return;
        setTemplates(allTemplates);
        setApplications(villaApplications);
        setError('');
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('No se pudieron cargar las plantillas. Intenta de nuevo.');
        }
      });
    return () => controller.abort();
  }, [project.id, reload]);

  // Current active template and application
  const currentTemplate = templates.find((tpl) => tpl.id === selectedTemplateId) || null;
  const currentApplication = selectedTemplateId ? applications[selectedTemplateId] || null : null;
  const previewStages = currentApplication?.contenido ?? currentTemplate?.etapas ?? [];
  const counts = templateSelectionCounts(previewStages, selected);

  // Open a specific template in apply mode
  const handleChooseTemplate = (template: TaskTemplate) => {
    setSelectedTemplateId(template.id);
    const app = applications[template.id];
    const stageNumbers = (app?.contenido ?? template.etapas).map((stage) => stage.number);
    setSelected(stageNumbers);
    if (stageNumbers.length > 0) {
      setExpandedStages(new Set([stageNumbers[0]]));
    }
    setError('');
    setNotice('');
    setView('apply');
  };

  // Open a specific template directly in edit mode
  const handleOpenEditTemplate = (template: TaskTemplate) => {
    setSelectedTemplateId(template.id);
    setDraft(structuredClone(template));
    setError('');
    setNotice('');
    setView('edit');
  };

  // Create a new template with a custom name
  const handleCreateTemplate = async () => {
    const trimmed = newTemplateName.trim();
    if (!trimmed || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      let baseStages: TaskTemplateStage[] = [];
      if (newTemplateSource === 'duplicate') {
        const base = templates.find((t) => t.id === 'csy-general') || templates[0];
        if (base) {
          baseStages = structuredClone(base.etapas);
        }
      }
      if (baseStages.length === 0) {
        baseStages = [
          {
            number: 1,
            title: 'Fase 1',
            subtasks: [{ title: 'Tarea 1.1', subtasks: [] }],
          },
        ];
      }

      const created = await createTaskTemplate(trimmed, baseStages);
      setTemplates((prev) => [created, ...prev]);
      setSelectedTemplateId(created.id);
      setDraft(structuredClone(created));
      setShowCreateForm(false);
      setNewTemplateName('');
      setView('edit');
      setNotice('Nueva plantilla creada. Puedes personalizar sus fases y tareas.');
    } catch {
      setError('No se pudo crear la plantilla. Intenta de nuevo.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // Delete a custom template
  const handleDeleteCustomTemplate = async (templateId: string, templateName: string) => {
    if (templateId === 'csy-general' || inFlight.current) return;
    if (!window.confirm(`¿Estás seguro de eliminar la plantilla "${templateName}"?`)) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await deleteTaskTemplate(templateId);
      setTemplates((prev) => prev.filter((t) => t.id !== templateId));
      if (selectedTemplateId === templateId) {
        setSelectedTemplateId(null);
        setView('select');
      }
      setNotice('Plantilla eliminada.');
    } catch {
      setError('No se pudo eliminar la plantilla. Puede que ya tenga aplicaciones registradas.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // Toggle stage expansion in accordion
  const toggleExpand = (stageNumber: number) => {
    setExpandedStages((prev) => {
      const next = new Set(prev);
      if (next.has(stageNumber)) next.delete(stageNumber);
      else next.add(stageNumber);
      return next;
    });
  };

  // Toggle stage selection for application
  const toggleSelectStage = (stageNumber: number) => {
    setSelected((prev) =>
      prev.includes(stageNumber) ? prev.filter((n) => n !== stageNumber) : [...prev, stageNumber]
    );
  };

  // Toggle select all
  const toggleSelectAll = () => {
    if (!currentTemplate) return;
    if (selected.length === previewStages.length) {
      setSelected([]);
    } else {
      setSelected(previewStages.map((s) => s.number));
    }
  };

  // Inline save Phase title
  const handleSaveInlinePhase = async (stageNumber: number) => {
    if (!currentTemplate || !editingPhaseTitle.trim()) {
      setEditingPhaseNumber(null);
      return;
    }
    const updatedEtapas = currentTemplate.etapas.map((st) =>
      st.number === stageNumber ? { ...st, title: editingPhaseTitle.trim() } : st
    );
    const updatedTemplate = { ...currentTemplate, etapas: updatedEtapas };
    setEditingPhaseNumber(null);
    setBusy(true);
    try {
      const saved = await saveTaskTemplate(updatedTemplate);
      setTemplates((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      setNotice('Fase actualizada.');
    } catch {
      setError('No se pudo guardar el cambio de la fase.');
    } finally {
      setBusy(false);
    }
  };

  // Inline save Task title
  const handleSaveInlineTask = async (stageNumber: number, taskIndex: number) => {
    if (!currentTemplate || !editingTaskTitle.trim()) {
      setEditingTaskKey(null);
      return;
    }
    const updatedEtapas = currentTemplate.etapas.map((st) => {
      if (st.number !== stageNumber) return st;
      const normalized = st.subtasks.map(normalizeTemplateTask);
      if (normalized[taskIndex]) {
        normalized[taskIndex] = { ...normalized[taskIndex], title: editingTaskTitle.trim() };
      }
      return { ...st, subtasks: normalized };
    });
    const updatedTemplate = { ...currentTemplate, etapas: updatedEtapas };
    setEditingTaskKey(null);
    setBusy(true);
    try {
      const saved = await saveTaskTemplate(updatedTemplate);
      setTemplates((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      setNotice('Tarea actualizada.');
    } catch {
      setError('No se pudo guardar el cambio de la tarea.');
    } finally {
      setBusy(false);
    }
  };

  // Inline save Subtask title
  const handleSaveInlineSubtask = async (
    stageNumber: number,
    taskIndex: number,
    subIndex: number
  ) => {
    if (!currentTemplate || !editingSubtaskTitle.trim()) {
      setEditingSubtaskKey(null);
      return;
    }
    const updatedEtapas = currentTemplate.etapas.map((st) => {
      if (st.number !== stageNumber) return st;
      const normalized = st.subtasks.map(normalizeTemplateTask);
      const task = normalized[taskIndex];
      if (task && task.subtasks && task.subtasks[subIndex] !== undefined) {
        const newSubtasks = [...task.subtasks];
        newSubtasks[subIndex] = editingSubtaskTitle.trim();
        normalized[taskIndex] = { ...task, subtasks: newSubtasks };
      }
      return { ...st, subtasks: normalized };
    });
    const updatedTemplate = { ...currentTemplate, etapas: updatedEtapas };
    setEditingSubtaskKey(null);
    setBusy(true);
    try {
      const saved = await saveTaskTemplate(updatedTemplate);
      setTemplates((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      setNotice('Subtarea actualizada.');
    } catch {
      setError('No se pudo guardar el cambio de la subtarea.');
    } finally {
      setBusy(false);
    }
  };

  // Quick add subtask inline in apply preview
  const handleQuickAddSubtask = async (stageNumber: number, taskIndex: number) => {
    if (!currentTemplate) return;
    const updatedEtapas = currentTemplate.etapas.map((st) => {
      if (st.number !== stageNumber) return st;
      const normalized = st.subtasks.map(normalizeTemplateTask);
      const task = normalized[taskIndex];
      if (task) {
        const subtasks = [...(task.subtasks || []), 'Nueva subtarea'];
        normalized[taskIndex] = { ...task, subtasks };
      }
      return { ...st, subtasks: normalized };
    });
    const updatedTemplate = { ...currentTemplate, etapas: updatedEtapas };
    setBusy(true);
    try {
      const saved = await saveTaskTemplate(updatedTemplate);
      setTemplates((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      setEditingSubtaskKey(
        `${stageNumber}-${taskIndex}-${
          (normalizeTemplateTask(currentTemplate.etapas.find((s) => s.number === stageNumber)?.subtasks[taskIndex] || '').subtasks?.length || 0)
        }`
      );
      setEditingSubtaskTitle('Nueva subtarea');
      setNotice('Subtarea agregada. Edita su nombre.');
    } catch {
      setError('No se pudo agregar la subtarea.');
    } finally {
      setBusy(false);
    }
  };

  // Cleaned draft for full editor validation
  const cleanedDraft = draft && {
    ...draft,
    etapas: draft.etapas.map((stage) => ({
      ...stage,
      title: stage.title.trim(),
      subtasks: stage.subtasks
        .map((item) => {
          const task = normalizeTemplateTask(item);
          return {
            title: task.title.trim(),
            subtasks: (task.subtasks || []).map((s) => s.trim()).filter(Boolean),
          };
        })
        .filter((task) => Boolean(task.title)),
    })),
  };

  const changeStage = (number: number, patch: Partial<TaskTemplateStage>) => {
    setDraft((current) =>
      current && {
        ...current,
        etapas: current.etapas.map((stage) => (stage.number === number ? { ...stage, ...patch } : stage)),
      }
    );
  };

  const handleAddTask = (stageNumber: number) => {
    setDraft((current) => {
      if (!current) return null;
      return {
        ...current,
        etapas: current.etapas.map((stage) => {
          if (stage.number !== stageNumber) return stage;
          const normalized = stage.subtasks.map(normalizeTemplateTask);
          return {
            ...stage,
            subtasks: [...normalized, { title: '', subtasks: [] }],
          };
        }),
      };
    });
  };

  const handleUpdateTaskTitle = (stageNumber: number, taskIndex: number, newTitle: string) => {
    setDraft((current) => {
      if (!current) return null;
      return {
        ...current,
        etapas: current.etapas.map((stage) => {
          if (stage.number !== stageNumber) return stage;
          const normalized = stage.subtasks.map(normalizeTemplateTask);
          if (normalized[taskIndex]) {
            normalized[taskIndex] = { ...normalized[taskIndex], title: newTitle };
          }
          return { ...stage, subtasks: normalized };
        }),
      };
    });
  };

  const handleDeleteTask = (stageNumber: number, taskIndex: number) => {
    setDraft((current) => {
      if (!current) return null;
      return {
        ...current,
        etapas: current.etapas.map((stage) => {
          if (stage.number !== stageNumber) return stage;
          const normalized = stage.subtasks.map(normalizeTemplateTask);
          return {
            ...stage,
            subtasks: normalized.filter((_, idx) => idx !== taskIndex),
          };
        }),
      };
    });
  };

  const handleAddSubtask = (stageNumber: number, taskIndex: number) => {
    setDraft((current) => {
      if (!current) return null;
      return {
        ...current,
        etapas: current.etapas.map((stage) => {
          if (stage.number !== stageNumber) return stage;
          const normalized = stage.subtasks.map(normalizeTemplateTask);
          const task = normalized[taskIndex];
          if (!task) return stage;
          const existingSubtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
          normalized[taskIndex] = {
            ...task,
            subtasks: [...existingSubtasks, ''],
          };
          return { ...stage, subtasks: normalized };
        }),
      };
    });
  };

  const handleUpdateSubtaskTitle = (
    stageNumber: number,
    taskIndex: number,
    subIndex: number,
    newSubTitle: string
  ) => {
    setDraft((current) => {
      if (!current) return null;
      return {
        ...current,
        etapas: current.etapas.map((stage) => {
          if (stage.number !== stageNumber) return stage;
          const normalized = stage.subtasks.map(normalizeTemplateTask);
          const task = normalized[taskIndex];
          if (!task) return stage;
          const subtasks = [...(task.subtasks || [])];
          subtasks[subIndex] = newSubTitle;
          normalized[taskIndex] = { ...task, subtasks };
          return { ...stage, subtasks: normalized };
        }),
      };
    });
  };

  const handleDeleteSubtask = (stageNumber: number, taskIndex: number, subIndex: number) => {
    setDraft((current) => {
      if (!current) return null;
      return {
        ...current,
        etapas: current.etapas.map((stage) => {
          if (stage.number !== stageNumber) return stage;
          const normalized = stage.subtasks.map(normalizeTemplateTask);
          const task = normalized[taskIndex];
          if (!task) return stage;
          const subtasks = (task.subtasks || []).filter((_, idx) => idx !== subIndex);
          normalized[taskIndex] = { ...task, subtasks };
          return { ...stage, subtasks: normalized };
        }),
      };
    });
  };

  // Save changes from full editor
  const saveFullEditor = async () => {
    if (!cleanedDraft || !validTaskTemplate(cleanedDraft) || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await saveTaskTemplate(cleanedDraft);
      setTemplates((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      setSelectedTemplateId(saved.id);
      setSelected((applications[saved.id]?.contenido ?? saved.etapas).map((stage) => stage.number));
      setDraft(null);
      setView('apply');
      setNotice('Plantilla guardada.');
    } catch (cause) {
      setError(
        (cause as { code?: string }).code === 'PGRST116'
          ? 'Otra persona modificó la plantilla. Cierra y vuelve a abrir para cargar la versión actual.'
          : 'No se pudo guardar la plantilla. Intenta de nuevo.'
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // Apply template to villa
  const applyTemplate = async () => {
    if (!currentTemplate || currentApplication || !counts.fases || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await applyVillaTaskTemplate(project.id, currentTemplate, selected);
      onApplied(result);
    } catch (cause) {
      setError(
        (cause as { code?: string }).code === '40001'
          ? 'La plantilla cambió. Cierra y vuelve a abrir para revisar la versión actual.'
          : 'No se pudo aplicar la plantilla. Intenta de nuevo.'
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // Filter templates for search
  const filteredTemplates = templates.filter((tpl) =>
    tpl.nombre.toLowerCase().includes(searchQuery.toLowerCase().trim())
  );

  return (
    <div
      className="task-template-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={t(
          view === 'select'
            ? 'Elegir plantilla general'
            : view === 'edit'
            ? 'Editar plantilla general'
            : 'Aplicar plantilla'
        )}
        tabIndex={-1}
        className="task-template-dialog"
      >
        {/* Header */}
        <header className="task-template-header">
          <div className="task-template-header-left">
            <div className="task-template-header-titles">
              <h2 className="task-template-header-title">
                {t(
                  view === 'select'
                    ? 'Elegir plantilla general'
                    : view === 'edit'
                    ? 'Editar plantilla general'
                    : 'Aplicar plantilla'
                )}
              </h2>
              <p className="task-template-header-subtitle">
                {project.desarrollo} · {project.villa}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="task-template-close-btn"
            disabled={busy}
            aria-label={t('Cerrar ventana')}
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>

        {/* Scrollable Content Body */}
        <div className="task-template-content">
          {error && (
            <div role="alert" className="task-template-alert task-template-alert-error">
              <AlertCircle size={16} className="shrink-0" />
              <div className="flex-1 text-xs">{t(error)}</div>
              {templates.length === 0 && (
                <button
                  className="task-template-btn-ghost text-xs"
                  type="button"
                  onClick={() => setReload((value) => value + 1)}
                >
                  {t('Reintentar')}
                </button>
              )}
            </div>
          )}

          {notice && (
            <div role="status" className="task-template-alert task-template-alert-notice">
              <Check size={16} className="shrink-0 text-emerald-600" />
              <div className="text-xs">{t(notice)}</div>
            </div>
          )}

          {templates.length === 0 && !error ? (
            <div className="task-template-loading-state" role="status">
              <Loader2 size={24} className="animate-spin text-brand-500" />
              <p className="text-sm text-slate-500">{t('Cargando plantilla...')}</p>
            </div>
          ) : view === 'select' ? (
            /* ================= VIEW 1: INITIAL TEMPLATE SELECTOR ================= */
            <div className="task-template-select-mode space-y-4">
              {/* Top Action Toolbar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="task-template-search-box flex-1 min-w-[200px]">
                  <Search size={14} className="text-slate-400 shrink-0" />
                  <input
                    type="text"
                    className="task-template-search-input"
                    placeholder={t('Buscar plantilla...')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="task-template-search-clear"
                      onClick={() => setSearchQuery('')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {!showCreateForm && (
                  <button
                    type="button"
                    className="task-template-btn-new-tpl"
                    onClick={() => {
                      setShowCreateForm(true);
                      setNewTemplateName('');
                    }}
                  >
                    <Plus size={14} />
                    <span>{t('Nueva plantilla general')}</span>
                  </button>
                )}
              </div>

              {/* Create New Template Inline Card */}
              {showCreateForm && (
                <div className="task-template-create-card">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-bold text-slate-800">
                      {t('Crear nueva plantilla general')}
                    </span>
                    <button
                      type="button"
                      className="text-slate-400 hover:text-slate-600 p-1"
                      onClick={() => setShowCreateForm(false)}
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        {t('Nombre de la plantilla general')}
                      </label>
                      <input
                        type="text"
                        className="task-template-input text-xs"
                        placeholder={t('Ej. Plantilla Redes y WiFi')}
                        value={newTemplateName}
                        autoFocus
                        disabled={busy}
                        onChange={(e) => setNewTemplateName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleCreateTemplate();
                          if (e.key === 'Escape') setShowCreateForm(false);
                        }}
                      />
                    </div>

                    <div className="task-template-radio-group">
                      <label className="task-template-radio-label">
                        <input
                          type="radio"
                          name="tplSource"
                          checked={newTemplateSource === 'duplicate'}
                          onChange={() => setNewTemplateSource('duplicate')}
                        />
                        <Copy size={13} className="text-brand-600 shrink-0" />
                        <span>{t('Duplicar fases de Plantilla general CaboSystems')}</span>
                      </label>
                      <label className="task-template-radio-label">
                        <input
                          type="radio"
                          name="tplSource"
                          checked={newTemplateSource === 'blank'}
                          onChange={() => setNewTemplateSource('blank')}
                        />
                        <FileText size={13} className="text-slate-500 shrink-0" />
                        <span>{t('Empezar con plantilla en blanco')}</span>
                      </label>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        className="task-template-btn-cancel text-xs py-1.5 px-3"
                        disabled={busy}
                        onClick={() => setShowCreateForm(false)}
                      >
                        {t('Cancelar')}
                      </button>
                      <button
                        type="button"
                        className="task-template-btn-submit text-xs py-1.5 px-4"
                        disabled={busy || !newTemplateName.trim()}
                        onClick={() => void handleCreateTemplate()}
                      >
                        {busy && <Loader2 size={13} className="animate-spin" />}
                        {t('Crear y editar')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Template Selection Cards List */}
              <div className="task-template-cards-grid space-y-2.5">
                {filteredTemplates.length === 0 ? (
                  <div className="task-template-loading-state">
                    <p className="text-xs text-slate-500">{t('No se encontraron plantillas.')}</p>
                  </div>
                ) : (
                  filteredTemplates.map((tpl) => {
                    const isApplied = Boolean(applications[tpl.id]);
                    const tplCounts = templateSelectionCounts(
                      applications[tpl.id]?.contenido ?? tpl.etapas,
                      (applications[tpl.id]?.contenido ?? tpl.etapas).map((s) => s.number)
                    );

                    return (
                      <article className="task-template-card-choice" key={tpl.id}>
                        <div className="task-template-card-choice-main">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="task-template-card-choice-title">{tpl.nombre}</h3>
                              {isApplied && (
                                <span className="task-template-pill-applied">
                                  <Check size={11} strokeWidth={2.5} />
                                  <span>{t('Ya aplicada a esta villa')}</span>
                                </span>
                              )}
                            </div>
                            <p className="task-template-card-choice-stats">
                              {tplCounts.fases} {t(tplCounts.fases === 1 ? 'fase' : 'fases')} ·{' '}
                              {tplCounts.tasks} {t(tplCounts.tasks === 1 ? 'tarea' : 'tareas')}
                              {tplCounts.subtasks > 0 && ` · ${tplCounts.subtasks} subtareas`}
                            </p>
                          </div>

                          <div className="task-template-card-choice-actions">
                            <button
                              type="button"
                              className="task-template-btn-choice-edit"
                              disabled={busy}
                              onClick={() => handleOpenEditTemplate(tpl)}
                              title={t('Editar plantilla')}
                            >
                              <Edit2 size={13} />
                              <span>{t('Editar')}</span>
                            </button>
                            <button
                              type="button"
                              className="task-template-btn-choice-select"
                              disabled={busy}
                              onClick={() => handleChooseTemplate(tpl)}
                            >
                              <span>{t(isApplied ? 'Ver tareas' : 'Ver y aplicar')}</span>
                              <ArrowRight size={13} />
                            </button>
                            {tpl.id !== 'csy-general' && (
                              <button
                                type="button"
                                className="task-template-btn-choice-delete"
                                disabled={busy}
                                onClick={() => handleDeleteCustomTemplate(tpl.id, tpl.nombre)}
                                title={t('Eliminar plantilla')}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          ) : view === 'apply' && currentTemplate ? (
            /* ================= VIEW 2: COMPACT BANNER & EDITABLE STAGES ================= */
            <div className="task-template-apply-mode space-y-4">
              {/* Compact Banner (NO GIANT TEXT!) */}
              <div className="task-template-banner">
                <div className="task-template-banner-top">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      className="task-template-btn-back-nav"
                      disabled={busy}
                      onClick={() => setView('select')}
                      title={t('Elegir otra plantilla')}
                    >
                      <ArrowLeft size={14} />
                      <span>{t('Plantillas')}</span>
                    </button>
                    <div className="task-template-banner-identity min-w-0">
                      <h3 className="task-template-banner-title truncate">
                        {currentTemplate.nombre}
                      </h3>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="task-template-btn-edit-general"
                    disabled={busy}
                    onClick={() => {
                      setDraft(structuredClone(currentTemplate));
                      setError('');
                      setNotice('');
                      setView('edit');
                    }}
                  >
                    <Edit2 size={13} />
                    <span>{t('Editar plantilla general')}</span>
                  </button>
                </div>
              </div>

              {/* Selection Summary & Select All Toolbar */}
              <div className="task-template-toolbar">
                <div className="task-template-counter-badge">
                  <span className="font-semibold text-brand-700">{counts.fases}</span>
                  <span className="text-brand-600">
                    {t(counts.fases === 1 ? 'fase' : 'fases')} ·
                  </span>
                  <span className="font-semibold text-brand-700">{counts.tasks}</span>
                  <span className="text-brand-600">
                    {t(counts.tasks === 1 ? 'tarea' : 'tareas')}
                  </span>
                  {counts.subtasks > 0 && (
                    <>
                      <span className="text-brand-400">·</span>
                      <span className="font-semibold text-brand-700">{counts.subtasks}</span>
                      <span className="text-brand-600">subtareas</span>
                    </>
                  )}
                </div>

                {!currentApplication && (
                  <button
                    type="button"
                    className="task-template-btn-select-all"
                    disabled={busy}
                    onClick={toggleSelectAll}
                  >
                    <CheckCheck size={14} />
                    {t(
                      selected.length === previewStages.length
                        ? 'Desmarcar todas'
                        : 'Seleccionar todas'
                    )}
                  </button>
                )}
              </div>

              {/* Fases List as Accordion Cards with Individual Phase & Task Editing */}
              <div className="task-template-stages-list space-y-2.5">
                {previewStages.map((stage) => {
                  const isChecked = selected.includes(stage.number);
                  const isExpanded = expandedStages.has(stage.number);
                  const normalizedTasks = stage.subtasks.map(normalizeTemplateTask);
                  const stageSubtaskTotal = normalizedTasks.reduce(
                    (acc, t) => acc + (t.subtasks?.length || 0),
                    0
                  );

                  return (
                    <article
                      key={stage.number}
                      className={`task-template-stage-card ${
                        isChecked ? 'is-selected' : 'is-unselected'
                      } ${currentApplication ? 'is-locked' : ''}`}
                    >
                      {/* Stage Card Header with Left Aligned Checkbox + Title & Right Aligned Actions */}
                      <div className="task-template-stage-header">
                        <div className="task-template-stage-header-left">
                          <label className="task-template-checkbox-label">
                            <input
                              type="checkbox"
                              className="task-template-checkbox"
                              checked={isChecked}
                              disabled={busy || Boolean(currentApplication)}
                              onChange={() => toggleSelectStage(stage.number)}
                            />
                            <span className="task-template-checkbox-custom" aria-hidden="true">
                              {isChecked && <Check size={12} strokeWidth={3} className="text-white" />}
                            </span>
                          </label>

                          {/* Phase Title or Inline Edit */}
                          {editingPhaseNumber === stage.number ? (
                            <div
                              className="task-template-inline-edit flex-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                className="task-template-inline-input"
                                value={editingPhaseTitle}
                                autoFocus
                                disabled={busy}
                                onChange={(e) => setEditingPhaseTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSaveInlinePhase(stage.number);
                                  if (e.key === 'Escape') setEditingPhaseNumber(null);
                                }}
                              />
                              <button
                                type="button"
                                className="task-template-inline-btn is-save"
                                disabled={busy}
                                onClick={() => void handleSaveInlinePhase(stage.number)}
                                title={t('Guardar')}
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                className="task-template-inline-btn is-cancel"
                                disabled={busy}
                                onClick={() => setEditingPhaseNumber(null)}
                                title={t('Cancelar')}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <span
                              className="task-template-stage-title cursor-pointer"
                              onClick={() => toggleSelectStage(stage.number)}
                            >
                              <strong>{stage.number}.</strong> {stage.title}
                            </span>
                          )}
                        </div>

                        <div className="task-template-stage-actions">
                          {!currentApplication && editingPhaseNumber !== stage.number && (
                            <button
                              type="button"
                              className="task-template-inline-pencil-btn"
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingPhaseNumber(stage.number);
                                setEditingPhaseTitle(stage.title);
                              }}
                              title={t('Editar fase')}
                            >
                              <Edit2 size={12} />
                            </button>
                          )}
                          <span className="task-template-stage-pill">
                            {normalizedTasks.length}{' '}
                            {t(normalizedTasks.length === 1 ? 'tarea' : 'tareas')}
                            {stageSubtaskTotal > 0 && ` (${stageSubtaskTotal} sub)`}
                          </span>
                          {normalizedTasks.length > 0 && (
                            <button
                              type="button"
                              className={`task-template-stage-toggle ${
                                isExpanded ? 'is-expanded' : ''
                              }`}
                              aria-label={t(isExpanded ? 'Ocultar tareas' : 'Ver tareas')}
                              title={t(isExpanded ? 'Ocultar tareas' : 'Ver tareas')}
                              onClick={() => toggleExpand(stage.number)}
                            >
                              <ChevronDown size={16} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Stage Card Body: Tasks with Inline Edit and + Subtarea */}
                      {isExpanded && normalizedTasks.length > 0 && (
                        <div className="task-template-stage-body">
                          <div className="task-template-subtasks-list">
                            {normalizedTasks.map((task, index) => (
                              <div className="task-template-task-item" key={index}>
                                {/* Task Row with Inline Edit and + Subtarea */}
                                <div className="task-template-subtask-row">
                                  <span className="task-template-subtask-index">
                                    {stage.number}.{index + 1}
                                  </span>

                                  {editingTaskKey === `${stage.number}-${index}` ? (
                                    <div className="task-template-inline-edit flex-1">
                                      <input
                                        type="text"
                                        className="task-template-inline-input"
                                        value={editingTaskTitle}
                                        autoFocus
                                        disabled={busy}
                                        onChange={(e) => setEditingTaskTitle(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter')
                                            void handleSaveInlineTask(stage.number, index);
                                          if (e.key === 'Escape') setEditingTaskKey(null);
                                        }}
                                      />
                                      <button
                                        type="button"
                                        className="task-template-inline-btn is-save"
                                        disabled={busy}
                                        onClick={() =>
                                          void handleSaveInlineTask(stage.number, index)
                                        }
                                        title={t('Guardar')}
                                      >
                                        <Check size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        className="task-template-inline-btn is-cancel"
                                        disabled={busy}
                                        onClick={() => setEditingTaskKey(null)}
                                        title={t('Cancelar')}
                                      >
                                        <X size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
                                      <span className="task-template-subtask-title font-medium text-slate-800">
                                        {task.title}
                                      </span>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {!currentApplication && (
                                          <button
                                            type="button"
                                            className="task-template-inline-pencil-btn"
                                            disabled={busy}
                                            onClick={() => {
                                              setEditingTaskKey(`${stage.number}-${index}`);
                                              setEditingTaskTitle(task.title);
                                            }}
                                            title={t('Editar tarea')}
                                          >
                                            <Edit2 size={11} />
                                          </button>
                                        )}
                                        {!currentApplication && (
                                          <button
                                            type="button"
                                            className="task-template-inline-sub-btn"
                                            disabled={busy}
                                            onClick={() =>
                                              void handleQuickAddSubtask(stage.number, index)
                                            }
                                            title={t('Añadir subtarea')}
                                          >
                                            <CornerDownRight size={11} />
                                            <span>+ {t('Subtarea')}</span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* Nested Subtasks */}
                                {task.subtasks && task.subtasks.length > 0 && (
                                  <div className="task-template-nested-subtasks">
                                    {task.subtasks.map((subTitle, subIdx) => (
                                      <div
                                        className="task-template-nested-subtask-row"
                                        key={subIdx}
                                      >
                                        <span className="task-template-nested-dot" />
                                        <span className="task-template-nested-index">
                                          {stage.number}.{index + 1}.{subIdx + 1}
                                        </span>

                                        {editingSubtaskKey ===
                                        `${stage.number}-${index}-${subIdx}` ? (
                                          <div className="task-template-inline-edit flex-1">
                                            <input
                                              type="text"
                                              className="task-template-inline-input text-xs"
                                              value={editingSubtaskTitle}
                                              autoFocus
                                              disabled={busy}
                                              onChange={(e) =>
                                                setEditingSubtaskTitle(e.target.value)
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter')
                                                  void handleSaveInlineSubtask(
                                                    stage.number,
                                                    index,
                                                    subIdx
                                                  );
                                                if (e.key === 'Escape')
                                                  setEditingSubtaskKey(null);
                                              }}
                                            />
                                            <button
                                              type="button"
                                              className="task-template-inline-btn is-save"
                                              disabled={busy}
                                              onClick={() =>
                                                void handleSaveInlineSubtask(
                                                  stage.number,
                                                  index,
                                                  subIdx
                                                )
                                              }
                                              title={t('Guardar')}
                                            >
                                              <Check size={11} />
                                            </button>
                                            <button
                                              type="button"
                                              className="task-template-inline-btn is-cancel"
                                              disabled={busy}
                                              onClick={() => setEditingSubtaskKey(null)}
                                              title={t('Cancelar')}
                                            >
                                              <X size={11} />
                                            </button>
                                          </div>
                                        ) : (
                                          <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
                                            <span className="task-template-nested-title">
                                              {subTitle}
                                            </span>
                                            {!currentApplication && (
                                              <button
                                                type="button"
                                                className="task-template-inline-pencil-btn shrink-0"
                                                disabled={busy}
                                                onClick={() => {
                                                  setEditingSubtaskKey(
                                                    `${stage.number}-${index}-${subIdx}`
                                                  );
                                                  setEditingSubtaskTitle(subTitle);
                                                }}
                                                title={t('Editar subtarea')}
                                              >
                                                <Edit2 size={10} />
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          ) : view === 'edit' && draft ? (
            /* ================= VIEW 3: FULL VISUAL BUILDER ================= */
            <div className="task-template-edit-mode space-y-4">
              <div className="task-template-info-box">
                <p className="text-xs text-slate-600 leading-relaxed">
                  {t(
                    'Los cambios solo se usarán en nuevas aplicaciones. No modifican fases ni tareas existentes en las villas.'
                  )}
                </p>
              </div>

              <div className="task-template-field-group">
                <label className="task-template-field-label">{t('Nombre de la plantilla')}</label>
                <input
                  className="task-template-input"
                  value={draft.nombre}
                  maxLength={200}
                  disabled={busy}
                  onChange={(event) => setDraft({ ...draft, nombre: event.target.value })}
                />
              </div>

              <div className="task-template-stages-edit-list space-y-4">
                {draft.etapas.map((stage) => {
                  const stageTasks = stage.subtasks.map(normalizeTemplateTask);
                  const subtaskTotal = stageTasks.reduce(
                    (acc, t) => acc + (t.subtasks?.length || 0),
                    0
                  );

                  return (
                    <article className="task-template-edit-card" key={stage.number}>
                      <div className="task-template-edit-card-header">
                        <div className="flex items-center gap-2">
                          <span className="task-template-badge-number">{stage.number}</span>
                          <span className="text-xs font-semibold text-slate-700">
                            {t('Fase')} {stage.number}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="task-template-btn-remove"
                          disabled={busy || draft.etapas.length === 1}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              etapas: draft.etapas.filter((item) => item.number !== stage.number),
                            })
                          }
                        >
                          {t('Quitar fase')}
                        </button>
                      </div>

                      <div className="task-template-field-group mt-2">
                        <label className="task-template-field-label">
                          {t('Título de la fase')}
                        </label>
                        <input
                          className="task-template-input"
                          value={stage.title}
                          maxLength={400}
                          placeholder={t('Ej. 3. Diseño de proyecto')}
                          disabled={busy}
                          onChange={(event) =>
                            changeStage(stage.number, { title: event.target.value })
                          }
                        />
                      </div>

                      <div className="task-template-field-group mt-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                          <div className="flex items-center gap-2">
                            <label className="task-template-field-label">
                              {t('Tareas y subtareas de la fase')}
                            </label>
                            <span className="task-template-counter-mini">
                              {stageTasks.length}{' '}
                              {t(stageTasks.length === 1 ? 'tarea' : 'tareas')}
                              {subtaskTotal > 0 && ` · ${subtaskTotal} subtareas`}
                            </span>
                          </div>
                        </div>

                        {/* Visual Interactive Builder */}
                        <div className="task-builder-container">
                          {stageTasks.length === 0 ? (
                            <div className="task-builder-empty">
                              <p className="text-xs text-slate-500 mb-2">
                                {t('Esta fase aún no tiene tareas.')}
                              </p>
                              <button
                                type="button"
                                className="task-builder-btn-empty-add"
                                disabled={busy}
                                onClick={() => handleAddTask(stage.number)}
                              >
                                <Plus size={14} />
                                <span>{t('Añadir primera tarea')}</span>
                              </button>
                            </div>
                          ) : (
                            <div className="task-builder-list">
                              {stageTasks.map((task, taskIdx) => (
                                <div className="task-builder-item" key={taskIdx}>
                                  {/* Task Row (Nivel 2) */}
                                  <div className="task-builder-row">
                                    <span className="task-builder-num-badge">
                                      {stage.number}.{taskIdx + 1}
                                    </span>
                                    <input
                                      type="text"
                                      className="task-builder-input"
                                      placeholder={t('Título de la tarea (Nivel 2)')}
                                      value={task.title}
                                      disabled={busy}
                                      onChange={(e) =>
                                        handleUpdateTaskTitle(
                                          stage.number,
                                          taskIdx,
                                          e.target.value
                                        )
                                      }
                                    />
                                    <div className="task-builder-row-actions">
                                      <button
                                        type="button"
                                        className="task-builder-btn-subtask"
                                        disabled={busy}
                                        onClick={() => handleAddSubtask(stage.number, taskIdx)}
                                        title={t('Añadir subtarea (Nivel 3)')}
                                      >
                                        <CornerDownRight size={13} />
                                        <span>+ {t('Subtarea')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        className="task-builder-btn-delete"
                                        disabled={busy}
                                        onClick={() => handleDeleteTask(stage.number, taskIdx)}
                                        title={t('Eliminar tarea')}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Nested Subtasks (Nivel 3) */}
                                  {task.subtasks && task.subtasks.length > 0 && (
                                    <div className="task-builder-subtasks">
                                      {task.subtasks.map((subtask, subIdx) => (
                                        <div
                                          className="task-builder-subtask-row"
                                          key={subIdx}
                                        >
                                          <span className="task-builder-subnum-badge">
                                            {stage.number}.{taskIdx + 1}.{subIdx + 1}
                                          </span>
                                          <input
                                            type="text"
                                            className="task-builder-subinput"
                                            placeholder={t('Título de la subtarea (Nivel 3)')}
                                            value={subtask}
                                            disabled={busy}
                                            onChange={(e) =>
                                              handleUpdateSubtaskTitle(
                                                stage.number,
                                                taskIdx,
                                                subIdx,
                                                e.target.value
                                              )
                                            }
                                          />
                                          <button
                                            type="button"
                                            className="task-builder-btn-subdelete"
                                            disabled={busy}
                                            onClick={() =>
                                              handleDeleteSubtask(stage.number, taskIdx, subIdx)
                                            }
                                            title={t('Eliminar subtarea')}
                                          >
                                            <X size={13} />
                                          </button>
                                        </div>
                                      ))}

                                      <button
                                        type="button"
                                        className="task-builder-btn-add-another-sub"
                                        disabled={busy}
                                        onClick={() => handleAddSubtask(stage.number, taskIdx)}
                                      >
                                        <Plus size={11} />
                                        <span>{t('Añadir otra subtarea')}</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}

                              {/* Add next task button */}
                              <button
                                type="button"
                                className="task-builder-btn-add-task-bottom"
                                disabled={busy}
                                onClick={() => handleAddTask(stage.number)}
                              >
                                <Plus size={14} />
                                <span>{t('Añadir otra tarea')}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <button
                type="button"
                className="task-template-btn-add-stage"
                disabled={busy || draft.etapas.length >= 100}
                onClick={() =>
                  setDraft({
                    ...draft,
                    etapas: [
                      ...draft.etapas,
                      {
                        number: Math.max(...draft.etapas.map((stage) => stage.number)) + 1,
                        title: '',
                        subtasks: [],
                      },
                    ],
                  })
                }
              >
                <Plus size={15} />
                {t('Añadir fase')}
              </button>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <footer className="task-template-footer">
          {view === 'select' ? (
            <button
              type="button"
              className="task-template-btn-cancel"
              disabled={busy}
              onClick={close}
            >
              {t('Cerrar')}
            </button>
          ) : view === 'apply' ? (
            <>
              <button
                type="button"
                className="task-template-btn-cancel"
                disabled={busy}
                onClick={() => setView('select')}
              >
                {t('Elegir otra plantilla')}
              </button>

              {!currentApplication && (
                <button
                  type="button"
                  className="task-template-btn-submit"
                  disabled={busy || !counts.fases}
                  onClick={() => void applyTemplate()}
                >
                  {busy && <Loader2 size={16} className="animate-spin" />}
                  {t('Crear {value0} fases y {value1} tareas', {
                    value0: counts.fases,
                    value1: counts.tasks,
                  })}
                </button>
              )}
            </>
          ) : view === 'edit' ? (
            <>
              <button
                type="button"
                className="task-template-btn-cancel"
                disabled={busy}
                onClick={() => {
                  setDraft(null);
                  setError('');
                  setView('select');
                }}
              >
                {t('Cancelar edición')}
              </button>

              <button
                type="button"
                className="task-template-btn-submit"
                disabled={busy || !cleanedDraft || !validTaskTemplate(cleanedDraft)}
                onClick={() => void saveFullEditor()}
              >
                {busy && <Loader2 size={16} className="animate-spin" />}
                {t('Guardar plantilla')}
              </button>
            </>
          ) : null}
        </footer>
      </section>
    </div>
  );
}
