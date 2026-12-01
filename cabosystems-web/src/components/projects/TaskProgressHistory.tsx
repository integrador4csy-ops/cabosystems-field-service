import { useEffect, useState } from 'react';
import { Camera, ChevronDown, Loader2 } from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { getTaskProgressHistory, type TaskProgressActivity } from '../../lib/projectsApi';

function actionLabel(activity: TaskProgressActivity, t: (key: string, values?: Record<string, string | number>) => string) {
  if (activity.accion === 'subtarea') return activity.siguiente === 'true' ? t('Completó la subtarea {value0}', { value0: activity.subtarea_titulo || '' }) : t('Reabrió la subtarea {value0}', { value0: activity.subtarea_titulo || '' });
  return t('Cambió el estado a {value0}', { value0: t(activity.siguiente === 'en_proceso' ? 'En Proceso' : activity.siguiente === 'completada' ? 'Completada' : 'Pendiente') });
}

function formatDateTime(value: string, locale: string) {
  const formatted = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mazatlan' }).format(new Date(value));
  return formatted.replace(/\s+([ap]\.?\s?m\.?)/i, '\u00A0$1');
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;
const historyCache = new Map<string, { version: string; data: TaskProgressActivity[]; expiresAt: number }>();

function getCachedHistory(taskId: string, version: string): TaskProgressActivity[] | null {
  const entry = historyCache.get(taskId);
  if (!entry || entry.version !== version || entry.expiresAt <= Date.now()) {
    return null;
  }
  return entry.data;
}

function setCachedHistory(taskId: string, version: string, data: TaskProgressActivity[]) {
  if (historyCache.size >= MAX_CACHE_ENTRIES && !historyCache.has(taskId)) {
    const oldestKey = historyCache.keys().next().value;
    if (oldestKey) historyCache.delete(oldestKey);
  }
  historyCache.set(taskId, { version, data, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function TaskProgressHistory({ taskId, version }: { taskId: string; version: string }) {
  const { t, locale } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const initialCached = getCachedHistory(taskId, version);
  const [rows, setRows] = useState<TaskProgressActivity[]>(() => initialCached ?? []);
  const [loading, setLoading] = useState(() => initialCached === null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!expanded) return;
    const cached = retry === 0 ? getCachedHistory(taskId, version) : null;
    if (cached !== null) {
      setRows(cached);
      setLoading(false);
      setError('');
      return;
    }
    const controller = new AbortController(); setLoading(true); setError('');
    void getTaskProgressHistory(taskId)
      .then(data => {
        if (!controller.signal.aborted) {
          setCachedHistory(taskId, version, data);
          setRows(data);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setError(t('No se pudo cargar el historial.')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [expanded, taskId, version, retry, t]);
  return <section className="task-progress-history" aria-label={t('Historial de avances')}>
    <button
      type="button"
      className="task-progress-history-toggle"
      aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}
    >
      <h5>{t('Historial de avances')}</h5>
      <ChevronDown size={15} className={`transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`} />
    </button>
    {!expanded ? null : loading ? <p><Loader2 size={14} className="animate-spin" /> {t('Cargando...')}</p> : error ? <p role="alert">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>{t('Reintentar')}</button></p> : rows.length === 0 ? <p>{t('Aún no hay avances registrados.')}</p> : <ol>{rows.map(row => <li key={row.id}><div><strong>{row.actor_name}</strong><time dateTime={row.captured_at} className="whitespace-nowrap shrink-0">{formatDateTime(row.captured_at, locale)}</time></div><p>{actionLabel(row, t)}</p>{row.comentario ? <blockquote>{row.comentario}</blockquote> : null}{row.evidence_url ? <a href={row.evidence_url} target="_blank" rel="noreferrer"><img src={row.evidence_url} alt={t('Evidencia de {value0}', { value0: row.actor_name })} loading="lazy" /><span><Camera size={14} /> {t('Abrir evidencia')}</span></a> : null}</li>)}</ol>}
  </section>;
}
