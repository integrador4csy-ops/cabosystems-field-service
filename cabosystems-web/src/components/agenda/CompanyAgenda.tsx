import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Repeat2, CalendarDays, CakeSlice, ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useSidebar } from '../../context/SidebarContext';
import { useTranslation } from '../../context/LanguageContext';
import { useSessionPreference } from '../../hooks/useSessionPreference';
import { agendaDays, type CompanyAgendaView } from '../../lib/agendaDates';
import { getCachedGoogleCalendars, getCompanyBirthdays, getCompanyEvents, getGoogleCalendars, getLocalEvents, type CompanyBirthdayProfile } from '../../lib/agendaApi';
import { dateKey, parseDateKey, shiftDate, shiftMonth } from '../../lib/taskDates';
import { supabase } from '../../lib/supabase';
import type { AgendaGoogleCalendar, CompanyEvent } from '../../types/agenda';
import { EventDialog } from './EventDialog';
import { EventSummaryCard } from './EventSummaryCard';
import { AgendaSearchClient } from '../../lib/agendaSearchClient';
import { AgendaSearchResults } from './AgendaSearchResults';
import { AgendaMiniCalendar } from './AgendaMiniCalendar';
import { GoogleCalendarDialog } from './GoogleCalendarDialog';
import { birthdaysForMonth, calendarAppearance, resolveCalendarDisplayName } from '../../lib/agendaPresentation';
import { readSessionPreference } from '../../lib/sessionPreferences';
import { useSectionResources, canSpeculate, type SectionResources } from '../../context/SectionResources';
import '../projects/TaskWorkspace.css';
import './CompanyAgenda.css';
import { useCalendarColors } from '../../lib/useCalendarColors';
import { PersonalCalendarColors } from './PersonalCalendarColors';
import { WeekCalendarView } from './WeekCalendarView';
import { buildMonthWeekLayout } from '../../lib/weekCalendarLayout';

export async function prefetchAgenda(resources: SectionResources) {
  const anchor = readSessionPreference('csy_company_agenda_date', dateKey(new Date()), (value): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(parseDateKey(value)) === value);
  const days = agendaDays(anchor, 'month');
  return Promise.all([
    resources.getAgenda(getCompanyEvents).load(days[0], days[days.length - 1]),
    resources.queries.load('company-birthdays', getCompanyBirthdays),
  ]);
}

export function CompanyAgenda() {
  const { t, locale } = useTranslation();
  const { user, adminProfile } = useAdminAuth();
  const { activeItem, agendaSearchQuery, setAgendaSearchQuery, agendaCreateVersion } = useSidebar();
  const personalColors = useCalendarColors(user?.id || '');
  useEffect(() => {
    if (activeItem !== 'agenda') return;
    const reload = () => { if (document.visibilityState === 'visible') void personalColors.reload(); };
    reload(); window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [activeItem, personalColors.reload]);
  const canManageCompany = Boolean(user && adminProfile?.activo && ['admin', 'supervisor_instalacion'].includes(adminProfile.rol || ''));
  const canConnectGoogle = Boolean(user && adminProfile?.activo);
  const [searchRevision, setSearchRevision] = useState(0);
  const searching = Boolean(agendaSearchQuery.trim());
  const searchClient = useMemo(() => new AgendaSearchClient(), [user?.id]);
  useEffect(() => {
    if (!user?.id || activeItem !== 'agenda' || !searching) return;
    const prepare = () => { if (document.visibilityState === 'visible') void searchClient.prepare().catch(() => {}); };
    prepare(); const timer = setInterval(prepare, 25_000);
    document.addEventListener('visibilitychange', prepare);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', prepare); };
  }, [searchClient, user?.id, activeItem, searching, searchRevision]);
  useEffect(() => () => { searchClient.clear(); }, [searchClient]);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [calendarsOpen, setCalendarsOpen] = useState(false);
  const datePickerRef = useRef<HTMLDivElement>(null);
  const calendarsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!datePickerOpen && !calendarsOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (datePickerOpen && datePickerRef.current && !datePickerRef.current.contains(target)) {
        setDatePickerOpen(false);
      }
      if (calendarsOpen && calendarsRef.current && !calendarsRef.current.contains(target)) {
        setCalendarsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDatePickerOpen(false);
        setCalendarsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [datePickerOpen, calendarsOpen]);
  const [anchor, setAnchor] = useSessionPreference('csy_company_agenda_date', dateKey(new Date()), (value): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(parseDateKey(value)) === value);
  const [view, setView] = useSessionPreference<CompanyAgendaView>('csy_company_agenda_view', 'month', (value): value is CompanyAgendaView => value === 'month' || value === 'week' || value === 'day');
  const [weekMode, setWeekMode] = useSessionPreference<'all' | 'workweek'>('csy_company_agenda_week_mode', 'all', (value): value is 'all' | 'workweek' => value === 'all' || value === 'workweek');
  const resources = useSectionResources();
  const [birthdayProfiles, setBirthdayProfiles] = useState<CompanyBirthdayProfile[]>(() => resources.queries.read<CompanyBirthdayProfile[]>('company-birthdays') || []);
  const [birthdaysReady, setBirthdaysReady] = useState(() => resources.queries.read<CompanyBirthdayProfile[]>('company-birthdays') !== null);
  const loadBirthdays = useCallback(async (refresh = false) => {
    try {
      setBirthdayProfiles(await resources.queries.load('company-birthdays', getCompanyBirthdays, refresh));
    } catch {
      // Birthdays complement the agenda and must never block calendar events.
    } finally {
      setBirthdaysReady(true);
    }
  }, [resources]);
  useEffect(() => {
    void loadBirthdays();
  }, [loadBirthdays]);
  const cache = useMemo(() => resources.getAgenda(getCompanyEvents), [resources]);
  const [snapshot, setSnapshot] = useState<{ from: string; to: string; events: CompanyEvent[] } | null>(null);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [calendars, setCalendars] = useState<AgendaGoogleCalendar[]>(() => resources.queries.read<AgendaGoogleCalendar[]>('google-calendars') || getCachedGoogleCalendars() || []);
  const [hiddenCalendars, setHiddenCalendars] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<{ event: CompanyEvent | null; day: string; initialTime?: string; initialAllDay?: boolean; mode?: 'summary' | 'edit' } | null>(null);
  const version = useRef(0);
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const calendarsReady = useRef(false);
  const hasLoadedOnce = useRef(false);
  const createVersion = useRef(agendaCreateVersion);
  const hasWritableCalendars = calendars.some(cal => cal.editable !== false);
  const canCreate = Boolean(user && adminProfile?.activo && (canManageCompany || hasWritableCalendars));
  const days = useMemo(() => agendaDays(anchor, view), [anchor, view]);
  const from = days[0]; const to = days[days.length - 1];
  const month = useMemo(() => agendaDays(anchor, 'month'), [anchor]);
  const monthFrom = month[0]; const monthTo = month[month.length - 1];
  const cached = cache.read(from, to);
  const visibleEvents = cached?.events ?? (snapshot && snapshot.from <= from && snapshot.to >= to ? snapshot.events.filter(event => (event.occurrence_date || event.fecha) >= from && (event.occurrence_date || event.fecha) <= to) : null);
  const events = visibleEvents || [];
  const loading = visibleEvents === null && !error;
  const load = useCallback(async (invalidate = false) => {
    const request = ++version.current;
    clearTimeout(prefetchTimer.current);
    if (invalidate) cache.clear();
    cache.setVisibleRange(monthFrom, monthTo);
    let remoteDone = false;
    try {
      const fresh = cache.read(monthFrom, monthTo)?.fresh;
      if (!fresh) {
        setSyncingGoogle(true);
        // Show local Supabase events immediately without waiting for the Google Calendar round-trip.
        void getLocalEvents(monthFrom, monthTo).then(localEvents => {
          if (request === version.current && !remoteDone) {
            setSnapshot({ from: monthFrom, to: monthTo, events: localEvents });
            setError('');
          }
        }).catch(() => {});
      }
      const data = await cache.load(monthFrom, monthTo);
      remoteDone = true;
      if (request !== version.current) return;
      setSnapshot({ from: monthFrom, to: monthTo, events: data });
      setSyncingGoogle(false);
      setError('');
      if (!fresh || !calendarsReady.current) {
        const available = getCachedGoogleCalendars() ?? await resources.queries.load('google-calendars', getGoogleCalendars, invalidate);
        if (request !== version.current) return;
        if (available) { setCalendars(available); calendarsReady.current = true; }
      }
      prefetchTimer.current = setTimeout(() => {
        void (async () => {
          // One adjacent-month request at a time, after the visible period is ready.
          for (const direction of [1, -1]) {
            if (request !== version.current || !canSpeculate() || resources.queries.busy) return;
            const adjacent = agendaDays(shiftMonth(anchor, direction), 'month');
            try { await cache.load(adjacent[0], adjacent[adjacent.length - 1]); }
            catch { /* A speculative failure must not replace the visible calendar. */ }
          }
        })();
      }, 300);
    } catch (reason) {
      if (request === version.current) {
        setSyncingGoogle(false);
        setError(reason instanceof Error && reason.message ? reason.message : 'No se pudo cargar la agenda. Intenta de nuevo.');
        try {
          const localEvents = await getLocalEvents(monthFrom, monthTo);
          if (localEvents.length > 0) {
            setSnapshot({ from: monthFrom, to: monthTo, events: localEvents });
          }
        } catch {}
      }
    }
    finally {
      if (request === version.current) {
        setSyncingGoogle(false);
        resources.markReady();
      }
    }
  }, [cache, monthFrom, monthTo, anchor, resources]);
  useEffect(() => {
    // Load immediately on initial mount; debounce rapid period navigation.
    const delay = hasLoadedOnce.current ? 200 : 0;
    hasLoadedOnce.current = true;
    const navigationTimer = setTimeout(() => void load(), delay);
    const channel = supabase.channel('company_agenda').on('postgres_changes', { event: '*', schema: 'public', table: 'agenda_eventos' }, () => void load(true)).subscribe();
    return () => { version.current += 1; clearTimeout(navigationTimer); clearTimeout(prefetchTimer.current); void supabase.removeChannel(channel); };
  }, [load]);
  useEffect(() => {
    if (createVersion.current !== agendaCreateVersion) {
      createVersion.current = agendaCreateVersion;
      if (canCreate) setDialog({ event: null, day: anchor });
      else if (canConnectGoogle && !canManageCompany) setGoogleOpen(true);
    }
  }, [agendaCreateVersion, anchor, canCreate, canConnectGoogle, canManageCompany]);
  const filteredEvents = useMemo(() => {
    const search = agendaSearchQuery.trim().toLocaleLowerCase(locale);
    return events.filter(event => {
      if (hiddenCalendars.includes(event.google?.calendarId || 'local')) return false;
      if (search && ![event.titulo, event.descripcion, event.ubicacion, event.google?.calendarName].filter(Boolean).join(' ').toLocaleLowerCase(locale).includes(search)) return false;
      return true;
    });
  }, [events, agendaSearchQuery, locale, hiddenCalendars]);
  const byDay = useMemo(() => {
    const result = new Map<string, CompanyEvent[]>();
    for (const event of filteredEvents) {
      const day = event.occurrence_date || event.fecha;
      const group = result.get(day) || [];
      group.push(event); result.set(day, group);
    }
    return result;
  }, [filteredEvents]);
  const weekendHasEvents = useMemo(() => {
    if (view !== 'week' || days.length < 7) return false;
    return (byDay.get(days[5])?.length || 0) > 0 || (byDay.get(days[6])?.length || 0) > 0;
  }, [view, days, byDay]);
  const userEmail = user?.email || adminProfile?.email;
  const userFullName = adminProfile?.nombre || (user?.user_metadata?.nombre as string);
  const calendarFilters = useMemo(() => [
    { id: 'local', name: 'CaboSystems', backgroundColor: '#343e48' },
    ...calendars.map(cal => ({
      ...cal,
      name: resolveCalendarDisplayName(cal, userEmail, userFullName),
    })),
  ], [calendars, userEmail, userFullName]);
  const visibleCalendarCount = calendarFilters.filter(cal => !hiddenCalendars.includes(cal.id)).length;
  const toggleCalendar = (id: string) => setHiddenCalendars(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  const move = (direction: number) => setAnchor(view === 'month' ? shiftMonth(anchor, direction) : shiftDate(anchor, direction * (view === 'week' ? 7 : 1)));
  const today = dateKey(new Date());
  const visibleWeekEnd = view === 'week' && weekMode === 'workweek' && days.length >= 5 ? days[4] : to;
  const heading = view === 'day' ? parseDateKey(anchor).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : view === 'week' ? `${parseDateKey(from).toLocaleDateString(locale, { day: 'numeric', month: 'short' })} – ${parseDateKey(visibleWeekEnd).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}` : parseDateKey(anchor).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const birthdays = useMemo(() => birthdaysForMonth(birthdayProfiles, anchor, locale), [birthdayProfiles, anchor, locale]);
  const birthdayMonth = useMemo(() => parseDateKey(anchor).toLocaleDateString(locale, { month: 'long' }), [anchor, locale]);
  const weekRows = useMemo(() => {
    const weeksCount = Math.floor(days.length / 7);
    return Array.from({ length: weeksCount }, (_, idx) => {
      const weekDays = days.slice(idx * 7, idx * 7 + 7);
      const layout = buildMonthWeekLayout(filteredEvents, weekDays, 3);
      return { weekDays, layout };
    });
  }, [days, filteredEvents]);

  return <section className="task-workspace operational-panel company-agenda" aria-label={t('Agenda de la empresa')}>
    <div className="company-agenda-body">
    <div className="company-agenda-main">
    {!searching && <div className="agenda-toolbar">
      <div className="agenda-period-heading">
        <button type="button" className="workspace-button" onClick={() => setAnchor(today)}>{t('Hoy')}</button>
        <div className="agenda-period-arrows">
          <button type="button" className="workspace-icon agenda-period-arrow" aria-label={t('Periodo anterior')} onClick={() => move(-1)}><ChevronLeft size={20} /></button>
          <button type="button" className="workspace-icon agenda-period-arrow" aria-label={t('Periodo siguiente')} onClick={() => move(1)}><ChevronRight size={20} /></button>
        </div>
        <div ref={datePickerRef} className="agenda-popover-wrap">
          <button
            type="button"
            className={`agenda-period-trigger ${datePickerOpen ? 'is-open' : ''}`}
            aria-expanded={datePickerOpen}
            aria-controls="agenda-date-popover"
            aria-label={locale.startsWith('en') ? 'Pick a date' : 'Seleccionar fecha'}
            onClick={() => {
              setCalendarsOpen(false);
              setDatePickerOpen(value => !value);
            }}
          >
            <CalendarDays size={16} className="agenda-period-trigger-icon" aria-hidden="true" />
            <h2 className="agenda-month-title" aria-live="polite">{heading}</h2>
            <ChevronDown size={16} className="agenda-trigger-chevron" aria-hidden="true" />
          </button>
          {datePickerOpen && (
            <div id="agenda-date-popover" className="agenda-toolbar-popover agenda-date-popover">
              <AgendaMiniCalendar selected={anchor} locale={locale} onSelect={day => { setAnchor(day); setDatePickerOpen(false); }} />
            </div>
          )}
        </div>
      </div>
      <div className="agenda-date-controls">
        <div ref={calendarsRef} className="agenda-popover-wrap">
          <button
            type="button"
            className={`workspace-button agenda-calendars-trigger ${calendarsOpen ? 'is-open' : ''} ${hiddenCalendars.length > 0 ? 'has-filter' : ''}`}
            aria-expanded={calendarsOpen}
            aria-controls="agenda-calendars-popover"
            onClick={() => {
              setDatePickerOpen(false);
              setCalendarsOpen(value => !value);
            }}
          >
            <CalendarDays size={15} aria-hidden="true" />
            <span>{locale.startsWith('en') ? 'Calendars' : 'Calendarios'}</span>
            <span className="agenda-calendars-count">{visibleCalendarCount}/{calendarFilters.length}</span>
            <ChevronDown size={14} className="agenda-trigger-chevron" aria-hidden="true" />
          </button>
          {calendarsOpen && (
            <div id="agenda-calendars-popover" className="agenda-toolbar-popover agenda-calendars-popover">
              <PersonalCalendarColors
                key={user?.id || ''}
                calendars={calendarFilters}
                hidden={hiddenCalendars}
                onToggle={toggleCalendar}
                colors={personalColors.colors}
                loading={personalColors.loading}
                failed={personalColors.failed}
                onRetry={personalColors.reload}
                onSave={personalColors.save}
                locale={locale}
              />
            </div>
          )}
        </div>
        {canConnectGoogle && <button type="button" className="workspace-button" onClick={() => setGoogleOpen(true)}>{locale.startsWith('en') ? 'Sync calendar' : 'Sincronizar calendario'}<img className="google-calendar-sync-icon" src="/google-calendar.png" alt="" width={24} height={24} /></button>}
        {view === 'week' && (
          <div className="agenda-week-density-switch" role="group" aria-label={locale.startsWith('en') ? 'Days shown in week' : 'Días mostrados en semana'}>
            <button
              type="button"
              aria-pressed={weekMode === 'workweek'}
              className={`agenda-week-density-btn ${weekMode === 'workweek' ? 'is-active' : ''}`}
              onClick={() => setWeekMode('workweek')}
            >
              {locale.startsWith('en') ? 'M–F' : 'L–V'}
            </button>
            <button
              type="button"
              aria-pressed={weekMode === 'all'}
              className={`agenda-week-density-btn ${weekMode === 'all' ? 'is-active' : ''}`}
              onClick={() => setWeekMode('all')}
              title={weekendHasEvents && weekMode === 'workweek' ? (locale.startsWith('en') ? 'Weekend has events' : 'Hay eventos en fin de semana') : undefined}
            >
              {locale.startsWith('en') ? '7d' : '7d'}
              {weekendHasEvents && weekMode === 'workweek' && <span className="agenda-weekend-dot" aria-hidden="true" />}
            </button>
          </div>
        )}
        <div className="agenda-view-segmented" role="tablist" aria-label={t('Vista de agenda')}>
          {(['month', 'week', 'day'] as const).map(mode => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={view === mode}
              className={`agenda-view-segment ${view === mode ? 'is-active' : ''}`}
              onClick={() => setView(mode)}
            >
              {mode === 'month' ? t('Mes') : mode === 'week' ? t('Semana') : t('Día')}
            </button>
          ))}
        </div>
      </div>
    </div>}

    {!searching && <section className="company-birthdays" aria-labelledby="company-birthdays-title">
      <CakeSlice className="company-birthdays-icon" size={15} aria-hidden="true" />
      <h3 id="company-birthdays-title">{locale.startsWith('en') ? `Birthdays · ${birthdayMonth}` : `Cumpleaños · ${birthdayMonth}`}</h3>
      <div className="company-birthdays-list" role="list">
        {!birthdaysReady ? <span className="company-birthdays-empty">{locale.startsWith('en') ? 'Loading…' : 'Cargando…'}</span> : birthdays.length > 0 ? birthdays.map(birthday => <span className="company-birthday" role="listitem" key={birthday.id}><time dateTime={`--${birthday.date.slice(5)}`}>{birthday.day}</time><span>{birthday.name}</span></span>) : <span className="company-birthdays-empty">{locale.startsWith('en') ? 'None this month' : 'Ninguno este mes'}</span>}
      </div>
    </section>}

    {!searching && error ? <div role="alert" className="workspace-empty"><p>{t(error)}</p>{canConnectGoogle && error.includes('Vuelve a autorizar') && <button type="button" className="workspace-primary" onClick={() => setGoogleOpen(true)}>{locale.startsWith('en') ? 'Sync calendar' : 'Sincronizar calendario'}<img className="google-calendar-sync-icon" src="/google-calendar.png" alt="" width={24} height={24} /></button>}<button className="workspace-button" onClick={() => void load(true)}>{t('Reintentar')}</button></div> : null}
    {!searching && loading && <p className="company-sync-status" role="status" aria-live="polite">{locale.startsWith('en') ? 'Loading events…' : 'Cargando eventos…'}</p>}
    {!searching && !loading && syncingGoogle && <p className="company-sync-status" role="status" aria-live="polite">{locale.startsWith('en') ? 'Syncing Google Calendar…' : 'Sincronizando Google Calendar…'}</p>}
    {searching ? <AgendaSearchResults colors={personalColors.colors} client={searchClient} key={user?.id || ''} query={agendaSearchQuery.trim()} today={today} locale={locale} hiddenCalendars={hiddenCalendars} revision={searchRevision} onOpen={event => setDialog({ event, day: event.occurrence_date || event.fecha })} onClear={() => setAgendaSearchQuery('')} onDate={day => { setAgendaSearchQuery(''); setAnchor(day); setView('day'); }} /> : (view === 'week' || view === 'day') ? (
      <div className={`company-calendar-scroll is-week-grid ${view === 'day' ? 'is-day-grid' : ''}`}>
        <WeekCalendarView
          days={days}
          workweekOnly={view === 'week' && weekMode === 'workweek'}
          isDayView={view === 'day'}
          anchor={anchor}
          today={today}
          events={filteredEvents}
          personalColors={personalColors.colors}
          locale={locale}
          canCreate={canCreate}
          onOpenEvent={event => setDialog({ event, day: event.occurrence_date || event.fecha })}
          onCreateAt={(day, initialTime, initialAllDay) => setDialog({ event: null, day, initialTime, initialAllDay })}
          onSelectDay={day => { setAnchor(day); setView('day'); }}
        />
      </div>
    ) : (
      <div className="company-calendar-scroll" tabIndex={0} role="region" aria-label={t('Calendario de eventos')}>
        {!loading && !error && byDay.size === 0 && <p className="company-empty" role="status">{t('No hay eventos en este periodo.')}</p>}
        <div className="company-month-grid">
          <div className="company-month-weekday-header">
            {days.slice(0, 7).map((day) => (
              <div key={day} className="company-month-weekday-cell">
                {parseDateKey(day).toLocaleDateString(locale, { weekday: 'short' })}
              </div>
            ))}
          </div>

          {weekRows.map(({ weekDays, layout }) => (
            <div key={weekDays[0]} className="company-month-week">
              {/* Background day cells: grid lines, click-to-create and outside-month shading */}
              <div className="company-month-bg-row" aria-hidden="true">
                {weekDays.map(day => (
                  <div
                    key={day}
                    className={`company-month-bg-cell ${day.slice(0, 7) !== anchor.slice(0, 7) ? 'is-outside-month' : ''} ${day === today ? 'is-today' : ''} ${canCreate ? 'is-clickable' : ''}`}
                    onClick={() => { if (canCreate) setDialog({ event: null, day }); }}
                  />
                ))}
              </div>

              {/* Day headings row: date number and add button */}
              <div className="company-month-headings-row">
                {weekDays.map(day => (
                  <div key={day} className="company-month-day-header">
                    <button
                      type="button"
                      className={`agenda-month-date ${day.slice(0, 7) !== anchor.slice(0, 7) ? 'is-outside-month' : ''} ${day === today ? 'is-today' : ''}`}
                      aria-label={parseDateKey(day).toLocaleDateString(locale, { dateStyle: 'full' })}
                      aria-current={day === today ? 'date' : undefined}
                      onClick={() => { setAnchor(day); setView('day'); }}
                    >
                      {parseDateKey(day).getDate()}
                    </button>
                    {canCreate && (
                      <button
                        type="button"
                        className="workspace-icon company-add"
                        aria-label={t('Crear evento para el {date}', { date: parseDateKey(day).toLocaleDateString(locale) })}
                        onClick={() => setDialog({ event: null, day })}
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Multi-day spanning events and single-day event bars */}
              <div
                className="company-month-events-grid"
                style={{
                  gridTemplateRows: layout.visibleRowsCount > 0 ? `repeat(${layout.visibleRowsCount}, 24px)` : '0px',
                }}
              >
                {layout.visibleSegments.map(seg => {
                  const style = calendarAppearance(seg.event, personalColors.colors[seg.event.google?.calendarId || 'local']) || { backgroundColor: '#f78c26', color: '#ffffff' };
                  const title = seg.event.google?.availabilityOnly ? (locale.startsWith('en') ? 'Busy' : 'Ocupado') : seg.event.titulo;
                  const isRecurring = seg.event.repeticion !== 'ninguna' || Boolean(seg.event.google?.recurring);
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      className={`company-month-bar ${seg.continuesBefore ? 'is-cont-left' : ''} ${seg.continuesAfter ? 'is-cont-right' : ''}`}
                      style={{
                        gridColumn: `${seg.startCol + 1} / span ${seg.span}`,
                        gridRow: seg.row + 1,
                        backgroundColor: style.backgroundColor,
                        color: style.color,
                      }}
                      title={`${title}${seg.timePrefix ? ` · ${seg.timePrefix}` : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDialog({ event: seg.event, day: seg.event.occurrence_date || seg.event.fecha });
                      }}
                    >
                      {isRecurring ? (
                        <Repeat2 size={12} className="company-month-bar-icon" role="img" aria-label={t('Se repite')} />
                      ) : (
                        <CalendarDays size={12} className="company-month-bar-icon" aria-hidden="true" />
                      )}
                      {seg.timePrefix && <span className="company-month-bar-time">{seg.timePrefix}</span>}
                      <span className="company-month-bar-title">{title}</span>
                    </button>
                  );
                })}
              </div>

              {/* Day overflow buttons row (Ver X más) */}
              {layout.hasOverflow && (
                <div className="company-month-overflow-row">
                  {weekDays.map((day, col) => {
                    const count = layout.overflowByCol[col];
                    if (!count) return <div key={day} className="company-month-overflow-cell" />;
                    return (
                      <div key={day} className="company-month-overflow-cell">
                        <button
                          type="button"
                          className="company-more"
                          onClick={() => { setAnchor(day); setView('day'); }}
                        >
                          {t('Ver {count} más', { count })}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    )}
    </div>
    </div>
    {dialog && dialog.event && dialog.mode !== 'edit' ? (
      <EventSummaryCard
        key={`summary:${dialog.event.id}:${dialog.day}`}
        event={dialog.event}
        day={dialog.day}
        personalColor={personalColors.colors[dialog.event.google?.calendarId || 'local']}
        canManageCompany={canManageCompany}
        onClose={() => setDialog(null)}
        onEdit={() => setDialog(current => (current ? { ...current, mode: 'edit' } : null))}
        onDeleted={() => { setDialog(null); setSearchRevision(value => value + 1); void load(true); }}
      />
    ) : dialog ? (
      <EventDialog
        key={dialog.event?.id || `${dialog.day}:${dialog.initialTime || ''}:${dialog.initialAllDay ? 'all' : ''}`}
        event={dialog.event}
        day={dialog.day}
        initialTime={dialog.initialTime}
        initialAllDay={dialog.initialAllDay}
        canManageCompany={canManageCompany}
        availableCalendars={calendars}
        onClose={() => setDialog(null)}
        onSaved={() => { setDialog(null); setSearchRevision(value => value + 1); void load(true); }}
      />
    ) : null}
    {googleOpen && canConnectGoogle && <GoogleCalendarDialog key={user!.id} onClose={() => { setGoogleOpen(false); setSearchRevision(value => value + 1); void load(true); }} />}
  </section>;
}
