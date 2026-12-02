import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { HistoryTimelineEvent, HistoryStop, HistoryMovement } from '../../lib/locationHistoryAnalytics';
import { formatTimeOfDay, formatDurationMs } from '../../lib/locationHistoryAnalytics';
import {
  AlertTriangle,
  Battery,
  Building2,
  Car,
  Clock3,
  Footprints,
  Home,
  MapPin,
  Store,
} from 'lucide-react';

interface LocationTimelineProps {
  events: HistoryTimelineEvent[];
  selectedEventId: string | null;
  onSelectEvent: (event: HistoryTimelineEvent) => void;
  isLoadingPlaces?: boolean;
}

export const LocationTimeline: React.FC<LocationTimelineProps> = ({
  events,
  selectedEventId,
  onSelectEvent,
  isLoadingPlaces,
}) => {
  const { t } = useLanguage();

  if (!events.length) {
    return (
      <div className="location-history-empty">
        <div><Clock3 size={22} aria-hidden="true" /></div>
        <strong>{t('Sin actividad registrada')}</strong>
        <p>{t('No se detectaron movimientos o paradas para este técnico en la fecha seleccionada.')}</p>
      </div>
    );
  }

  const stopLabel = (stop: HistoryStop) => {
    if (stop.isProlonged) return { icon: AlertTriangle, text: t('Parada prolongada'), tone: 'warning' };
    if (stop.placeCategory === 'villa') return { icon: Home, text: t('Villa asignada'), tone: 'villa' };
    if (stop.placeCategory === 'office') return { icon: Building2, text: t('Base de operaciones'), tone: 'office' };
    if (stop.placeCategory === 'commercial') return { icon: Store, text: t('Comercio o plaza'), tone: 'commercial' };
    return { icon: MapPin, text: t('Parada'), tone: 'regular' };
  };

  const firstStart = events[0].startTime;
  const lastEnd = events[events.length - 1].endTime;
  const totalDaySpan = Math.max(1, lastEnd - firstStart);

  return (
    <div className="location-timeline">
      {isLoadingPlaces && (
        <div className="location-timeline-resolving" role="status">
          <span aria-hidden="true" />
          {t('Identificando lugares de las paradas...')}
        </div>
      )}

      <div className="location-timeline-daybar-wrap" aria-label={t('Resumen visual del día')}>
        <div className="location-timeline-daybar">
          {events.map((ev) => {
            const pct = Math.max(2, ((ev.endTime - ev.startTime) / totalDaySpan) * 100);
            const isMove = ev.type === 'movement';
            const isProlonged = ev.type === 'stop' && (ev as HistoryStop).isProlonged;
            const title = isMove
              ? `${formatTimeOfDay(ev.startTime)}–${formatTimeOfDay(ev.endTime)} · ${t('Traslado')} (${formatDurationMs(ev.durationMs)})`
              : `${formatTimeOfDay(ev.startTime)}–${formatTimeOfDay(ev.endTime)} · ${(ev as HistoryStop).placeName || t('Parada')} (${formatDurationMs(ev.durationMs)})`;
            return (
              <button
                key={`bar-${ev.id}`}
                type="button"
                title={title}
                onClick={() => onSelectEvent(ev)}
                style={{ width: `${pct}%` }}
                className={`location-timeline-daybar-seg ${isMove ? 'is-move' : isProlonged ? 'is-prolonged' : 'is-stop'} ${selectedEventId === ev.id ? 'is-selected' : ''}`}
              />
            );
          })}
        </div>
        <div className="location-timeline-daybar-times">
          <span>{formatTimeOfDay(firstStart)}</span>
          <span>{formatTimeOfDay(lastEnd)}</span>
        </div>
      </div>

      <ol>
        {events.map((event, index) => {
          const selected = selectedEventId === event.id;
          const isLast = index === events.length - 1;

          if (event.type === 'movement') {
            const movement = event as HistoryMovement;
            const isDriving = movement.avgSpeedKmH >= 12 || movement.maxSpeedKmH >= 15;
            const MoveIcon = isDriving ? Car : Footprints;
            return (
              <li key={movement.id} className="location-timeline-item is-movement">
                <span className="location-timeline-rail" aria-hidden="true">
                  <span><MoveIcon size={14} /></span>
                  {!isLast && <i />}
                </span>
                <button type="button" aria-pressed={selected} onClick={() => onSelectEvent(movement)}>
                  <span className="location-timeline-event-heading">
                    <strong>{isDriving ? t('En vehículo') : t('Caminando')}</strong>
                    <b className="location-timeline-duration-pill is-move">{formatDurationMs(movement.durationMs)}</b>
                  </span>
                  <span className="location-timeline-time">
                    {formatTimeOfDay(movement.startTime)} – {formatTimeOfDay(movement.endTime)} · {(movement.distanceMeters / 1000).toFixed(1)} km · {movement.avgSpeedKmH} km/h
                  </span>
                </button>
              </li>
            );
          }

          const stop = event as HistoryStop;
          const label = stopLabel(stop);
          const LabelIcon = label.icon;
          return (
            <li key={stop.id} className={`location-timeline-item is-stop ${stop.isProlonged ? 'is-prolonged' : ''}`}>
              <span className="location-timeline-rail" aria-hidden="true">
                <span><LabelIcon size={14} /></span>
                {!isLast && <i />}
              </span>
              <button type="button" aria-pressed={selected} onClick={() => onSelectEvent(stop)}>
                <span className="location-timeline-event-heading">
                  <span className={`location-timeline-label is-${label.tone}`}>{label.text}</span>
                  <b className="location-timeline-duration-pill">{formatDurationMs(stop.durationMs)}</b>
                </span>
                <strong className="location-timeline-place">{stop.placeName || t('Ubicación aproximada')}</strong>
                {stop.address && stop.address !== stop.placeName && <span className="location-timeline-address">{stop.address}</span>}
                <span className="location-timeline-meta">
                  <span>{formatTimeOfDay(stop.startTime)} – {formatTimeOfDay(stop.endTime)}</span>
                  {stop.batteryStart !== null && (
                    <span><Battery size={12} />{stop.batteryStart}%{stop.batteryEnd !== null && stop.batteryEnd !== stop.batteryStart ? ` → ${stop.batteryEnd}%` : ''}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
