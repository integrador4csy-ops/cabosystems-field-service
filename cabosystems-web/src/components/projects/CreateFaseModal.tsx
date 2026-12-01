import React, { useState, useEffect } from 'react';
import { X, AlertCircle, Loader2, GripHorizontal, AlignLeft } from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { useDialog } from '../ui/useDialog';
import { createFase, updateFase } from '../../lib/projectsApi';
import type { Proyecto, Fase } from '../../types/projects';
import './CreateFaseModal.css';

interface CreateFaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  project: Proyecto;
  faseToEdit?: Fase | null;
  nextOrder?: number;
}

export const CreateFaseModal: React.FC<CreateFaseModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  project,
  faseToEdit,
  nextOrder = 0,
}) => {
  const { t } = useTranslation();
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [estatus, setEstatus] = useState<'pendiente' | 'en_proceso' | 'completada'>('pendiente');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (faseToEdit) {
      setTitulo(faseToEdit.titulo);
      setDescripcion(faseToEdit.descripcion || '');
      setEstatus(faseToEdit.estatus);
    } else {
      setTitulo('');
      setDescripcion('');
      setEstatus('pendiente');
    }
    setError(null);
  }, [isOpen, faseToEdit]);

  const dialogRef = useDialog(isOpen, () => {
    if (!loading) onClose();
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!titulo.trim()) {
      setError(t('El título de la fase es obligatorio.'));
      return;
    }

    setLoading(true);
    try {
      if (faseToEdit) {
        await updateFase(faseToEdit.id, {
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          estatus,
        });
      } else {
        await createFase({
          proyecto_id: project.id,
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          orden: nextOrder,
          estatus,
        });
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Error saving fase:', err);
      setError(err?.message || t('Error al guardar la fase.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fase-gcal-backdrop" onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fase-modal-title"
        className="fase-gcal-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Topbar */}
        <header className="fase-gcal-topbar">
          <div className="fase-gcal-drag-handle" aria-hidden="true" title="CaboSystems">
            <GripHorizontal size={18} />
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="fase-gcal-close-btn"
            aria-label={t('Cerrar')}
          >
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="fase-gcal-form">
          {/* Header */}
          <div className="fase-gcal-header">
            <div className="flex items-center gap-2 mb-2">
              <h3 id="fase-modal-title" className="text-base font-semibold text-slate-800">
                {faseToEdit ? t('Editar Fase') : t('Nueva Fase')}
              </h3>
              <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs font-semibold text-brand-700 border border-orange-200/70">
                {project.desarrollo} · {project.villa}
              </span>
            </div>

            {/* Fase Title Input */}
            <input
              id="fase-titulo"
              type="text"
              required
              placeholder={t('Nombre de la Fase * (ej. 3. DISEÑO DE PROYECTO)...')}
              aria-label={t('Título de la fase')}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              className="fase-gcal-title-input"
              autoFocus
            />

            {/* Status Pills */}
            <div role="radiogroup" aria-label={t('Estatus')} className="mt-3 flex w-full items-center gap-2">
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
                      ? 'bg-brand-500 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {st === 'pendiente' ? t('Pendiente') : st === 'en_proceso' ? t('En Proceso') : t('Completada')}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="fase-gcal-body">
            {error && (
              <div role="alert" className="rounded-lg bg-orange-50 border border-orange-200 px-3.5 py-2 text-xs font-medium text-orange-700 flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{t(error)}</span>
              </div>
            )}

            {/* Description Row */}
            <div className="fase-gcal-row is-top">
              <AlignLeft className="fase-gcal-row-icon" size={20} aria-hidden="true" />
              <div className="fase-gcal-row-content">
                <textarea
                  id="fase-descripcion"
                  rows={3}
                  placeholder={t('Descripción de la fase, alcance u objetivos (Opcional)...')}
                  aria-label={t('Descripción de la fase')}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  className="fase-gcal-textarea"
                />
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <footer className="fase-gcal-footer">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="fase-gcal-cancel-btn"
            >
              {t('Cancelar')}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="fase-gcal-submit-btn"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{t('Guardando...')}</span>
                </>
              ) : (
                <span>{faseToEdit ? t('Guardar Cambios') : t('Crear Fase')}</span>
              )}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
