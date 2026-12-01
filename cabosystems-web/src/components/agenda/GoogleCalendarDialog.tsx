import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, CheckCircle2, Lock, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { useDialog } from '../ui/useDialog';
import { useTranslation } from '../../context/LanguageContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { resolveCalendarDisplayName } from '../../lib/agendaPresentation';
import { calendarRequest, type GoogleCalendar, type GoogleCalendarStatus } from '../../lib/googleCalendarApi';

const COPY = {
  es: {
    title: 'Google Calendar', close: 'Cerrar', refresh: 'Actualizar', loading: 'Cargando…',
    connect: 'Conectar mi cuenta Google', replace: 'Cambiar o volver a autorizar mi cuenta',
    replaceConfirm: 'Confirmo que esta autorización reemplazará mi cuenta conectada y vaciará mi selección de calendarios.',
    unconfigured: 'Falta configurar Google Calendar en el servidor. Contacta al administrador.',
    disconnected: 'Conecta tu cuenta de Google. Después podrás elegir cuáles de tus calendarios deseas mostrar.',
    connected: 'Tu cuenta conectada:', choose: 'Tus calendarios disponibles', readOnly: 'Solo consulta', availabilityOnly: 'Solo disponibilidad · se muestra como Ocupado', needsDetails: 'Google no permite consultar los detalles de este calendario.', unavailable: 'Sin permiso para consultar eventos', selected: 'Tus calendarios seleccionados:', noSelection: 'Todavía no seleccionaste calendarios.',
    save: 'Guardar selección', saved: 'Selección guardada.',
    failure: 'No se pudo completar la operación. Revisa la conexión e intenta de nuevo.',
    privacy: 'Esta conexión es personal: los demás usuarios no pueden usar tu cuenta ni ver tus calendarios desde su sesión. Tú decides cuáles mostrar.',
    pending: 'Tus calendarios seleccionados aparecen solamente en tu agenda al actualizar. Los cambios compatibles se guardan directamente en tu Google Calendar. Horario de Los Cabos.',
    popup: 'Permite abrir la ventana de Google para autorizar la cuenta.',
    authorize: 'Completa la autorización en la pestaña de Google y pulsa Actualizar aquí al terminar.',
    none: 'No hay calendarios disponibles para esta cuenta.', chooseFirst: 'Consultar calendarios',
  },
  en: {
    title: 'Google Calendar', close: 'Close', refresh: 'Refresh', loading: 'Loading…',
    connect: 'Connect my Google account', replace: 'Change or reauthorize my account',
    replaceConfirm: 'I confirm this authorization will replace my connected account and clear my calendar selection.',
    unconfigured: 'Google Calendar is not configured on the server. Contact the administrator.',
    disconnected: 'Connect your Google account. You can then choose which of your calendars to display.',
    connected: 'Your connected account:', choose: 'Your available calendars', readOnly: 'Read only', availabilityOnly: 'Availability only · displayed as Busy', needsDetails: 'Google does not allow this calendar\'s event details to be read.', unavailable: 'No permission to read events', selected: 'Your selected calendars:', noSelection: 'No calendars selected yet.',
    save: 'Save selection', saved: 'Selection saved.',
    failure: 'The operation could not be completed. Check your connection and try again.',
    privacy: 'This connection is personal: other users cannot use your account or see your calendars from their sessions. You choose which ones to display.',
    pending: 'Your selected calendars appear only in your agenda after refreshing. Compatible changes are saved directly to your Google Calendar. Times use Los Cabos time.',
    popup: 'Allow the Google window to open to authorize the account.',
    authorize: 'Complete authorization in the Google tab, then press Refresh here.',
    none: 'No calendars are available for this account.', chooseFirst: 'Load calendars',
  },
};

export function GoogleCalendarDialog({ onClose }: { onClose: () => void }) {
  const { locale } = useTranslation();
  const { user, adminProfile } = useAdminAuth();
  const userEmail = user?.email || adminProfile?.email;
  const userFullName = adminProfile?.nombre || (user?.user_metadata?.nombre as string);
  const isEn = locale.startsWith('en');
  const c = COPY[isEn ? 'en' : 'es'];
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);
  const [calendars, setCalendars] = useState<GoogleCalendar[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [revision, setRevision] = useState('');
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const lock = useRef(false);
  const dialog = useDialog(true, () => { if (!lock.current) onClose(); });

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    const request = generation.current;
    try { await action(); }
    catch (reason) { if (generation.current === request) setError(reason instanceof Error && reason.message ? reason.message : c.failure); }
    finally { lock.current = false; if (generation.current === request) setBusy(false); }
  }
  async function load() {
    const request = generation.current;
    const next = await calendarRequest<GoogleCalendarStatus>({ action: 'status' });
    if (generation.current !== request) return;
    setStatus(next); setRevision(next.revision); setSelected(next.selectedCalendars.map((item) => item.id)); setCalendars(null); setReplace(false);
  }
  useEffect(() => {
    const request = ++generation.current;
    queueMicrotask(() => { if (generation.current === request) void run(load); });
    return () => { generation.current += 1; };
    // Only initialize this mounted, account-keyed dialog. Refresh is explicit so
    // switching to Google cannot discard a user's unsaved calendar selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    const child = window.open('about:blank', '_blank');
    if (!child) { setError(c.popup); return; }
    child.opener = null;
    await run(async () => {
      try {
        const { url } = await calendarRequest<{ url: string }>({ action: 'connect', replace });
        const target = new URL(url);
        if (target.origin !== 'https://accounts.google.com' || target.pathname !== '/o/oauth2/v2/auth') throw new Error(c.failure);
        child.location.replace(target.href);
        setNotice(c.authorize);
      } catch (reason) { child.close(); throw reason; }
    });
  }
  async function list() {
    const next = await calendarRequest<{ revision: string; calendars: GoogleCalendar[] }>({ action: 'calendars' });
    if (status && next.revision !== status.revision) { await load(); throw new Error(c.failure); }
    setRevision(next.revision); setCalendars(next.calendars);
  }
  async function save() {
    await calendarRequest({ action: 'select', revision, calendarIds: selected });
    await load(); setNotice(c.saved);
  }

  return (
    <div className="company-dialog-backdrop">
      <div
        ref={dialog}
        className="company-dialog google-calendar-dialog minimal-modal !max-w-[540px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="google-calendar-title"
        tabIndex={-1}
      >
        <header className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-brand-500 border border-orange-200/80 shrink-0">
              <CalendarDays size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="google-calendar-title" className="text-base font-bold text-[#343e48] leading-tight">
                  {c.title}
                </h2>
                {status?.connected && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 size={11} />
                    {isEn ? 'Connected' : 'Conectada'}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button type="button" className="workspace-icon" aria-label={c.close} disabled={busy} onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="google-calendar-body flex flex-col gap-3.5 pt-3">
          {status ? (
            <>
              {!status.configured && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                  {c.unconfigured}
                </div>
              )}

              {status.connected ? (
                <>
                  {/* Card 1: Connected account + privacy */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">{c.connected}</span>
                      <span className="inline-flex items-center rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs font-bold text-[#343e48]">
                        {status.account}
                      </span>
                    </div>
                    <p className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-slate-500 m-0">
                      <Lock size={12} className="mt-0.5 shrink-0 text-slate-400" />
                      <span>{c.privacy}</span>
                    </p>
                  </div>

                  {/* Card 2: Selected calendars as chips + Load/Save */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#343e48]">{c.selected}</span>
                        {status.selectedCalendars.length > 0 && (
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-50 border border-orange-200 px-1.5 text-[11px] font-bold text-brand-600 tabular-nums">
                            {status.selectedCalendars.length}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-orange-50 hover:border-orange-200 hover:text-brand-600 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                        disabled={busy || !status.configured}
                        onClick={() => void run(list)}
                      >
                        <SlidersHorizontal size={13} />
                        <span>{c.chooseFirst}</span>
                      </button>
                    </div>

                    {!calendars && (
                      status.selectedCalendars.length ? (
                        <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                          {status.selectedCalendars.map((calendar) => (
                            <span
                              key={calendar.id}
                              className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200/80 px-2.5 py-1 text-[11.5px] font-medium text-slate-700"
                            >
                              {resolveCalendarDisplayName(calendar, userEmail, userFullName)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 m-0">{c.noSelection}</p>
                      )
                    )}

                    {calendars && (
                      <fieldset disabled={busy} className="space-y-2 border-t border-slate-100 pt-2.5">
                        <legend className="text-xs font-semibold text-slate-600 mb-1">{c.choose}</legend>
                        {calendars.length === 0 && <p className="text-xs text-slate-500">{c.none}</p>}
                        <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                          {calendars.map((calendar) => {
                            const writable = ['owner', 'writer'].includes(calendar.accessRole);
                            const readable = ['owner', 'writer', 'reader', 'writerWithoutPrivateAccess', 'freeBusyReader'].includes(calendar.accessRole);
                            const displayName = resolveCalendarDisplayName(calendar, userEmail, userFullName);
                            const isChecked = selected.includes(calendar.id);
                            return (
                              <label
                                className="google-calendar-option flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 px-2.5 py-2 hover:bg-slate-100/70 transition-colors cursor-pointer"
                                key={calendar.id}
                              >
                                <input
                                  type="checkbox"
                                  className="sr-only"
                                  disabled={!readable || busy}
                                  checked={isChecked}
                                  onChange={(event) =>
                                    setSelected((current) =>
                                      event.target.checked
                                        ? [...current, calendar.id]
                                        : current.filter((id) => id !== calendar.id)
                                    )
                                  }
                                />
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                                    isChecked
                                      ? 'border-[#f78c26] bg-[#f78c26] text-white'
                                      : 'border-slate-300 bg-white text-transparent'
                                  } ${!readable || busy ? 'opacity-50' : ''}`}
                                >
                                  <Check size={11} strokeWidth={3} />
                                </span>
                                <span className="flex-1 min-w-0 text-xs font-medium text-slate-800">
                                  {displayName}
                                  {!writable && (
                                    <span className="company-event-meta ml-1.5 text-[11px] text-slate-400">
                                      ({calendar.accessRole === 'freeBusyReader' ? c.availabilityOnly : readable ? c.readOnly : c.unavailable})
                                    </span>
                                  )}
                                  {!readable && <span className="company-event-meta block text-[11px] text-slate-400">{c.needsDetails}</span>}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          className="workspace-primary w-full justify-center"
                          disabled={busy}
                          onClick={() => void run(save)}
                        >
                          {c.save}
                        </button>
                      </fieldset>
                    )}
                  </div>

                  {/* Card 3: Account replacement */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5">
                    <label className="google-calendar-option flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        className="sr-only"
                        disabled={busy}
                        checked={replace}
                        onChange={(event) => setReplace(event.target.checked)}
                      />
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                          replace
                            ? 'border-[#f78c26] bg-[#f78c26] text-white'
                            : 'border-slate-300 bg-white text-transparent'
                        } ${busy ? 'opacity-50' : ''}`}
                      >
                        <Check size={11} strokeWidth={3} />
                      </span>
                      <span className="leading-relaxed">{c.replaceConfirm}</span>
                    </label>
                    <button
                      type="button"
                      className="workspace-button w-full justify-center"
                      disabled={busy || !status.configured || !replace}
                      onClick={() => void connect()}
                    >
                      {c.replace}
                    </button>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-center">
                  <p className="text-xs text-slate-600 m-0">{c.disconnected}</p>
                  <button
                    type="button"
                    className="workspace-primary mx-auto"
                    disabled={busy || !status.configured}
                    onClick={() => void connect()}
                  >
                    {c.connect}
                  </button>
                </div>
              )}

              <p className="text-[11.5px] leading-relaxed text-slate-400 m-0">{c.pending}</p>
            </>
          ) : busy ? (
            <p role="status" className="text-xs text-slate-500 py-4 text-center">{c.loading}</p>
          ) : null}

          {error && <p role="alert" className="company-error">{error}</p>}
          {notice && <p role="status" className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-700">{notice}</p>}

          <footer className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
              disabled={busy}
              onClick={() => void run(load)}
            >
              <RefreshCw size={13} className={busy ? 'animate-spin' : ''} />
              <span>{busy ? c.loading : c.refresh}</span>
            </button>
            <button
              type="button"
              className="inline-flex items-center rounded-lg bg-[#343e48] hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
              disabled={busy}
              onClick={onClose}
            >
              {c.close}
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
