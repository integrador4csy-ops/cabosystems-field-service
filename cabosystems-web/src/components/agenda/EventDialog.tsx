import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlignLeft,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  Flag,
  GripHorizontal,
  Layers,
  MapPin,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { deleteCompanyEvent, getAgendaCollaborators, getGoogleCalendars, INITIAL_COLLABORATORS, saveCompanyEvent, type AgendaCollaborator } from '../../lib/agendaApi';
import { createTask, getAssignableStaff, getFasesByProject, getProjects } from '../../lib/projectsApi';
import { resolveCalendarDisplayName } from '../../lib/agendaPresentation';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { validRecurrence } from '../../lib/agendaRecurrence';
import { agendaRequestId } from '../../lib/agendaRequestId';
import type { AgendaGoogleCalendar, CompanyEvent, EventAttendee, EventInput } from '../../types/agenda';
import type { Fase, Proyecto } from '../../types/projects';
import type { Profile } from '../../types/fleet';
import { AppSelect } from '../ui/AppSelect';
import { useDialog } from '../ui/useDialog';
import { RecurrenceFields } from './RecurrenceFields';
import { AgendaDateTimeField } from './AgendaDateTimeField';
import { TimeSelect15 } from './AgendaScheduleChips';
import { addOneHour, formatDateChip } from '../../lib/agendaDates';

function recurrenceLabel(repeticion: string, en: boolean, intervalo = 1): string {
  if (repeticion === 'ninguna') return en ? 'Does not repeat' : 'No se repite';
  if (intervalo > 1) {
    switch (repeticion) {
      case 'diaria':
        return en ? `Every ${intervalo} days` : `Cada ${intervalo} días`;
      case 'semanal':
        return en ? `Every ${intervalo} weeks` : `Cada ${intervalo} semanas`;
      case 'mensual':
        return en ? `Every ${intervalo} months` : `Cada ${intervalo} meses`;
      case 'anual':
        return en ? `Every ${intervalo} years` : `Cada ${intervalo} años`;
    }
  }
  switch (repeticion) {
    case 'diaria':
      return en ? 'Every day' : 'Todos los días';
    case 'semanal':
      return en ? 'Weekly' : 'Cada semana';
    case 'mensual':
      return en ? 'Monthly' : 'Cada mes';
    case 'anual':
      return en ? 'Annually' : 'Cada año';
    default:
      return en ? 'Does not repeat' : 'No se repite';
  }
}

export function EventDialog({
  event,
  day,
  initialTime,
  initialAllDay: _initialAllDay,
  canManage: allowed,
  canManageCompany: allowedCompany,
  availableCalendars,
  onClose,
  onSaved,
}: {
  event: CompanyEvent | null;
  day: string;
  initialTime?: string;
  initialAllDay?: boolean;
  canManage?: boolean;
  canManageCompany?: boolean;
  availableCalendars?: AgendaGoogleCalendar[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = useTranslation();
  const { user, adminProfile } = useAdminAuth();
  const userEmail = user?.email || adminProfile?.email;
  const userFullName = adminProfile?.nombre || (user?.user_metadata?.nombre as string);
  const canManageCompany = allowedCompany !== undefined ? allowedCompany : (allowed ?? Boolean(user && adminProfile?.activo && ['admin', 'supervisor_instalacion'].includes(adminProfile.rol || '')));
  const isGoogle = Boolean(event?.google);
  const canManage = event ? (isGoogle ? event.google?.editable !== false : canManageCompany) : true;
  const en = locale.startsWith('en');

  const c = {
    titlePlaceholder: en ? 'Add title' : 'Agregar título',
    schedule: en ? 'Schedule' : 'Horario',
    addSchedule: en ? 'Add time' : 'Agregar horario',
    allDay: en ? 'All day' : 'Todo el día',
    startDate: en ? 'Start date' : 'Fecha de inicio',
    startTime: en ? 'Start time' : 'Hora de inicio',
    invalidTime: en ? 'Enter a valid start and end time. Local events must end after they start on the same day.' : 'Indica inicio y fin válidos. Los eventos locales deben terminar después del inicio en el mismo día.',
    calendar: en ? 'Calendar' : 'Calendario',
    local: en ? 'CaboSystems only' : 'Solo CaboSystems',
    endDate: en ? 'End date' : 'Fecha de fin',
    endTime: en ? 'End time' : 'Hora de fin',
    deleteGoogle: en ? 'This event will also be deleted from Google Calendar. This action cannot be undone.' : 'Este evento también se eliminará de Google Calendar. Esta acción no se puede deshacer.',
    deleteGoogleOccurrence: en ? 'This occurrence will also be deleted from Google Calendar (the rest of the series remains). This action cannot be undone.' : 'Esta ocurrencia también se eliminará de Google Calendar (el resto de la serie se mantiene). Esta acción no se puede deshacer.',
    calendarError: en ? 'Could not load Google calendars. You can still save locally.' : 'No se pudieron consultar los calendarios de Google. Puedes guardar solo en CaboSystems.',
    localRestricted: en ? 'Only administrators can create company calendar events.' : 'Solo administradores pueden crear eventos en el calendario general de la empresa.',
    attendees: en ? 'Add guests' : 'Agregar invitados',
    addGuest: en ? 'Add guests (type name or email)...' : 'Agregar personas o correos...',
    invite: en ? 'Invite' : 'Invitar a',
    noGuests: en ? 'No guests' : 'Sin invitados',
    guestsHelp: en ? 'Guests will receive Google Calendar invitations automatically.' : 'Los invitados recibirán su invitación de Google Calendar por correo.',
    addLocation: en ? 'Add location' : 'Agregar lugar',
    addDescription: en ? 'Add description' : 'Agregar descripción',
    descriptionPlaceholder: en ? 'Add description or notes...' : 'Escribe una descripción o notas...',
    save: en ? 'Save' : 'Guardar',
    cancel: en ? 'Cancel' : 'Cancelar',
    delete: en ? 'Delete' : 'Eliminar',
    event: en ? 'Event' : 'Evento',
    task: en ? 'Task' : 'Tarea',
    taskProject: en ? 'Villa / Project' : 'Villa / Proyecto',
    selectProject: en ? 'Select a villa / project...' : 'Selecciona una villa / proyecto...',
    taskProjectRequired: en ? 'Select a villa / project for the task.' : 'Selecciona una villa o proyecto para la tarea.',
    taskPhase: en ? 'Phase (optional)' : 'Fase (opcional)',
    noPhase: en ? 'No phase' : 'Sin fase',
    taskAssignee: en ? 'Assign to' : 'Asignar a',
    unassigned: en ? 'Unassigned' : 'Sin asignar',
    taskPriority: en ? 'Priority' : 'Prioridad',
    priorityLow: en ? 'Low' : 'Baja',
    priorityMedium: en ? 'Medium' : 'Media',
    priorityHigh: en ? 'High' : 'Alta',
    taskSaveError: en ? 'Could not create the task. Try again.' : 'No se pudo crear la tarea. Intenta de nuevo.',
  };

  const [calendars, setCalendars] = useState<AgendaGoogleCalendar[]>(() => (availableCalendars || []).filter(cal => cal.editable !== false));
  const [calendarError, setCalendarError] = useState(false);

  // By default on new events: allDay is true (Image 1)
  const [allDay, setAllDay] = useState(() => (event ? !event.hora : true));

  const [collaborators, setCollaborators] = useState<AgendaCollaborator[]>(INITIAL_COLLABORATORS);
  const [guestQuery, setGuestQuery] = useState('');
  const [guestDropdownOpen, setGuestDropdownOpen] = useState(false);
  const guestInputRef = useRef<HTMLInputElement>(null);
  const locationInputRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const initialCalendarId = event?.google?.calendarId || (!canManageCompany ? ((availableCalendars || []).find(cal => cal.editable !== false)?.id || '') : '');
  const defaultStartTime = initialTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(initialTime) ? initialTime : '16:30';

  const [input, setInput] = useState<EventInput>(() => ({
    titulo: event?.google?.availabilityOnly ? (en ? 'Busy' : 'Ocupado') : event?.titulo || '',
    descripcion: event?.descripcion || '',
    tipo: 'evento',
    fecha: event?.fecha || day,
    hora: event ? event.hora?.slice(0, 5) || '' : defaultStartTime,
    ubicacion: event?.ubicacion || '',
    repeticion: event?.repeticion || 'ninguna',
    intervalo: event?.intervalo || 1,
    dias_semana: event?.dias_semana || [],
    repetir_hasta: event?.repetir_hasta || null,
    calendar_id: initialCalendarId,
    google_etag: event?.google?.etag,
    request_id: agendaRequestId(),
    fecha_fin: event?.google?.endDate || (event ? event.fecha : day),
    hora_fin: event ? (event.google?.endTime || event.hora_fin)?.slice(0, 5) || '' : addOneHour(defaultStartTime),
    attendees: event?.attendees || event?.google?.attendees || [],
  }));

  // Controls for collapsing / expanding optional sections
  const [showLocation, setShowLocation] = useState(() => Boolean(event?.ubicacion));
  const [showDescription, setShowDescription] = useState(() => Boolean(event?.descripcion));
  const [showGuests, setShowGuests] = useState(() => Boolean(event?.attendees && event.attendees.length > 0));
  const [showRecurrence, setShowRecurrence] = useState(() => Boolean(event?.repeticion && event.repeticion !== 'ninguna'));
  const [activeTab, setActiveTab] = useState<'evento' | 'tarea'>('evento');

  // Task-mode state (when activeTab === 'tarea')
  const [projects, setProjects] = useState<Proyecto[]>([]);
  const [fases, setFases] = useState<Fase[]>([]);
  const [staffList, setStaffList] = useState<Profile[]>([]);
  const [taskDataLoaded, setTaskDataLoaded] = useState(false);
  const [taskProjectId, setTaskProjectId] = useState('');
  const [taskFaseId, setTaskFaseId] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskPriority, setTaskPriority] = useState<'baja' | 'media' | 'alta'>('media');

  useEffect(() => {
    if (event || activeTab !== 'tarea' || taskDataLoaded) return;
    let active = true;
    void Promise.all([getProjects(), getAssignableStaff()])
      .then(([loadedProjects, loadedStaff]) => {
        if (!active) return;
        setProjects(loadedProjects);
        setStaffList(loadedStaff);
        setTaskDataLoaded(true);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [event, activeTab, taskDataLoaded]);

  useEffect(() => {
    if (!taskProjectId) {
      setFases([]);
      setTaskFaseId('');
      return;
    }
    let active = true;
    void getFasesByProject(taskProjectId)
      .then((loadedFases) => {
        if (active) setFases(loadedFases);
      })
      .catch(() => {
        if (active) setFases([]);
      });
    return () => { active = false; };
  }, [taskProjectId]);

  useEffect(() => {
    let active = true;
    void getAgendaCollaborators().then(list => { if (active) setCollaborators(list); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (event) return;
    let active = true;
    void getGoogleCalendars().then((items) => {
      if (active) {
        const writable = items.filter(calendar => calendar.editable !== false);
        setCalendars(writable);
        if (!canManageCompany && writable.length > 0) {
          setInput(curr => curr.calendar_id ? curr : { ...curr, calendar_id: writable[0].id });
        }
      }
    }).catch(() => { if (active) setCalendarError(true); });
    return () => { active = false; };
  }, [event, canManageCompany]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ref = useDialog(true, () => { if (!busy) onClose(); });

  const change = (patch: Partial<EventInput>) => { setInput((value) => ({ ...value, ...patch })); setError(''); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || busy || confirmDelete) return;
    if (!input.titulo.trim()) { setError(t('El título es obligatorio.')); return; }

    if (activeTab === 'tarea' && !event) {
      if (!taskProjectId) { setError(c.taskProjectRequired); return; }
      if (!input.fecha) { setError(en ? 'Select a scheduled date for the task.' : 'La fecha programada es obligatoria.'); return; }
      if (!taskAssigneeId) { setError(en ? 'Assign the task to a person.' : 'Debes asignar la tarea a un responsable.'); return; }
      setBusy(true); setError('');
      try {
        await createTask({
          proyecto_id: taskProjectId,
          fase_id: taskFaseId || null,
          asignado_a: taskAssigneeId || null,
          titulo: input.titulo.trim(),
          descripcion: input.descripcion?.trim() || undefined,
          estatus: 'pendiente',
          prioridad: taskPriority,
          fecha_programada: input.fecha || null,
          hora_programada: allDay ? null : (input.hora || null),
        });
        onSaved();
      } catch (reason) {
        setError(reason instanceof Error && reason.message ? reason.message : c.taskSaveError);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!input.calendar_id && !canManageCompany) { setError(c.localRestricted); return; }
    if (!allDay && (!input.hora || !input.hora_fin || (!input.calendar_id && input.hora_fin <= input.hora))) { setError(c.invalidTime); return; }
    if (!validRecurrence(input)) { setError(t('Revisa la repetición: elige días, un intervalo válido y una fecha final igual o posterior al inicio.')); return; }
    setBusy(true); setError('');
    try {
      await saveCompanyEvent(event?.id, {
        ...input,
        titulo: input.titulo.trim(),
        descripcion: input.descripcion?.trim() || null,
        ubicacion: input.ubicacion?.trim() || null,
        hora: allDay ? null : (input.hora || null),
        hora_fin: allDay ? null : (input.hora_fin || null),
        fecha_fin: allDay ? (input.fecha_fin || input.fecha) : input.fecha,
      });
      onSaved();
    } catch (reason) { setError(input.calendar_id && reason instanceof Error && reason.message ? reason.message : t('No se pudo guardar el evento. Intenta de nuevo.')); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    if (!event || !canManage || busy) return;
    if (!event.google && !canManageCompany) { setError(c.localRestricted); return; }
    setBusy(true); setError('');
    try { await deleteCompanyEvent(event.id, event.google?.etag); onSaved(); }
    catch (reason) { setError(event.google && reason instanceof Error && reason.message ? reason.message : t('No se pudo eliminar el evento. Intenta de nuevo.')); }
    finally { setBusy(false); }
  };

  const addGuest = (attendee: EventAttendee) => {
    const email = attendee.email.trim().toLowerCase();
    if (!email || (input.attendees || []).some(a => a.email.toLowerCase() === email)) return;
    change({ attendees: [...(input.attendees || []), { ...attendee, email }] });
    setGuestQuery('');
    setGuestDropdownOpen(false);
  };

  const removeGuest = (email: string) => {
    change({ attendees: (input.attendees || []).filter(a => a.email.toLowerCase() !== email.toLowerCase()) });
  };

  const matchingGuests = useMemo(() => {
    const q = guestQuery.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!q) return [];
    return collaborators.filter(collab => {
      const already = (input.attendees || []).some(a => a.email.toLowerCase() === collab.email.toLowerCase());
      if (already) return false;
      const name = (collab.nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const email = collab.email.toLowerCase();
      return name.includes(q) || email.includes(q);
    }).slice(0, 8);
  }, [collaborators, guestQuery, input.attendees]);

  const customEmailMatch = useMemo(() => {
    const q = guestQuery.trim().toLowerCase();
    if (!q || !q.includes('@') || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q)) return null;
    const already = (input.attendees || []).some(a => a.email.toLowerCase() === q);
    if (already) return null;
    return q;
  }, [guestQuery, input.attendees]);

  return (
    <div className="company-dialog-backdrop">
      <div
        ref={ref}
        className="company-dialog company-event-dialog gcal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-dialog-title"
        tabIndex={-1}
      >
        <header className="gcal-modal-topbar">
          <div className="gcal-drag-handle" aria-hidden="true" title="CaboSystems Agenda">
            <GripHorizontal size={18} />
          </div>
          <button
            type="button"
            className="gcal-close-btn"
            disabled={busy}
            onClick={onClose}
            aria-label={t('Cerrar')}
          >
            <X size={18} />
          </button>
        </header>

        <form onSubmit={submit} className="gcal-modal-form">
          {/* Top Section: Title & Type Pills */}
          <div className="gcal-modal-header-fields">
            <input
              ref={titleInputRef}
              required
              maxLength={160}
              className="gcal-title-input"
              placeholder={c.titlePlaceholder}
              value={input.titulo}
              disabled={!canManage || busy}
              onChange={(e) => change({ titulo: e.target.value })}
            />

            {!event && (
              <div className="gcal-type-pills" role="tablist" aria-label={t('Tipo de registro')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'evento'}
                  className={`gcal-type-pill ${activeTab === 'evento' ? 'is-active' : ''}`}
                  onClick={() => { setActiveTab('evento'); setError(''); }}
                >
                  {c.event}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'tarea'}
                  className={`gcal-type-pill ${activeTab === 'tarea' ? 'is-active' : ''}`}
                  onClick={() => { setActiveTab('tarea'); setError(''); }}
                >
                  {c.task}
                </button>
              </div>
            )}
          </div>

          {/* Scrollable Fields Body */}
          <div className="gcal-modal-body">
            <fieldset disabled={!canManage || busy} className="gcal-fieldset">
              {event?.google?.availabilityOnly && (
                <p className="company-field-help">
                  {en
                    ? 'Availability only. Google shares busy times without event details.'
                    : 'Solo disponibilidad. Google comparte los horarios ocupados sin los detalles de los eventos.'}
                </p>
              )}

              {/* Row 1: Schedule & Dates */}
              <div className="gcal-row">
                <Clock className="gcal-row-icon" size={20} aria-hidden="true" />
                <div className="gcal-row-content">
                  {activeTab === 'tarea' && !event ? (
                    <div className="gcal-date-row">
                      <AgendaDateTimeField
                        type="date"
                        required
                        min="1900-01-01"
                        max="9999-12-31"
                        value={input.fecha}
                        label={t('Fecha')}
                        locale={locale}
                        disabled={!canManage || busy}
                        formatDisplay={(val) => formatDateChip(val, locale)}
                        onChange={(fecha) => change({ fecha, fecha_fin: fecha })}
                      />
                      {!allDay && (
                        <div className="gcal-time-chips">
                          <TimeSelect15
                            value={input.hora || '16:30'}
                            disabled={!canManage || busy}
                            onChange={(hora) => change({ hora })}
                          />
                        </div>
                      )}
                    </div>
                  ) : allDay ? (
                    /* Image 1: [ Fecha inicio ] – [ Fecha fin ] */
                    <div className="gcal-date-row">
                      <AgendaDateTimeField
                        type="date"
                        required
                        min="1900-01-01"
                        max="9999-12-31"
                        value={input.fecha}
                        label={c.startDate}
                        locale={locale}
                        disabled={!canManage || busy}
                        formatDisplay={(val) => formatDateChip(val, locale)}
                        onChange={(fecha) => {
                          const patch: Partial<EventInput> = { fecha };
                          if (!input.fecha_fin || input.fecha_fin < fecha) {
                            patch.fecha_fin = fecha;
                          }
                          change(patch);
                        }}
                      />
                      <span className="gcal-date-dash">–</span>
                      <AgendaDateTimeField
                        type="date"
                        min={input.fecha}
                        max="9999-12-30"
                        value={input.fecha_fin || input.fecha}
                        label={c.endDate}
                        locale={locale}
                        disabled={!canManage || busy}
                        formatDisplay={(val) => formatDateChip(val, locale)}
                        onChange={(fecha_fin) => change({ fecha_fin })}
                      />
                    </div>
                  ) : (
                    /* Image 2: [ Fecha ]  [ 4:30pm ] – [ 5:30pm ] */
                    <div className="gcal-date-row">
                      <AgendaDateTimeField
                        type="date"
                        required
                        min="1900-01-01"
                        max="9999-12-31"
                        value={input.fecha}
                        label={t('Fecha')}
                        locale={locale}
                        disabled={!canManage || busy}
                        formatDisplay={(val) => formatDateChip(val, locale)}
                        onChange={(fecha) => change({ fecha, fecha_fin: fecha })}
                      />
                      <div className="gcal-time-chips">
                        <TimeSelect15
                          value={input.hora || '16:30'}
                          disabled={!canManage || busy}
                          onChange={(hora) => {
                            const nextHoraFin = !input.hora_fin || input.hora_fin <= hora ? addOneHour(hora) : input.hora_fin;
                            change({ hora, hora_fin: nextHoraFin });
                          }}
                        />
                        <span className="gcal-date-dash">–</span>
                        <TimeSelect15
                          value={input.hora_fin || '17:30'}
                          disabled={!canManage || busy}
                          onChange={(hora_fin) => change({ hora_fin })}
                        />
                      </div>
                    </div>
                  )}

                  {/* Checkbox: Todo el día */}
                  <div className="gcal-checkbox-row">
                    <label className="gcal-checkbox-label">
                      <input
                        type="checkbox"
                        checked={allDay}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAllDay(checked);
                          if (checked) {
                            change({ hora: '', hora_fin: '' });
                          } else {
                            change({
                              hora: input.hora || '16:30',
                              hora_fin: input.hora_fin || addOneHour(input.hora || '16:30'),
                              fecha_fin: input.fecha,
                            });
                          }
                        }}
                      />
                      <span className={`gcal-checkbox-box ${allDay ? 'is-checked' : ''}`}>
                        {allDay && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                      </span>
                      <span className="gcal-checkbox-text">{c.allDay}</span>
                    </label>
                  </div>

                  {/* Recurrence Dropdown Chip: [ No se repite ▼ ] */}
                  {!(activeTab === 'tarea' && !event) && (
                    <div className="gcal-recurrence-wrap">
                      <button
                        type="button"
                        className="gcal-chip-btn"
                        onClick={() => setShowRecurrence(prev => !prev)}
                      >
                        <span>{recurrenceLabel(input.repeticion, en, input.intervalo)}</span>
                        <ChevronDown size={14} className={`gcal-chip-chevron ${showRecurrence ? 'is-open' : ''}`} />
                      </button>
                      {showRecurrence && (
                        <div className="gcal-recurrence-dropdown">
                          <RecurrenceFields input={input} disabled={!canManage || busy} onChange={change} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {activeTab === 'tarea' && !event ? (
                <>
                  {/* Task Villa / Project */}
                  <div className="gcal-row">
                    <Building2 className="gcal-row-icon" size={20} aria-hidden="true" />
                    <div className="gcal-row-content">
                      <AppSelect
                        aria-label={c.taskProject}
                        disabled={busy}
                        value={taskProjectId}
                        onChange={(e) => {
                          setTaskProjectId(e.target.value);
                          setTaskFaseId('');
                          setError('');
                        }}
                      >
                        <option value="">{c.selectProject}</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.desarrollo} · {p.villa}{p.numero_proyecto ? ` (${p.numero_proyecto})` : ''}
                          </option>
                        ))}
                      </AppSelect>
                    </div>
                  </div>

                  {/* Task Phase (optional) */}
                  {fases.length > 0 && (
                    <div className="gcal-row">
                      <Layers className="gcal-row-icon" size={20} aria-hidden="true" />
                      <div className="gcal-row-content">
                        <AppSelect
                          aria-label={c.taskPhase}
                          disabled={busy}
                          value={taskFaseId}
                          onChange={(e) => setTaskFaseId(e.target.value)}
                        >
                          <option value="">{c.noPhase}</option>
                          {fases.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.titulo}
                            </option>
                          ))}
                        </AppSelect>
                      </div>
                    </div>
                  )}

                  {/* Task Assignee */}
                  <div className="gcal-row">
                    <Users className="gcal-row-icon" size={20} aria-hidden="true" />
                    <div className="gcal-row-content">
                      <AppSelect
                        aria-label={c.taskAssignee}
                        disabled={busy}
                        value={taskAssigneeId}
                        onChange={(e) => setTaskAssigneeId(e.target.value)}
                      >
                        <option value="">{c.unassigned}</option>
                        {staffList.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.nombre || person.full_name || person.email}
                          </option>
                        ))}
                      </AppSelect>
                    </div>
                  </div>

                  {/* Task Priority */}
                  <div className="gcal-row">
                    <Flag className="gcal-row-icon" size={20} aria-hidden="true" />
                    <div className="gcal-row-content">
                      <AppSelect
                        aria-label={c.taskPriority}
                        disabled={busy}
                        value={taskPriority}
                        onChange={(e) => setTaskPriority(e.target.value as 'baja' | 'media' | 'alta')}
                      >
                        <option value="baja">{c.priorityLow}</option>
                        <option value="media">{c.priorityMedium}</option>
                        <option value="alta">{c.priorityHigh}</option>
                      </AppSelect>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Row 2: Guests / Personas */}
              <div className="gcal-row">
                <Users className="gcal-row-icon" size={20} aria-hidden="true" />
                <div className="gcal-row-content">
                  {!showGuests && (!input.attendees || input.attendees.length === 0) ? (
                    <button
                      type="button"
                      className="gcal-add-btn"
                      onClick={() => {
                        setShowGuests(true);
                        setTimeout(() => guestInputRef.current?.focus(), 60);
                      }}
                    >
                      {c.attendees}
                    </button>
                  ) : (
                    <div className="company-attendees-field">
                      {canManage && (
                        <div className="company-attendees-input-wrap">
                          <input
                            ref={guestInputRef}
                            type="text"
                            className="gcal-inline-input"
                            placeholder={c.addGuest}
                            value={guestQuery}
                            onChange={(e) => { setGuestQuery(e.target.value); setGuestDropdownOpen(true); }}
                            onFocus={() => { if (guestQuery.trim()) setGuestDropdownOpen(true); }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                if (matchingGuests.length > 0) {
                                  addGuest({ email: matchingGuests[0].email, displayName: matchingGuests[0].nombre, avatar_url: matchingGuests[0].avatar_url || undefined });
                                } else if (customEmailMatch) {
                                  addGuest({ email: customEmailMatch });
                                }
                              } else if (e.key === 'Escape') {
                                setGuestDropdownOpen(false);
                              }
                            }}
                          />
                          {guestDropdownOpen && (matchingGuests.length > 0 || customEmailMatch) && (
                            <div className="company-attendees-dropdown" role="listbox" onMouseDown={(e) => e.preventDefault()}>
                              {matchingGuests.map(collab => (
                                <button
                                  type="button"
                                  key={collab.id}
                                  className="company-attendee-option"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => addGuest({ email: collab.email, displayName: collab.nombre, avatar_url: collab.avatar_url || undefined })}
                                >
                                  {collab.avatar_url ? (
                                    <img className="company-attendee-avatar" src={collab.avatar_url} alt="" />
                                  ) : (
                                    <span className="company-attendee-avatar">{(collab.nombre || collab.email).slice(0, 2).toUpperCase()}</span>
                                  )}
                                  <span className="company-attendee-info">
                                    <span className="company-attendee-name">{collab.nombre}</span>
                                    <span className="company-attendee-email">{collab.email}</span>
                                  </span>
                                </button>
                              ))}
                              {customEmailMatch && !matchingGuests.some(m => m.email.toLowerCase() === customEmailMatch) && (
                                <button
                                  type="button"
                                  className="company-attendee-option"
                                  onClick={() => addGuest({ email: customEmailMatch })}
                                >
                                  <span className="company-attendee-avatar"><UserPlus size={13} /></span>
                                  <span className="company-attendee-info">
                                    <span className="company-attendee-name">{c.invite} {customEmailMatch}</span>
                                  </span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {input.attendees && input.attendees.length > 0 ? (
                        <div className="company-attendees-chips">
                          {input.attendees.map((attendee) => {
                            const matchedCollab = collaborators.find(col => col.email.toLowerCase() === attendee.email.toLowerCase());
                            const name = attendee.displayName || matchedCollab?.nombre || attendee.email;
                            const avatar = attendee.avatar_url || matchedCollab?.avatar_url;
                            return (
                              <span key={attendee.email} className="company-attendee-chip">
                                {avatar ? (
                                  <img className="company-attendee-chip-avatar" src={avatar} alt="" />
                                ) : (
                                  <span className="company-attendee-chip-avatar">{(name || attendee.email).slice(0, 1).toUpperCase()}</span>
                                )}
                                <span className="company-attendee-chip-name" title={attendee.email}>{name}</span>
                                {attendee.responseStatus && attendee.responseStatus !== 'needsAction' && (
                                  <span className={`company-attendee-status is-${attendee.responseStatus}`}>
                                    {attendee.responseStatus === 'accepted' ? (en ? 'Accepted' : 'Aceptó') : attendee.responseStatus === 'declined' ? (en ? 'Declined' : 'Rechazó') : (en ? 'Tentative' : 'Quizás')}
                                  </span>
                                )}
                                {canManage && (
                                  <button
                                    type="button"
                                    className="company-attendee-chip-remove"
                                    onClick={() => removeGuest(attendee.email)}
                                    aria-label={`${t('Eliminar')} ${name}`}
                                  >
                                    <X size={13} />
                                  </button>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      ) : null}
                      {input.calendar_id && input.attendees && input.attendees.length > 0 ? (
                        <p className="company-field-help">{c.guestsHelp}</p>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 3: Location / Lugar */}
              <div className="gcal-row">
                <MapPin className="gcal-row-icon" size={20} aria-hidden="true" />
                <div className="gcal-row-content">
                  {!showLocation && !input.ubicacion ? (
                    <button
                      type="button"
                      className="gcal-add-btn"
                      onClick={() => {
                        setShowLocation(true);
                        setTimeout(() => locationInputRef.current?.focus(), 60);
                      }}
                    >
                      {c.addLocation}
                    </button>
                  ) : (
                    <input
                      ref={locationInputRef}
                      maxLength={240}
                      className="gcal-inline-input"
                      placeholder={c.addLocation}
                      value={input.ubicacion || ''}
                      onChange={(e) => change({ ubicacion: e.target.value })}
                    />
                  )}
                </div>
              </div>
                </>
              )}

              {/* Row 4: Description */}
              <div className="gcal-row">
                <AlignLeft className="gcal-row-icon" size={20} aria-hidden="true" />
                <div className="gcal-row-content">
                  {!showDescription && !input.descripcion ? (
                    <button
                      type="button"
                      className="gcal-add-btn"
                      onClick={() => {
                        setShowDescription(true);
                        setTimeout(() => descriptionRef.current?.focus(), 60);
                      }}
                    >
                      {c.addDescription}
                    </button>
                  ) : (
                    <textarea
                      ref={descriptionRef}
                      rows={3}
                      maxLength={5000}
                      className="gcal-inline-textarea"
                      placeholder={c.descriptionPlaceholder}
                      value={input.descripcion || ''}
                      onChange={(e) => change({ descripcion: e.target.value })}
                    />
                  )}
                </div>
              </div>

              {!(activeTab === 'tarea' && !event) && (
                <>
                  {/* Row 5: Calendar Selection */}
                  <div className="gcal-row">
                    <CalendarDays className="gcal-row-icon" size={20} aria-hidden="true" />
                    <div className="gcal-row-content">
                      <div className="gcal-calendar-picker-wrap">
                        <span
                          className="gcal-calendar-dot"
                          style={{ backgroundColor: event?.google || input.calendar_id ? '#007fff' : '#f78c26' }}
                        />
                        {event ? (
                          <input
                            type="text"
                            disabled
                            className="gcal-inline-input"
                            value={event.google ? resolveCalendarDisplayName({ id: event.google.calendarId || '', name: event.google.calendarName }, userEmail, userFullName) : c.local}
                          />
                        ) : (
                          <AppSelect
                            aria-label={c.calendar}
                            disabled={!canManage || busy}
                            value={input.calendar_id || ''}
                            onChange={(e) => change({ calendar_id: e.target.value })}
                          >
                            {canManageCompany && <option value="">{c.local}</option>}
                            {calendars.map((calendar) => (
                              <option key={calendar.id} value={calendar.id}>
                                {resolveCalendarDisplayName(calendar, userEmail, userFullName)}
                              </option>
                            ))}
                          </AppSelect>
                        )}
                      </div>
                    </div>
                  </div>

                  {calendarError && <p role="status" className="company-field-help">{c.calendarError}</p>}
                </>
              )}
            </fieldset>
          </div>

          {error && <p role="alert" className="company-error">{error}</p>}

          {confirmDelete && (
            <div className="company-delete-confirm">
              <p>
                {event?.google
                  ? (event.google.recurring ? c.deleteGoogleOccurrence : c.deleteGoogle)
                  : event && event.repeticion !== 'ninguna'
                  ? t('¿Eliminar toda la serie de eventos? Esta acción no se puede deshacer.')
                  : t('¿Eliminar este evento? Esta acción no se puede deshacer.')}
              </p>
              <button type="button" disabled={busy} className="workspace-button" onClick={() => setConfirmDelete(false)}>
                {t('Cancelar')}
              </button>
              <button type="button" disabled={busy} className="workspace-button company-danger" onClick={() => void remove()}>
                {busy ? t('Eliminando...') : t('Confirmar eliminación')}
              </button>
            </div>
          )}

          {/* Footer Bar */}
          <footer className="gcal-modal-footer">
            {canManage && event && !confirmDelete && (
              <button
                type="button"
                disabled={busy}
                className="gcal-btn-danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} />
                <span>{c.delete}</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              className="gcal-btn-secondary"
              onClick={onClose}
            >
              {c.cancel}
            </button>
            {canManage && !confirmDelete && (
              <button
                type="submit"
                disabled={busy}
                className="gcal-btn-primary"
              >
                {busy ? (en ? 'Saving…' : 'Guardando...') : c.save}
              </button>
            )}
          </footer>
        </form>
      </div>
    </div>
  );
}
