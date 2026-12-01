import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Maximize2,
  Minimize2,
  Plus,
  Repeat2,
  X,
} from 'lucide-react';
import type { CompanyEvent } from '../../types/agenda';
import { parseDateKey } from '../../lib/taskDates';
import { calendarAppearance, eventSchedule } from '../../lib/agendaPresentation';
import {
  buildAllDayLayout,
  buildTimedDayLayout,
  DEFAULT_MAX_ALLDAY_ROWS,
  DEFAULT_MAX_TIMED_LANES,
  FOCUSED_MAX_TIMED_LANES,
  formatCompactTimeRange,
  formatHourAxisLabel,
  formatMinutesToTime,
  getActiveWeekHours,
  getGmtOffsetLabel,
  minutesToGridOffsetPx,
  WEEK_HOUR_HEIGHT,
  type TimedEventBlock,
  type TimedOverflowCluster,
} from '../../lib/weekCalendarLayout';

interface WeekCalendarViewProps {
  days: string[];
  workweekOnly: boolean;
  isDayView?: boolean;
  anchor: string;
  today: string;
  events: CompanyEvent[];
  personalColors: Record<string, string>;
  locale: string;
  canCreate: boolean;
  onOpenEvent: (event: CompanyEvent) => void;
  onCreateAt: (day: string, time?: string, allDay?: boolean) => void;
  onSelectDay: (day: string) => void;
}

const DEFAULT_LOCAL_STYLE = { backgroundColor: '#343e48', color: '#FFFFFF' };

function resolveEventStyle(event: CompanyEvent, personalColors: Record<string, string>) {
  return calendarAppearance(event, personalColors[event.google?.calendarId || 'local']) || DEFAULT_LOCAL_STYLE;
}

function displayTitle(event: CompanyEvent, en: boolean): string {
  return event.google?.availabilityOnly ? (en ? 'Busy' : 'Ocupado') : event.titulo;
}

function getNowMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function WeekCalendarView({
  days,
  workweekOnly,
  isDayView = false,
  anchor,
  today,
  events,
  personalColors,
  locale,
  canCreate,
  onOpenEvent,
  onCreateAt,
  onSelectDay,
}: WeekCalendarViewProps) {
  const en = locale.startsWith('en');
  const visibleDays = useMemo(() => (workweekOnly && !isDayView ? days.slice(0, 5) : days), [days, workweekOnly, isDayView]);
  const [allDayExpanded, setAllDayExpanded] = useState(false);
  const [focusedDay, setFocusedDay] = useState<string | null>(null);
  const [activeOverflow, setActiveOverflow] = useState<TimedOverflowCluster | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number>(getNowMinutes);

  const scrollRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const anchorToken = useMemo(() => `--week-overlap-${popoverId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [popoverId]);

  const gmtLabel = useMemo(() => getGmtOffsetLabel(), []);

  // Derive active focused day and overflow popover cleanly from visibleDays without effect cascading.
  const effectiveFocusedDay = !isDayView && focusedDay && visibleDays.includes(focusedDay) ? focusedDay : null;
  const effectiveOverflow = activeOverflow && visibleDays.includes(activeOverflow.day) ? activeOverflow : null;

  // Keep current-time line synced every minute.
  useEffect(() => {
    const timer = setInterval(() => setNowMinutes(getNowMinutes()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // Sync native Popover visibility with effectiveOverflow state.
  useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const handleToggle = (ev: Event) => {
      const toggleEv = ev as ToggleEvent;
      if (toggleEv.newState === 'closed') {
        setActiveOverflow(null);
      }
    };
    el.addEventListener('toggle', handleToggle);
    return () => el.removeEventListener('toggle', handleToggle);
  }, []);

  useEffect(() => {
    const el = popoverRef.current;
    if (!el || typeof el.showPopover !== 'function') return;
    if (effectiveOverflow) {
      try {
        if (!el.matches(':popover-open')) el.showPopover();
      } catch {
        // Already open or detached.
      }
    } else {
      try {
        if (el.matches(':popover-open')) el.hidePopover();
      } catch {
        // Already closed.
      }
    }
  }, [effectiveOverflow]);

  // Allow Escape to clear focused day when no popover is open.
  useEffect(() => {
    if (!effectiveFocusedDay) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !effectiveOverflow) {
        setFocusedDay(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [effectiveFocusedDay, effectiveOverflow]);

  // Smoothly scroll the focused day column into view if it expands beyond the viewport.
  useEffect(() => {
    if (!effectiveFocusedDay || isDayView) return;
    const colEl = scrollRef.current?.querySelector<HTMLElement>(`.week-cal-col[data-day="${effectiveFocusedDay}"]`);
    if (colEl) {
      colEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [effectiveFocusedDay, isDayView]);

  const allDayLayout = useMemo(
    () => buildAllDayLayout(events, visibleDays, DEFAULT_MAX_ALLDAY_ROWS),
    [events, visibleDays],
  );

  const timedLayouts = useMemo(
    () =>
      visibleDays.map(day =>
        buildTimedDayLayout(
          events,
          day,
          isDayView ? Infinity : effectiveFocusedDay === day ? FOCUSED_MAX_TIMED_LANES : DEFAULT_MAX_TIMED_LANES,
        ),
      ),
    [events, visibleDays, isDayView, effectiveFocusedDay],
  );

  const displayedHours = useMemo(() => getActiveWeekHours(timedLayouts), [timedLayouts]);
  const hourIndexMap = useMemo(
    () => new Map(displayedHours.map((hour, index) => [hour, index])),
    [displayedHours],
  );
  const nowOffsetPx = useMemo(
    () => minutesToGridOffsetPx(nowMinutes, hourIndexMap, WEEK_HOUR_HEIGHT),
    [nowMinutes, hourIndexMap],
  );

  // Maximum number of concurrent timed lanes required in the focused day (for proportional expansion).
  const focusedDayMaxLanes = useMemo(() => {
    if (!effectiveFocusedDay || isDayView) return 1;
    const dayIdx = visibleDays.indexOf(effectiveFocusedDay);
    if (dayIdx === -1) return 1;
    const layout = timedLayouts[dayIdx];
    if (!layout || layout.visible.length === 0) return 1;
    let maxLanes = 1;
    for (const block of layout.visible) {
      if (block.totalLanes > maxLanes) {
        maxLanes = block.totalLanes;
      }
    }
    return maxLanes;
  }, [effectiveFocusedDay, isDayView, visibleDays, timedLayouts]);

  const gridColsTemplate = useMemo(() => {
    if (isDayView) {
      return 'minmax(0, 1fr)';
    }
    if (!effectiveFocusedDay) {
      return `repeat(${visibleDays.length}, minmax(0, 1fr))`;
    }
    // Expand the focused day as much as needed to comfortably display all concurrent lanes.
    const laneComfortWidthPx = 110;
    const focusedMinPx = Math.max(260, focusedDayMaxLanes * laneComfortWidthPx);
    const focusedFr = Math.max(2.4, focusedDayMaxLanes * 1.05);

    return visibleDays
      .map(day =>
        day === effectiveFocusedDay
          ? `minmax(${focusedMinPx}px, ${focusedFr.toFixed(2)}fr)`
          : 'minmax(76px, 0.65fr)',
      )
      .join(' ');
  }, [isDayView, visibleDays, effectiveFocusedDay, focusedDayMaxLanes]);

  const visibleAllDaySegments = useMemo(
    () => (allDayExpanded ? allDayLayout.segments : allDayLayout.segments.filter(seg => seg.row < DEFAULT_MAX_ALLDAY_ROWS)),
    [allDayExpanded, allDayLayout.segments],
  );

  const displayedAllDayRows = allDayExpanded
    ? Math.max(1, allDayLayout.totalRows)
    : Math.max(1, Math.min(allDayLayout.totalRows, DEFAULT_MAX_ALLDAY_ROWS));

  const openOverflowPopover = (cluster: TimedOverflowCluster) => {
    setActiveOverflow(current => (current?.id === cluster.id ? null : cluster));
  };

  const closeOverflowPopover = () => {
    const el = popoverRef.current;
    if (el && typeof el.hidePopover === 'function') {
      try {
        if (el.matches(':popover-open')) el.hidePopover();
      } catch {
        // ignore
      }
    }
    setActiveOverflow(null);
  };

  const toggleFocusDay = (targetDay: string) => {
    setFocusedDay(prev => (prev === targetDay ? null : targetDay));
  };

  const handleSlotClick = (day: string, hour: number, ev: MouseEvent<HTMLButtonElement>) => {
    if (!canCreate) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const isSecondHalf = ev.clientY - rect.top >= rect.height / 2;
    const time = formatMinutesToTime(hour * 60 + (isSecondHalf ? 30 : 0));
    onCreateAt(day, time, false);
  };

  const renderTimedCard = (block: TimedEventBlock) => {
    const topPx = minutesToGridOffsetPx(block.startMin, hourIndexMap, WEEK_HOUR_HEIGHT);
    if (topPx === null) return null;
    const style = resolveEventStyle(block.event, personalColors);
    const title = displayTitle(block.event, en);
    const durationMin = block.visualEndMin - block.startMin;
    const heightPx = Math.max(24, (durationMin / 60) * WEEK_HOUR_HEIGHT - 2);
    const isCompact = heightPx < 38;
    const showLocation = heightPx >= 66 && Boolean(block.event.ubicacion);
    const timeLabel = formatCompactTimeRange(block.startMin, block.endMin, locale);
    const isRecurring = block.event.repeticion !== 'ninguna' || Boolean(block.event.google?.recurring);
    const fullAria = `${title}, ${eventSchedule(block.event, locale)}${block.event.ubicacion ? `, ${block.event.ubicacion}` : ''}`;

    return (
      <button
        key={block.key}
        type="button"
        className={`week-timed-event ${isCompact ? 'is-compact' : ''} ${block.continuesBefore ? 'is-cont-top' : ''} ${block.continuesAfter ? 'is-cont-bottom' : ''}`}
        style={{
          top: `${topPx}px`,
          height: `${heightPx}px`,
          left: `calc(${block.leftPct}% + 2px)`,
          width: `calc(${block.widthPct}% - 4px)`,
          backgroundColor: style.backgroundColor,
          color: style.color,
        }}
        title={`${title}\n${eventSchedule(block.event, locale)}${block.event.ubicacion ? `\n${block.event.ubicacion}` : ''}`}
        aria-label={fullAria}
        onClick={(ev) => {
          ev.stopPropagation();
          onOpenEvent(block.event);
        }}
      >
        <span className="week-timed-event-header">
          {isRecurring && <Repeat2 size={11} className="week-timed-event-icon" aria-hidden="true" />}
          <span className="week-timed-event-title">{title}</span>
          {isCompact && <span className="week-timed-event-inline-time">{formatMinutesToTime(block.startMin)}</span>}
        </span>
        {!isCompact && <span className="week-timed-event-time">{timeLabel}</span>}
        {showLocation && (
          <span className="week-timed-event-loc">
            <MapPin size={10} aria-hidden="true" />
            <span>{block.event.ubicacion}</span>
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      className={`week-cal ${isDayView ? 'is-day-view' : ''} ${workweekOnly && !isDayView ? 'is-workweek' : ''} ${effectiveFocusedDay ? 'has-focused-day' : ''}`}
      style={{ '--week-cols': gridColsTemplate } as CSSProperties}
    >
      <div
        ref={scrollRef}
        className="week-cal-scroll"
        tabIndex={0}
        role="region"
        aria-label={isDayView ? (en ? 'Daily calendar grid' : 'Calendario diario') : (en ? 'Weekly calendar grid' : 'Calendario semanal')}
      >
        <div className="week-cal-canvas">
          {/* Unified sticky top: Day Headers + All-Day Multi-Day Strip */}
          <div className="week-cal-sticky-top">
            <div className="week-cal-header-row">
              <div className="week-cal-gutter week-cal-tz-cell">
                {effectiveFocusedDay ? (
                  <button
                    type="button"
                    className="week-cal-reset-focus"
                    onClick={() => setFocusedDay(null)}
                    title={en ? 'Reset equal column widths' : 'Restaurar columnas iguales'}
                  >
                    <Minimize2 size={12} aria-hidden="true" />
                    <span>{en ? 'All' : 'Todos'}</span>
                  </button>
                ) : (
                  <span className="week-cal-tz">{gmtLabel}</span>
                )}
              </div>

              <div className="week-cal-days-header">
                {visibleDays.map(day => {
                  const date = parseDateKey(day);
                  const weekday = date.toLocaleDateString(locale, { weekday: 'short' }).replace(/\.$/, '');
                  const dayNum = date.getDate();
                  const isToday = day === today;
                  const isSelected = day === anchor && !isToday;
                  const isWeekend = date.getDay() === 0 || date.getDay() === 6;
                  const isFocused = effectiveFocusedDay === day;

                  return (
                    <div
                      key={day}
                      className={`week-cal-day-head ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''} ${isWeekend ? 'is-weekend' : ''} ${isFocused ? 'is-focused' : ''}`}
                    >
                      <div className="week-cal-day-badge">
                        <span className="week-cal-weekday">{weekday}</span>
                        <button
                          type="button"
                          className="week-cal-day-num"
                          aria-label={date.toLocaleDateString(locale, { dateStyle: 'full' })}
                          aria-current={isToday ? 'date' : undefined}
                          onClick={() => onSelectDay(day)}
                        >
                          {dayNum}
                        </button>
                      </div>

                      {!isDayView && (
                        <button
                          type="button"
                          className={`week-cal-expand-btn ${isFocused ? 'is-focused' : ''}`}
                          aria-pressed={isFocused}
                          aria-label={
                            isFocused
                              ? (en ? 'Restore equal column widths' : 'Restaurar ancho de columnas')
                              : (en ? 'Expand day column' : 'Ampliar columna de este día')
                          }
                          title={
                            isFocused
                              ? (en ? 'Restore equal column widths' : 'Restaurar ancho de columnas')
                              : (en ? 'Expand day column' : 'Ampliar columna de este día')
                          }
                          onClick={() => toggleFocusDay(day)}
                        >
                          {isFocused ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* All-Day / Multi-Day Strip */}
            <div className={`week-cal-allday-row ${allDayExpanded ? 'is-expanded' : ''}`}>
              <div className="week-cal-gutter week-cal-allday-gutter">
                {allDayLayout.totalRows > DEFAULT_MAX_ALLDAY_ROWS ? (
                  <button
                    type="button"
                    className="week-cal-allday-toggle"
                    aria-expanded={allDayExpanded}
                    aria-label={
                      allDayExpanded
                        ? (en ? 'Collapse all-day events' : 'Contraer eventos de todo el día')
                        : (en ? `Show ${allDayLayout.totalHidden} more all-day events` : `Ver ${allDayLayout.totalHidden} eventos más de todo el día`)
                    }
                    onClick={() => setAllDayExpanded(value => !value)}
                  >
                    {allDayExpanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                    {!allDayExpanded && <span>+{allDayLayout.totalHidden}</span>}
                  </button>
                ) : (
                  <span className="week-cal-allday-label">{en ? 'All day' : 'Todo el día'}</span>
                )}
              </div>

              <div className="week-cal-allday-content">
                <div className="week-cal-allday-stage">
                  {/* Background column cells for click-to-create and vertical dividers */}
                  <div className="week-cal-allday-bg" aria-hidden="true">
                    {visibleDays.map(day => {
                      const d = parseDateKey(day);
                      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                      return (
                        <div
                          key={day}
                          className={`week-cal-allday-bg-cell ${day === today ? 'is-today' : ''} ${isWeekend ? 'is-weekend' : ''} ${canCreate ? 'is-clickable' : ''}`}
                          onClick={() => {
                            if (canCreate) onCreateAt(day, undefined, true);
                          }}
                        />
                      );
                    })}
                  </div>

                  {/* Spanning all-day & multi-day bars */}
                  <div
                    className="week-cal-allday-bars"
                    style={{
                      gridTemplateRows: `repeat(${displayedAllDayRows}, 24px)`,
                    }}
                  >
                    {visibleAllDaySegments.map(seg => {
                      const style = resolveEventStyle(seg.event, personalColors);
                      const title = displayTitle(seg.event, en);
                      const isRecurring = seg.event.repeticion !== 'ninguna' || Boolean(seg.event.google?.recurring);
                      return (
                        <button
                          key={seg.key}
                          type="button"
                          className={`week-allday-bar ${seg.continuesBefore ? 'is-cont-left' : ''} ${seg.continuesAfter ? 'is-cont-right' : ''}`}
                          style={{
                            gridColumn: `${seg.startCol + 1} / span ${seg.span}`,
                            gridRow: seg.row + 1,
                            backgroundColor: style.backgroundColor,
                            color: style.color,
                          }}
                          title={`${title}${seg.timePrefix ? ` · ${seg.timePrefix}` : ''}`}
                          onClick={() => onOpenEvent(seg.event)}
                        >
                          {isRecurring && <Repeat2 size={11} className="week-allday-icon" aria-hidden="true" />}
                          {seg.timePrefix && <span className="week-allday-time">{seg.timePrefix}</span>}
                          <span className="week-allday-title">{title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Timed Grid (only hours with events) */}
          {displayedHours.length === 0 ? (
            <div className="week-cal-empty-hours" role="status">
              <Clock size={18} aria-hidden="true" />
              <span>
                {isDayView
                  ? (en ? 'No timed events on this day.' : 'No hay eventos con horario en este día.')
                  : (en ? 'No timed events this week.' : 'No hay eventos con horario en esta semana.')}
              </span>
              {canCreate && (
                <div className="week-cal-empty-hours-actions">
                  <button
                    type="button"
                    className="week-cal-hours-create-btn"
                    onClick={() => onCreateAt(visibleDays[0], '09:00', false)}
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>{en ? 'New event' : 'Nuevo evento'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="week-cal-body" style={{ height: `${displayedHours.length * WEEK_HOUR_HEIGHT}px` }}>
                {/* Time Axis Gutter */}
                <div className="week-cal-gutter week-cal-time-axis" aria-hidden="true">
                  {displayedHours.map((hour, rowIndex) => {
                    const isGapBefore = rowIndex > 0 && hour !== displayedHours[rowIndex - 1] + 1;
                    const seatInside = rowIndex === 0 || isGapBefore;
                    return (
                      <div
                        key={hour}
                        className={`week-cal-hour-label-cell ${isGapBefore ? 'is-hour-gap' : ''} ${seatInside ? 'is-seated' : ''}`}
                        style={{ height: `${WEEK_HOUR_HEIGHT}px` }}
                      >
                        {(hour > 0 || rowIndex === 0) && <span>{formatHourAxisLabel(hour, locale)}</span>}
                      </div>
                    );
                  })}
                </div>

                {/* Day Columns */}
                <div className="week-cal-columns">
                  {visibleDays.map((day, idx) => {
                    const date = parseDateKey(day);
                    const isToday = day === today;
                    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
                    const isFocused = effectiveFocusedDay === day;
                    const layout = timedLayouts[idx];

                    return (
                      <div
                        key={day}
                        data-day={day}
                        className={`week-cal-col ${isToday ? 'is-today' : ''} ${isWeekend ? 'is-weekend' : ''} ${isFocused ? 'is-focused' : ''}`}
                      >
                        {/* Hourly Interactive Grid Slots */}
                        <div className="week-cal-hour-slots">
                          {displayedHours.map((hour, rowIndex) => {
                            const isGapBefore = rowIndex > 0 && hour !== displayedHours[rowIndex - 1] + 1;
                            return canCreate ? (
                              <button
                                key={hour}
                                type="button"
                                className={`week-cal-hour-slot ${isGapBefore ? 'is-hour-gap' : ''}`}
                                style={{ height: `${WEEK_HOUR_HEIGHT}px` }}
                                aria-label={
                                  en
                                    ? `Create event on ${date.toLocaleDateString(locale)} at ${formatHourAxisLabel(hour, locale)}`
                                    : `Crear evento el ${date.toLocaleDateString(locale)} a las ${formatHourAxisLabel(hour, locale)}`
                                }
                                onClick={ev => handleSlotClick(day, hour, ev)}
                              />
                            ) : (
                              <div
                                key={hour}
                                className={`week-cal-hour-slot is-readonly ${isGapBefore ? 'is-hour-gap' : ''}`}
                                style={{ height: `${WEEK_HOUR_HEIGHT}px` }}
                              />
                            );
                          })}
                        </div>

                        {/* Current-Time Indicator */}
                        {isToday && nowOffsetPx !== null && (
                          <div
                            className="week-cal-now-line"
                            style={{ top: `${nowOffsetPx}px` }}
                            aria-hidden="true"
                          />
                        )}

                        {/* Timed Events & Smart Overlap Overflow Pills */}
                        <div className="week-cal-events-layer">
                          {layout.visible.map(renderTimedCard)}

                          {layout.overflows.map(cluster => {
                            const topPx = minutesToGridOffsetPx(cluster.startMin, hourIndexMap, WEEK_HOUR_HEIGHT);
                            if (topPx === null) return null;
                            const heightPx = Math.max(
                              34,
                              ((cluster.endMin - cluster.startMin) / 60) * WEEK_HOUR_HEIGHT - 2,
                            );
                            const isOpen = effectiveOverflow?.id === cluster.id;
                            const dotColors = cluster.hiddenEvents
                              .slice(0, 4)
                              .map(item => resolveEventStyle(item.event, personalColors).backgroundColor);

                            return (
                              <button
                                key={cluster.id}
                                type="button"
                                className={`week-overlap-pill ${isOpen ? 'is-open' : ''}`}
                                aria-expanded={isOpen}
                                aria-controls={popoverId}
                                aria-label={
                                  en
                                    ? `Show ${cluster.hiddenEvents.length} more ${cluster.hiddenEvents.length === 1 ? 'event' : 'events'} (${formatCompactTimeRange(cluster.startMin, cluster.endMin, locale)})`
                                    : `Ver ${cluster.hiddenEvents.length} ${cluster.hiddenEvents.length === 1 ? 'evento más' : 'eventos más'} en este horario (${formatCompactTimeRange(cluster.startMin, cluster.endMin, locale)})`
                                }
                                style={{
                                  top: `${topPx}px`,
                                  height: `${heightPx}px`,
                                  left: `calc(${cluster.leftPct}% + 2px)`,
                                  width: `calc(${cluster.widthPct}% - 4px)`,
                                  ...(isOpen ? { anchorName: anchorToken } : {}),
                                } as CSSProperties}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  openOverflowPopover(cluster);
                                }}
                              >
                                <span className="week-overlap-pill-count">+{cluster.hiddenEvents.length}</span>
                                {heightPx >= 46 && (
                                  <span className="week-overlap-pill-dots" aria-hidden="true">
                                    {dotColors.map((color, dotIdx) => (
                                      <span key={dotIdx} style={{ backgroundColor: color }} />
                                    ))}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
          )}
        </div>
      </div>

      {/* Native Popover for Overlapping Events Cluster */}
      <div
        id={popoverId}
        ref={popoverRef}
        popover="auto"
        className="week-overlap-popover"
        style={{ positionAnchor: anchorToken } as CSSProperties}
        aria-label={en ? 'Overlapping events' : 'Eventos en el mismo horario'}
      >
        {effectiveOverflow && (
          <>
            <header className="week-overlap-popover-header">
              <div className="week-overlap-popover-title-wrap">
                <h4>
                  {parseDateKey(effectiveOverflow.day).toLocaleDateString(locale, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </h4>
                <span className="week-overlap-popover-range">
                  <Clock size={12} aria-hidden="true" />
                  {formatCompactTimeRange(effectiveOverflow.startMin, effectiveOverflow.endMin, locale)}
                  {' · '}
                  {en
                    ? `${effectiveOverflow.hiddenEvents.length} more ${effectiveOverflow.hiddenEvents.length === 1 ? 'event' : 'events'}`
                    : `${effectiveOverflow.hiddenEvents.length} ${effectiveOverflow.hiddenEvents.length === 1 ? 'evento más' : 'eventos más'}`}
                </span>
              </div>
              <div className="week-overlap-popover-head-actions">
                {!isDayView && effectiveFocusedDay !== effectiveOverflow.day && (
                  <button
                    type="button"
                    className="week-overlap-expand-btn"
                    title={en ? 'Expand this day column' : 'Ampliar la columna de este día'}
                    onClick={() => {
                      const targetDay = effectiveOverflow.day;
                      closeOverflowPopover();
                      setFocusedDay(targetDay);
                    }}
                  >
                    <Maximize2 size={13} aria-hidden="true" />
                    <span>{en ? 'Expand' : 'Ampliar'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="week-overlap-close-btn"
                  aria-label={en ? 'Close' : 'Cerrar'}
                  onClick={closeOverflowPopover}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </header>

            <ul className="week-overlap-popover-list">
              {effectiveOverflow.hiddenEvents.map(block => {
                const style = resolveEventStyle(block.event, personalColors);
                const title = displayTitle(block.event, en);
                const isRecurring = block.event.repeticion !== 'ninguna' || Boolean(block.event.google?.recurring);

                return (
                  <li key={block.key}>
                    <button
                      type="button"
                      className="week-overlap-item"
                      onClick={() => {
                        closeOverflowPopover();
                        onOpenEvent(block.event);
                      }}
                    >
                      <span
                        className="week-overlap-item-bar"
                        style={{ backgroundColor: style.backgroundColor }}
                        aria-hidden="true"
                      />
                      <span className="week-overlap-item-body">
                        <span className="week-overlap-item-title">
                          {isRecurring && <Repeat2 size={12} aria-hidden="true" />}
                          <span>{title}</span>
                        </span>
                        <span className="week-overlap-item-meta">
                          {eventSchedule(block.event, locale)}
                          {block.event.ubicacion ? ` · ${block.event.ubicacion}` : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
