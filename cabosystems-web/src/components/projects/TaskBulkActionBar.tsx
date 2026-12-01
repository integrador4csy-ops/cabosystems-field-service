import { CheckSquare, Loader2, Square, X } from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import type { Tarea } from '../../types/projects';

interface TaskBulkActionBarProps {
  selectedCount: number;
  allSelected: boolean;
  selectableCount: number;
  showStatusActions?: boolean;
  canEditPriority?: boolean;
  updating: boolean;
  error: string | null;
  className?: string;
  onToggleAll: () => void;
  onApplyStatus: (status: Tarea['estatus']) => void;
  onApplyPriority?: (priority: Tarea['prioridad']) => void;
  onCancel: () => void;
}

const STATUS_ACTIONS: {
  status: Tarea['estatus'];
  label: string;
  buttonClass: string;
  dotClass: string;
}[] = [
  {
    status: 'pendiente',
    label: 'Pendiente',
    buttonClass: 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100',
    dotClass: 'bg-slate-400',
  },
  {
    status: 'en_proceso',
    label: 'En Proceso',
    buttonClass: 'border-orange-200 bg-orange-50 text-brand-600 hover:bg-orange-100',
    dotClass: 'bg-brand-500',
  },
  {
    status: 'completada',
    label: 'Completada',
    buttonClass: 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
    dotClass: 'bg-emerald-500',
  },
];

const PRIORITY_ACTIONS: {
  priority: Tarea['prioridad'];
  label: string;
  buttonClass: string;
}[] = [
  {
    priority: 'alta',
    label: 'Alta',
    buttonClass: 'border-orange-200 bg-orange-50 text-brand-700 hover:bg-orange-100',
  },
  {
    priority: 'media',
    label: 'Media',
    buttonClass: 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200/80',
  },
  {
    priority: 'baja',
    label: 'Baja',
    buttonClass: 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
  },
];

/** Contextual action bar shown when one or more tasks are selected for bulk status/priority changes. */
export function TaskBulkActionBar({
  selectedCount,
  allSelected,
  selectableCount,
  showStatusActions = true,
  canEditPriority = false,
  updating,
  error,
  className = '',
  onToggleAll,
  onApplyStatus,
  onApplyPriority,
  onCancel,
}: TaskBulkActionBarProps) {
  const { t } = useTranslation();

  return (
    <div
      role="region"
      aria-label={t('Cambiar estatus')}
      className={`flex min-h-[52px] flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-4 py-2 shrink-0 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleAll}
          disabled={updating || selectableCount === 0}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
        >
          {allSelected ? (
            <CheckSquare size={14} className="text-brand-500" />
          ) : (
            <Square size={14} className="text-slate-400" />
          )}
          <span>{allSelected ? t('Deseleccionar') : t('Seleccionar todas')}</span>
        </button>

        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 tabular-nums">
          {selectedCount === 1
            ? t('1 seleccionada')
            : t('{value0} seleccionadas', { value0: selectedCount })}
        </span>

        {error && (
          <span role="alert" className="text-xs font-medium text-red-600">
            {error}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showStatusActions && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 mr-0.5">
              {t('Cambiar estatus')}:
            </span>

            {STATUS_ACTIONS.map((action) => (
              <button
                key={action.status}
                type="button"
                disabled={selectedCount === 0 || updating}
                onClick={() => onApplyStatus(action.status)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${action.buttonClass}`}
              >
                {updating ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <span className={`h-1.5 w-1.5 rounded-full ${action.dotClass}`} />
                )}
                <span>{t(action.label)}</span>
              </button>
            ))}
          </div>
        )}

        {canEditPriority && onApplyPriority && (
          <div className={`flex flex-wrap items-center gap-1.5 ${showStatusActions ? 'sm:pl-2 sm:border-l sm:border-slate-200' : ''}`}>
            <span className="text-xs font-medium text-slate-500 mr-0.5">
              {t('Cambiar prioridad')}:
            </span>

            {PRIORITY_ACTIONS.map((action) => (
              <button
                key={action.priority}
                type="button"
                disabled={selectedCount === 0 || updating}
                onClick={() => onApplyPriority(action.priority)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${action.buttonClass}`}
              >
                {updating && <Loader2 size={12} className="animate-spin" />}
                <span>{t(action.label)}</span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onCancel}
          disabled={updating}
          title={t('Deseleccionar')}
          aria-label={t('Deseleccionar')}
          className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-45 cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
