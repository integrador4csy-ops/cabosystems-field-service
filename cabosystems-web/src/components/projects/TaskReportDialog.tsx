import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarDays,
  Download,
  FileSpreadsheet,
  GripHorizontal,
  Loader2,
  Users,
  X,
} from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { useDialog } from '../ui/useDialog';
import { AppSelect } from '../ui/AppSelect';
import { AgendaDateTimeField } from '../agenda/AgendaDateTimeField';
import { getTaskReport, getTaskReportPeople } from '../../lib/taskReportsApi';
import {
  reportAction,
  reportRange,
  reportStatus,
  reportSummary,
  reportToday,
  validReportDate,
  type ReportPeriod,
  type TaskReport,
} from '../../lib/taskReports';
import type { Profile } from '../../types/fleet';
import type { Proyecto } from '../../types/projects';
import './TaskReportDialog.css';

const PERIODS: Array<{ value: ReportPeriod; label: string }> = [
  { value: 'day', label: 'Diario' },
  { value: 'week', label: 'Semanal' },
  { value: 'month', label: 'Mensual' },
  { value: 'custom', label: 'Personalizado' },
];

export function TaskReportDialog({
  projects,
  staff,
  initialProject,
  onClose,
}: {
  projects: Proyecto[];
  staff: Profile[];
  initialProject?: string;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const en = locale.startsWith('en');
  const dialog = useDialog<HTMLElement>(true, onClose);
  const [period, setPeriod] = useState<ReportPeriod>('day');
  const [anchor, setAnchor] = useState(reportToday);
  const [custom, setCustom] = useState({ from: reportToday(), to: reportToday() });
  const [person, setPerson] = useState('');
  const [project, setProject] = useState(initialProject || '');
  const [historical, setHistorical] = useState<{ id: string; nombre: string }[]>([]);
  const [peopleError, setPeopleError] = useState(false);
  const [retryPeople, setRetryPeople] = useState(0);
  const [result, setResult] = useState<{ signature: string; report: TaskReport } | null>(null);
  const [busy, setBusy] = useState<'load' | 'pdf' | 'xlsx' | null>(null);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);

  const people = useMemo(() => {
    const values = new Map(
      staff.map((member) => [
        member.id,
        { id: member.id, nombre: member.nombre || member.full_name || member.email || member.id },
      ])
    );
    for (const member of historical) {
      if (!values.has(member.id)) values.set(member.id, member);
    }
    return [...values.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, locale));
  }, [staff, historical, locale]);

  const range =
    period === 'custom'
      ? custom
      : validReportDate(anchor)
        ? reportRange(period, anchor)
        : { from: '', to: '' };
  const valid = validReportDate(range.from) && validReportDate(range.to) && range.from <= range.to;
  const signature = JSON.stringify([range.from, range.to, person, project]);
  const report = result?.signature === signature ? result.report : null;
  const summary = report ? reportSummary(report.rows) : null;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);

  useEffect(() => {
    const request = new AbortController();
    getTaskReportPeople(request.signal)
      .then((values) => {
        setHistorical(values);
        setPeopleError(false);
      })
      .catch(() => {
        if (!request.signal.aborted) setPeopleError(true);
      });
    return () => request.abort();
  }, [retryPeople]);

  const changeFilters = (update: () => void) => {
    controller.current?.abort();
    setBusy(null);
    setError('');
    update();
  };

  const generate = async () => {
    if (!valid || busy) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setBusy('load');
    setError('');
    setResult(null);
    try {
      const rows = await getTaskReport(range.from, range.to, person, project, request.signal);
      if (!request.signal.aborted) {
        const selectedVilla = projects.find((villa) => villa.id === project);
        setResult({
          signature,
          report: {
            ...range,
            rows,
            person: people.find((member) => member.id === person)?.nombre || t('Todas las personas'),
            project: selectedVilla
              ? `${selectedVilla.desarrollo} · ${selectedVilla.villa}`
              : t('Todas las villas accesibles'),
          },
        });
      }
    } catch {
      if (!request.signal.aborted) setError(t('No se pudo generar el informe. Intenta de nuevo.'));
    } finally {
      if (!request.signal.aborted) setBusy(null);
    }
  };

  const download = async (format: 'pdf' | 'xlsx') => {
    if (!report || busy) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(format);
    setError('');
    try {
      const exports = await import('../../lib/taskReportExport');
      const blob = await (format === 'pdf'
        ? exports.taskReportPdf(report, en)
        : exports.taskReportExcel(report, en));
      if (alive.current && !request.signal.aborted) {
        exports.downloadTaskReport(blob, report, format);
      }
    } catch {
      if (!request.signal.aborted) setError(t('No se pudo descargar el informe. Intenta de nuevo.'));
    } finally {
      if (alive.current && !request.signal.aborted) setBusy(null);
    }
  };

  return (
    <div
      className="task-report-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        ref={dialog}
        className="task-report-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-report-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Google Topbar: Drag handle & Circular close button */}
        <header className="task-report-topbar">
          <div className="task-report-drag-handle" aria-hidden="true" title="CaboSystems">
            <GripHorizontal size={18} />
          </div>
          <button
            type="button"
            aria-label={t('Cerrar')}
            disabled={busy === 'pdf' || busy === 'xlsx'}
            onClick={onClose}
            className="task-report-close-btn"
          >
            <X size={18} />
          </button>
        </header>

        {/* Header: Title, Subtitle & Period Pills */}
        <div className="task-report-header">
          <div className="task-report-title-wrap">
            <h2 id="task-report-title">{t('Informe de tareas')}</h2>
            <p>{t('Actividad por fecha y persona')}</p>
          </div>
          <div role="radiogroup" aria-label={t('Periodo')} className="task-report-periods">
            {PERIODS.map((item) => {
              const active = period === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => changeFilters(() => setPeriod(item.value))}
                  className={`task-report-period-pill ${active ? 'is-active' : ''}`}
                >
                  {t(item.label)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="task-report-content">
          <form
            className="task-report-form"
            onSubmit={(event) => {
              event.preventDefault();
              void generate();
            }}
          >
            {/* Row 1: Fecha / Rango */}
            <div className="task-report-row is-centered">
              <CalendarDays className="task-report-row-icon" size={20} aria-hidden="true" />
              <div className="task-report-row-content">
                {period === 'custom' ? (
                  <div className="task-report-date-row">
                    <div className="task-report-date-slot">
                      <AgendaDateTimeField
                        type="date"
                        required
                        min="1900-01-01"
                        max="9999-12-31"
                        label={t('Desde')}
                        locale={locale}
                        value={custom.from}
                        onChange={(from) => changeFilters(() => setCustom((current) => ({ ...current, from })))}
                      />
                    </div>
                    <span className="task-report-date-dash">–</span>
                    <div className="task-report-date-slot">
                      <AgendaDateTimeField
                        type="date"
                        required
                        min={custom.from || '1900-01-01'}
                        max="9999-12-31"
                        label={t('Hasta')}
                        locale={locale}
                        value={custom.to}
                        onChange={(to) => changeFilters(() => setCustom((current) => ({ ...current, to })))}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="task-report-date-row">
                    <div className="task-report-date-slot">
                      <AgendaDateTimeField
                        type="date"
                        required
                        min="1900-01-01"
                        max="9999-12-31"
                        label={t('Fecha de referencia')}
                        locale={locale}
                        value={anchor}
                        onChange={(nextAnchor) => changeFilters(() => setAnchor(nextAnchor))}
                      />
                    </div>
                    <span className={`task-report-range-chip ${!valid ? 'is-invalid' : ''}`}>
                      {valid ? `${range.from} — ${range.to}` : t('Selecciona un periodo válido.')}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Row 2: Persona */}
            <div className="task-report-row is-centered">
              <Users className="task-report-row-icon" size={20} aria-hidden="true" />
              <div className="task-report-row-content">
                <div className="task-report-two-cols">
                  <AppSelect
                    aria-label={t('Realizado por')}
                    value={person}
                    onChange={(event) => changeFilters(() => setPerson(event.target.value))}
                    style={{ height: 38, minHeight: 38, fontSize: 13.5 }}
                    className="w-full min-w-0"
                  >
                    <option value="">{t('Todas las personas')}</option>
                    {people.map((member) => (
                      <option value={member.id} key={member.id}>
                        {member.nombre}
                      </option>
                    ))}
                  </AppSelect>

                  <div className="task-report-villa-field">
                    <Building2 size={16} className="task-report-villa-icon" aria-hidden="true" />
                    <AppSelect
                      aria-label={t('Villa')}
                      value={project}
                      onChange={(event) => changeFilters(() => setProject(event.target.value))}
                      style={{ height: 38, minHeight: 38, fontSize: 13.5, paddingLeft: 34 }}
                      className="w-full min-w-0"
                    >
                      <option value="">{t('Todas las villas accesibles')}</option>
                      {projects.map((villa) => (
                        <option value={villa.id} key={villa.id}>
                          {villa.desarrollo} · {villa.villa}
                        </option>
                      ))}
                    </AppSelect>
                  </div>
                </div>
              </div>
            </div>

            <div className="task-report-generate">
              <p className="task-report-note">
                {t('Fechas de Los Cabos, sin hora. La persona es quien realizó la acción, no el encargado asignado. El historial comienza al activar esta función.')}
              </p>
              <button
                type="submit"
                className="task-report-btn-primary shrink-0"
                disabled={!valid || Boolean(busy)}
              >
                {busy === 'load' && <Loader2 size={15} className="animate-spin" />}
                <span>{t('Generar informe')}</span>
              </button>
            </div>
          </form>

          {peopleError && (
            <p role="alert" className="task-report-alert">
              <span>{t('No se pudieron consultar personas del historial.')}</span>{' '}
              <button type="button" onClick={() => setRetryPeople((value) => value + 1)}>
                {t('Reintentar')}
              </button>
            </p>
          )}

          {error && (
            <p role="alert" className="task-report-error">
              {error}
            </p>
          )}

          {report && summary && (
            <div className="task-report-results">
              <dl className="task-report-summary">
                <div>
                  <dt>{t('Acciones')}</dt>
                  <dd>{summary.actions}</dd>
                </div>
                <div>
                  <dt>{t('Tareas con actividad')}</dt>
                  <dd>{summary.tasks}</dd>
                </div>
                <div>
                  <dt>{t('Subtareas marcadas')}</dt>
                  <dd>{summary.completed}</dd>
                </div>
                <div>
                  <dt>{t('Reaperturas de subtareas')}</dt>
                  <dd>{summary.reopened}</dd>
                </div>
              </dl>

              {report.rows.length ? (
                <>
                  <div className="task-report-table" tabIndex={0} role="region" aria-label={t('Actividad registrada')}>
                    <table>
                      <thead>
                        <tr>
                          {['Fecha', 'Realizado por', 'Villa', 'Tarea / subtarea', 'Acción', 'Estado actual'].map(
                            (label) => (
                              <th key={label} scope="col">
                                {t(label)}
                              </th>
                            )
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {report.rows.slice(0, 100).map((row) => (
                          <tr key={row.id}>
                            <td>{row.fecha}</td>
                            <td>{row.actor_name}</td>
                            <td>
                              {row.desarrollo}
                              <small>{row.villa}</small>
                            </td>
                            <td>
                              {row.tarea_titulo}
                              {row.subtarea_titulo && <small>{row.subtarea_titulo}</small>}
                            </td>
                            <td>{reportAction(row, en)}</td>
                            <td>{reportStatus(row.estado_actual, en)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {report.rows.length > 100 && (
                    <p className="task-report-note mt-2">
                      {t('Vista previa: primeras 100 acciones. La descarga incluye todas.')}
                    </p>
                  )}
                </>
              ) : (
                <p className="task-report-empty" role="status">
                  {t('No hay actividad registrada para este periodo y persona.')}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Google Footer */}
        <footer className="task-report-footer">
          <button type="button" className="task-report-btn-ghost" onClick={onClose}>
            {t('Cerrar')}
          </button>
          <button
            type="button"
            className="task-report-btn-secondary"
            disabled={!report?.rows.length || Boolean(busy)}
            onClick={() => void download('xlsx')}
          >
            {busy === 'xlsx' ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
            <span>{t('Descargar Excel')}</span>
          </button>
          <button
            type="button"
            className="task-report-btn-primary"
            disabled={!report?.rows.length || Boolean(busy)}
            onClick={() => void download('pdf')}
          >
            {busy === 'pdf' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            <span>{t('Descargar PDF')}</span>
          </button>
        </footer>
      </section>
    </div>
  );
}
