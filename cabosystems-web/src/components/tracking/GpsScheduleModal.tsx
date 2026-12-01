import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Clock3, X } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useTranslation } from '../../context/LanguageContext';
import { useDialog } from '../ui/useDialog';
import { AgendaDateTimeField } from '../agenda/AgendaDateTimeField';
import {
  DEFAULT_GPS_SCHEDULE,
  ORDERED_WEEKDAYS,
  formatGpsScheduleBadge,
  getWeekdayShortLabel,
  normalizeActiveDays,
  normalizeGpsSchedule,
  parseTimeMinutes,
  validateGpsSchedule,
  type GpsTrackingSchedule,
} from '../../lib/gpsSchedule';
import { fetchGpsTrackingSchedule, saveGpsTrackingSchedule } from '../../lib/gpsScheduleApi';
import '../AdminUsersModal.css';

interface GpsScheduleModalProps {
  isOpen: boolean;
  initialSchedule?: GpsTrackingSchedule;
  onClose: () => void;
  onSaved: (schedule: GpsTrackingSchedule) => void;
}

export const GpsScheduleModal: React.FC<GpsScheduleModalProps> = ({
  isOpen,
  initialSchedule,
  onClose,
  onSaved,
}) => {
  const { t, language, locale } = useTranslation();
  const { user, isAdmin } = useAdminAuth();

  const [draft, setDraft] = useState<GpsTrackingSchedule>(
    () => normalizeGpsSchedule(initialSchedule || DEFAULT_GPS_SCHEDULE)
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const dialogRef = useDialog(isOpen, () => {
    if (!saving) onClose();
  });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchGpsTrackingSchedule()
      .then((fresh) => {
        if (active) setDraft(fresh);
      })
      .catch(() => {
        // Keep current cached/initial schedule if offline
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen || !isAdmin) return null;

  const startMinutes = parseTimeMinutes(draft.startTime);
  const endMinutes = parseTimeMinutes(draft.endTime);
  const isOvernight =
    draft.scheduleEnabled &&
    startMinutes !== null &&
    endMinutes !== null &&
    startMinutes > endMinutes;

  const toggleDay = (day: number) => {
    const exists = draft.activeDays.includes(day);
    const nextDays = exists
      ? draft.activeDays.filter((item) => item !== day)
      : [...draft.activeDays, day];
    setDraft((prev) => ({ ...prev, activeDays: normalizeActiveDays(nextDays) }));
    if (banner?.type === 'error') setBanner(null);
  };

  const applyPreset = (days: number[]) => {
    setDraft((prev) => ({ ...prev, activeDays: normalizeActiveDays(days) }));
    if (banner?.type === 'error') setBanner(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateGpsSchedule(draft);
    if (validationError) {
      setBanner({ type: 'error', text: t(validationError) });
      return;
    }

    setSaving(true);
    setBanner(null);
    try {
      const saved = await saveGpsTrackingSchedule(draft, user?.id);
      onSaved(saved);
      setBanner({ type: 'success', text: t('Horario de GPS guardado correctamente.') });
      setTimeout(() => {
        onClose();
        setBanner(null);
      }, 700);
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || t('No se pudo guardar el horario de GPS.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-modal-backdrop" onClick={() => { if (!saving) onClose(); }}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('Horario de GPS de la empresa')}
        tabIndex={-1}
        className="minimal-modal admin-modal-card max-w-[540px] shadow-theme-md border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="admin-modal-header">
          <div className="admin-modal-title-row">
            <div>
              <h2 className="admin-modal-title flex items-center gap-2">
                <Clock3 size={19} className="text-slate-600" />
                <span>{t('Horario de GPS de la empresa')}</span>
              </h2>
              <p className="admin-modal-subtitle">
                {t('Solo administradores · Se aplica a toda la flotilla en la app móvil')}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="admin-modal-close"
            onClick={() => { if (!saving) onClose(); }}
            title={t('Cerrar')}
            aria-label={t('Cerrar')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="admin-modal-body">
          {banner && (
            <div className={`admin-global-banner ${banner.type}`}>
              {banner.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
              <span className="admin-banner-text">{banner.text}</span>
              <button
                type="button"
                className="admin-banner-close"
                onClick={() => setBanner(null)}
                aria-label={t('Cerrar')}
              >
                <X size={14} />
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {/* Switch principal: 24/7 vs Horario */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-slate-900">
                  {t('Restringir GPS por horario')}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {draft.scheduleEnabled
                    ? t('Solo transmite ubicación en vivo dentro de los días y horas configurados.')
                    : t('Sin restricción de horario: el rastreo funciona las 24 horas.')}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.scheduleEnabled}
                aria-label={t('Restringir GPS por horario')}
                disabled={loading || saving}
                onClick={() =>
                  setDraft((prev) => ({ ...prev, scheduleEnabled: !prev.scheduleEnabled }))
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  draft.scheduleEnabled ? 'bg-brand-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    draft.scheduleEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {draft.scheduleEnabled ? (
              <>
                {/* Días activos */}
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">
                      {t('Días activos')}
                    </label>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => applyPreset([1, 2, 3, 4, 5])}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {t('Lun–Vie')}
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset([1, 2, 3, 4, 5, 6])}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {t('Lun–Sáb')}
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset([1, 2, 3, 4, 5, 6, 0])}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {t('Todos')}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5" role="group" aria-label={t('Días activos')}>
                    {ORDERED_WEEKDAYS.map((day) => {
                      const active = draft.activeDays.includes(day);
                      const label = getWeekdayShortLabel(day, language);
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleDay(day)}
                          className={`flex h-9 items-center justify-center rounded-lg border text-xs transition-colors cursor-pointer ${
                            active
                              ? 'border-slate-800 bg-slate-100 font-semibold text-slate-900'
                              : 'border-slate-200 bg-white font-medium text-slate-500 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Hora inicio y hora fin */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="form-field">
                    <label>{t('Hora de inicio')}</label>
                    <AgendaDateTimeField
                      type="time"
                      value={draft.startTime}
                      label={t('Hora de inicio')}
                      locale={locale}
                      disabled={saving}
                      onChange={(value) => setDraft((prev) => ({ ...prev, startTime: value }))}
                    />
                  </div>
                  <div className="form-field">
                    <label>{t('Hora de fin')}</label>
                    <AgendaDateTimeField
                      type="time"
                      value={draft.endTime}
                      label={t('Hora de fin')}
                      locale={locale}
                      disabled={saving}
                      onChange={(value) => setDraft((prev) => ({ ...prev, endTime: value }))}
                    />
                  </div>
                </div>

                {isOvernight && (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    {t('Horario nocturno detectado: la ventana cierra al día siguiente a las {value0}.', {
                      value0: draft.endTime,
                    })}
                  </p>
                )}
              </>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                {t('El seguimiento GPS en vivo permanecerá activo las 24 horas para todos los usuarios con sesión iniciada.')}
              </div>
            )}

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{t('Resumen actual:')}</span>{' '}
              {formatGpsScheduleBadge(draft, language)}
              {' · '}
              {t('Los check-in y check-out siempre capturan GPS puntual al momento del registro.')}
            </div>

            <div className="mt-1 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="inline-flex h-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-[13.5px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              >
                {t('Cancelar')}
              </button>
              <button
                type="submit"
                disabled={loading || saving}
                className="inline-flex h-[38px] items-center justify-center gap-2 rounded-lg bg-brand-500 px-5 text-[13.5px] font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <span>{t('Guardando...')}</span>
                ) : (
                  <>
                    <Check size={16} />
                    <span>{t('Guardar horario')}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
