import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  AlignLeft,
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  HelpCircle,
  MapPin,
  Pencil,
  Repeat2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  deleteCompanyEvent,
  getAgendaCollaborators,
  INITIAL_COLLABORATORS,
  type AgendaCollaborator,
} from '../../lib/agendaApi';
import { calendarAppearance, eventSchedule, resolveCalendarDisplayName } from '../../lib/agendaPresentation';
import { parseDateKey } from '../../lib/taskDates';
import type { CompanyEvent } from '../../types/agenda';
import { useDialog } from '../ui/useDialog';

interface EventSummaryCardProps {
  event: CompanyEvent;
  day: string;
  personalColor?: string;
  canManageCompany: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDeleted: () => void;
}

function cleanDescription(raw: string): string {
  const withBreaks = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');

  const decoded = withBreaks
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return decoded.replace(/\n{3,}/g, '\n\n').trim();
}

function formatSummaryDate(event: CompanyEvent, day: string, locale: string): string {
  const startKey = event.fecha || day;
  const endKey = event.google?.lastDay || startKey;
  const startDate = parseDateKey(startKey);
  const en = locale.startsWith('en');

  if (endKey > startKey && !event.hora) {
    const startLabel = startDate.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const endLabel = parseDateKey(endKey).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
    return `${startLabel} – ${endLabel} · ${en ? 'All day' : 'Todo el día'}`;
  }

  const dayLabel = parseDateKey(event.occurrence_date || startKey).toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const capitalized = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);
  return `${capitalized} · ${eventSchedule(event, locale)}`;
}

export function EventSummaryCard({
  event,
  day,
  personalColor,
  canManageCompany,
  onClose,
  onEdit,
  onDeleted,
}: EventSummaryCardProps) {
  const { t, locale } = useTranslation();
  const { user, adminProfile } = useAdminAuth();
  const en = locale.startsWith('en');

  const isGoogle = Boolean(event.google);
  const canManage = isGoogle ? event.google?.editable !== false : canManageCompany;
  const userEmail = user?.email || adminProfile?.email;
  const userFullName = adminProfile?.nombre || (user?.user_metadata?.nombre as string);

  const [collaborators, setCollaborators] = useState<AgendaCollaborator[]>(INITIAL_COLLABORATORS);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cardRef = useDialog(true, () => {
    if (busy) return;
    if (confirmDelete) {
      setConfirmDelete(false);
      return;
    }
    onClose();
  });

  const attendees = useMemo(
    () => event.attendees || event.google?.attendees || [],
    [event.attendees, event.google?.attendees],
  );

  useEffect(() => {
    if (attendees.length === 0) return;
    let active = true;
    void getAgendaCollaborators()
      .then(list => {
        if (active) setCollaborators(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [attendees.length]);

  const appearance = calendarAppearance(event, personalColor);
  const swatchColor = appearance?.backgroundColor || '#343e48';
  const title = event.google?.availabilityOnly ? (en ? 'Busy' : 'Ocupado') : event.titulo;
  const scheduleLine = useMemo(() => formatSummaryDate(event, day, locale), [event, day, locale]);
  const location = event.ubicacion?.trim() || '';
  const description = useMemo(
    () => (event.descripcion?.trim() ? cleanDescription(event.descripcion) : ''),
    [event.descripcion],
  );
  const calendarLabel = event.google
    ? resolveCalendarDisplayName(
        { id: event.google.calendarId || '', name: event.google.calendarName },
        userEmail,
        userFullName,
      )
    : 'CaboSystems';
  const isRecurring = event.repeticion !== 'ninguna' || Boolean(event.google?.recurring);

  const rsvpSummary = useMemo(() => {
    if (attendees.length === 0) return '';
    let accepted = 0;
    let declined = 0;
    let tentative = 0;
    let pending = 0;
    for (const a of attendees) {
      if (a.responseStatus === 'accepted') accepted += 1;
      else if (a.responseStatus === 'declined') declined += 1;
      else if (a.responseStatus === 'tentative') tentative += 1;
      else pending += 1;
    }
    const parts: string[] = [];
    if (accepted > 0) parts.push(en ? `${accepted} yes` : `${accepted} sí`);
    if (tentative > 0) parts.push(en ? `${tentative} maybe` : `${tentative} quizás`);
    if (declined > 0) parts.push(en ? `${declined} no` : `${declined} no`);
    if (pending > 0) parts.push(en ? `${pending} awaiting` : `${pending} sin responder`);
    return parts.join(' · ');
  }, [attendees, en]);

  const handleDelete = async () => {
    setBusy(true);
    setError('');
    try {
      await deleteCompanyEvent(event.id, event.google?.etag);
      onDeleted();
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message
          ? reason.message
          : (en ? 'Could not delete the event. Try again.' : 'No se pudo eliminar el evento. Intenta de nuevo.'),
      );
      setBusy(false);
    }
  };

  const hasDetails = Boolean(location || description || attendees.length > 0);
  const readOnlyReason = en
    ? 'Read-only calendar: you do not have permission to edit or delete this event.'
    : 'Calendario de solo consulta: no tienes permisos para editar o eliminar este evento.';

  return (
    <div
      className="company-dialog-backdrop event-summary-backdrop"
      onMouseDown={ev => {
        if (ev.target === ev.currentTarget && !busy && !confirmDelete) onClose();
      }}
    >
      <div
        ref={cardRef}
        className="event-summary-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-summary-title"
        tabIndex={-1}
      >
        <div
          className="event-summary-accent-strip"
          style={{ backgroundColor: swatchColor }}
          aria-hidden="true"
        />

        {/* CaboSystems TailAdmin Top Header */}
        <header className="event-summary-toolbar">
          <span className="event-summary-calendar-pill" title={calendarLabel}>
            <span
              className="event-summary-calendar-dot"
              style={{ backgroundColor: swatchColor }}
              aria-hidden="true"
            />
            <span>{calendarLabel}</span>
          </span>

          <div className="event-summary-actions">
            <button
              type="button"
              className="event-summary-icon-btn is-edit"
              disabled={busy || !canManage}
              aria-label={canManage ? t('Editar evento') : readOnlyReason}
              title={canManage ? t('Editar evento') : readOnlyReason}
              onClick={() => {
                if (canManage) onEdit();
              }}
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`event-summary-icon-btn is-danger ${confirmDelete ? 'is-active' : ''}`}
              disabled={busy || !canManage}
              aria-label={canManage ? t('Eliminar') : readOnlyReason}
              title={canManage ? t('Eliminar') : readOnlyReason}
              onClick={() => {
                if (!canManage) return;
                setError('');
                setConfirmDelete(true);
              }}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="event-summary-icon-btn"
              disabled={busy}
              aria-label={t('Cerrar')}
              title={t('Cerrar')}
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="event-summary-body">
          {/* Title + Schedule */}
          <div className="event-summary-header">
            <h2 id="event-summary-title" className="event-summary-title">
              {title}
            </h2>
            <p className="event-summary-schedule">
              {event.hora ? (
                <Clock size={14} className="event-summary-brand-icon" aria-hidden="true" />
              ) : (
                <CalendarDays size={14} className="event-summary-brand-icon" aria-hidden="true" />
              )}
              <span>{scheduleLine}</span>
            </p>
            {isRecurring && (
              <p className="event-summary-recurrence">
                <Repeat2 size={13} aria-hidden="true" />
                <span>{t('Se repite')}</span>
              </p>
            )}
            {event.google?.availabilityOnly && (
              <p className="event-summary-muted">
                {en
                  ? 'Availability only. Google shares busy times without event details.'
                  : 'Solo disponibilidad. Google comparte horarios ocupados sin detalles del evento.'}
              </p>
            )}
          </div>

          {hasDetails && <div className="event-summary-divider" aria-hidden="true" />}

          {/* Location Row (only if present) */}
          {location && (
            <div className="event-summary-row">
              <MapPin size={16} className="event-summary-icon is-brand" aria-hidden="true" />
              <div className="event-summary-content">
                <a
                  className="event-summary-location-link"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={en ? 'Open in Google Maps' : 'Abrir en Google Maps'}
                >
                  <span>{location}</span>
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              </div>
            </div>
          )}

          {/* Description Row (only if present) */}
          {description && (
            <div className="event-summary-row">
              <AlignLeft size={16} className="event-summary-icon" aria-hidden="true" />
              <div className="event-summary-content">
                <div className="event-summary-description">{description}</div>
              </div>
            </div>
          )}

          {/* Guests Row (only if present) */}
          {attendees.length > 0 && (
            <div className="event-summary-row">
              <Users size={16} className="event-summary-icon" aria-hidden="true" />
              <div className="event-summary-content">
                <div className="event-summary-guests-heading">
                  <strong>
                    {attendees.length}{' '}
                    {attendees.length === 1
                      ? (en ? 'guest' : 'invitado')
                      : (en ? 'guests' : 'invitados')}
                  </strong>
                  {rsvpSummary && <span className="event-summary-guests-rsvp">{rsvpSummary}</span>}
                </div>
                <ul className="event-summary-guest-list">
                  {attendees.map(attendee => {
                    const matched = collaborators.find(
                      c => c.email.toLowerCase() === attendee.email.toLowerCase(),
                    );
                    const name = attendee.displayName || matched?.nombre || attendee.email;
                    const avatar = attendee.avatar_url || matched?.avatar_url;
                    const showEmail = name.toLowerCase() !== attendee.email.toLowerCase();

                    return (
                      <li key={attendee.email} className="event-summary-guest-item">
                        <span className="event-summary-guest-avatar-wrap">
                          {avatar ? (
                            <img className="event-summary-guest-avatar" src={avatar} alt="" />
                          ) : (
                            <span className="event-summary-guest-avatar">
                              {(name || attendee.email).slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          {attendee.responseStatus === 'accepted' && (
                            <span className="event-summary-rsvp-dot is-accepted" title={en ? 'Accepted' : 'Aceptó'}>
                              <Check size={9} strokeWidth={3} aria-hidden="true" />
                            </span>
                          )}
                          {attendee.responseStatus === 'declined' && (
                            <span className="event-summary-rsvp-dot is-declined" title={en ? 'Declined' : 'Rechazó'}>
                              <X size={9} strokeWidth={3} aria-hidden="true" />
                            </span>
                          )}
                          {attendee.responseStatus === 'tentative' && (
                            <span className="event-summary-rsvp-dot is-tentative" title={en ? 'Tentative' : 'Quizás'}>
                              <HelpCircle size={9} strokeWidth={2.5} aria-hidden="true" />
                            </span>
                          )}
                        </span>
                        <span className="event-summary-guest-info">
                          <span className="event-summary-guest-name">{name}</span>
                          {showEmail && <span className="event-summary-guest-email">{attendee.email}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Confirmation Alert Dialog for Delete */}
      {confirmDelete && (
        <div
          className="event-delete-alert-backdrop"
          onMouseDown={ev => {
            if (ev.target === ev.currentTarget && !busy) setConfirmDelete(false);
          }}
        >
          <div
            className="event-delete-alert"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="event-delete-alert-title"
            aria-describedby="event-delete-alert-desc"
          >
            <div className="event-delete-alert-intro">
              <div className="event-delete-alert-emblem" aria-hidden="true">
                <AlertTriangle size={20} />
              </div>
              <div className="event-delete-alert-copy">
                <h3 id="event-delete-alert-title">
                  {event.repeticion !== 'ninguna'
                    ? (en ? 'Delete event series?' : '¿Eliminar serie de eventos?')
                    : (en ? 'Delete event?' : '¿Eliminar evento?')}
                </h3>
                <p id="event-delete-alert-desc">
                  {isGoogle
                    ? event.google?.recurring
                      ? (en
                          ? `This occurrence of "${title}" will also be deleted from Google Calendar (the rest of the series remains). This action cannot be undone.`
                          : `Esta ocurrencia de «${title}» también se eliminará de Google Calendar (el resto de la serie se mantiene). Esta acción no se puede deshacer.`)
                      : (en
                          ? `"${title}" will also be permanently deleted from Google Calendar. This action cannot be undone.`
                          : `«${title}» también se eliminará de forma permanente de Google Calendar. Esta acción no se puede deshacer.`)
                    : event.repeticion !== 'ninguna'
                      ? (en
                          ? `All occurrences of "${title}" will be permanently removed. This action cannot be undone.`
                          : `Se eliminarán todas las repeticiones de «${title}». Esta acción no se puede deshacer.`)
                      : (en
                          ? `"${title}" will be permanently deleted. This action cannot be undone.`
                          : `Se eliminará «${title}» de forma permanente. Esta acción no se puede deshacer.`)}
                </p>
              </div>
            </div>

            {error && (
              <p role="alert" className="event-delete-alert-error">
                {error}
              </p>
            )}

            <footer className="event-delete-alert-footer">
              <button
                type="button"
                className="workspace-button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                {t('Cancelar')}
              </button>
              <button
                type="button"
                className="event-delete-alert-confirm"
                disabled={busy}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>{busy ? t('Eliminando...') : t('Eliminar')}</span>
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
