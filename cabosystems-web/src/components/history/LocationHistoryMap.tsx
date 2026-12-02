import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, MapPinned, Navigation, Pause, Play, RefreshCw, Route, ZoomIn, ZoomOut } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { loadGoogleMaps } from '../../lib/googleMapsLoader';
import type { HistoryTimelineEvent, HistoryStop, HistoryMovement, TimedHistoryPoint } from '../../lib/locationHistoryAnalytics';
import { formatTimeOfDay, formatDurationMs } from '../../lib/locationHistoryAnalytics';
import {
  computeAdaptivePlaybackProgress,
  interpolateAlongTimedPath,
  snapPathToRoads,
  snapTimelineBySegments,
} from '../../lib/trajectoryRouting';

interface LocationHistoryMapProps {
  fullPath: [number, number][];
  timelinePath: TimedHistoryPoint[];
  events: HistoryTimelineEvent[];
  selectedEvent: HistoryTimelineEvent | null;
  onSelectEvent: (event: HistoryTimelineEvent) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createPersonMarkerElement(): HTMLDivElement {
  const root = document.createElement('div');
  root.className = 'route-map-person';
  root.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', '12');
  circle.setAttribute('cy', '8');
  circle.setAttribute('r', '3');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M6.8 20c.7-4 2.4-6 5.2-6s4.5 2 5.2 6');
  svg.append(circle, path);
  root.appendChild(svg);
  return root;
}

function createStopMarkerElement(toneClass: string, iconSymbol: string, durationText: string): HTMLDivElement {
  const root = document.createElement('div');
  root.className = `route-map-stop ${toneClass}`;
  const icon = document.createElement('span');
  icon.textContent = iconSymbol;
  const duration = document.createElement('strong');
  duration.textContent = durationText;
  root.append(icon, duration);
  return root;
}

function createStopInfoWindowElement(
  titleText: string,
  timeRangeText: string,
  prolongedText?: string
): HTMLDivElement {
  const root = document.createElement('div');
  root.className = 'route-map-info-window';
  const title = document.createElement('strong');
  title.textContent = titleText;
  const span = document.createElement('span');
  span.textContent = timeRangeText;
  root.append(title, span);
  if (prolongedText) {
    const bold = document.createElement('b');
    bold.textContent = prolongedText;
    root.appendChild(bold);
  }
  return root;
}

function historyBounds(path: [number, number][]) {
  const bounds = new google.maps.LatLngBounds();
  for (const [lat, lng] of path) bounds.extend({ lat, lng });
  return bounds;
}

function historyFitPadding(): google.maps.Padding {
  const hasDesktopFloatingPanel = typeof window !== 'undefined' && window.innerWidth >= 1024;
  return {
    top: 56,
    right: 56,
    bottom: 84,
    left: hasDesktopFloatingPanel ? 390 : 48,
  };
}

export const LocationHistoryMap: React.FC<LocationHistoryMapProps> = ({
  fullPath,
  timelinePath,
  events,
  selectedEvent,
  onSelectEvent,
  onRefresh,
  isRefreshing,
}) => {
  const { t, language } = useLanguage();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const routePolylineRef = useRef<google.maps.Polyline | null>(null);
  const highlightPolylineRef = useRef<google.maps.Polyline | null>(null);
  const progressPolylineRef = useRef<google.maps.Polyline | null>(null);
  const personMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const markersRef = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const markerListenersRef = useRef<google.maps.MapsEventListener[]>([]);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1 | 2 | 4>(1);
  const [followPlayback, setFollowPlayback] = useState(true);
  const playbackProgressRef = useRef(0);
  playbackProgressRef.current = playbackProgress;
  const lastPausedStopIdRef = useRef<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [snappedTimeline, setSnappedTimeline] = useState<TimedHistoryPoint[] | null>(null);
  const [useRoadSnap, setUseRoadSnap] = useState(true);

  const activeTimelinePath = useMemo(
    () => (useRoadSnap && snappedTimeline && snappedTimeline.length >= 2 ? snappedTimeline : timelinePath),
    [snappedTimeline, timelinePath, useRoadSnap]
  );

  const activeFullPath = useMemo<[number, number][]>(
    () =>
      useRoadSnap && snappedTimeline && snappedTimeline.length >= 2
        ? snappedTimeline.map((pt) => [pt.lat, pt.lng])
        : fullPath,
    [fullPath, snappedTimeline, useRoadSnap]
  );

  useEffect(() => {
    setPlaybackProgress(0);
    setIsPlaying(false);
    setSnappedTimeline(null);
    lastPausedStopIdRef.current = null;
  }, [timelinePath]);

  useEffect(() => {
    if (!mapReady || timelinePath.length < 2) return;
    let cancelled = false;
    void snapTimelineBySegments(timelinePath).then((result) => {
      if (cancelled || !result.matched) return;
      setSnappedTimeline(result.timeline);
    });
    return () => {
      cancelled = true;
    };
  }, [mapReady, timelinePath]);

  useEffect(() => {
    if (!isPlaying || activeTimelinePath.length < 2) return;
    const maxProgress = activeTimelinePath.length - 1;
    const startTime = activeTimelinePath[0].time;
    const endTime = activeTimelinePath[maxProgress].time;
    const totalSpan = Math.max(1, endTime - startTime);
    const stops = events.filter((ev): ev is HistoryStop => ev.type === 'stop');
    let lastTick = performance.now();
    let current = playbackProgressRef.current >= maxProgress ? 0 : playbackProgressRef.current;
    if (current === 0) lastPausedStopIdRef.current = null;
    let rafId = 0;

    const tick = (now: number) => {
      const dtFrameMs = Math.min(100, Math.max(0, now - lastTick));
      lastTick = now;
      const prevTime = startTime + totalSpan * (current / maxProgress);
      const next = computeAdaptivePlaybackProgress(activeTimelinePath, current, dtFrameMs, playbackSpeed);
      const nextTime = startTime + totalSpan * (next / maxProgress);

      const hitStop = stops.find(
        (stop) =>
          stop.startTime > startTime + 30_000 &&
          prevTime < stop.startTime &&
          nextTime >= stop.startTime &&
          lastPausedStopIdRef.current !== stop.id
      );

      if (hitStop) {
        lastPausedStopIdRef.current = hitStop.id;
        const stopProgress = Math.max(0, Math.min(maxProgress, ((hitStop.startTime - startTime) / totalSpan) * maxProgress));
        setPlaybackProgress(stopProgress);
        setIsPlaying(false);
        const map = mapInstanceRef.current;
        if (map && infoWindowRef.current) {
          map.panTo({ lat: hitStop.lat, lng: hitStop.lng });
          infoWindowRef.current.setContent(
            createStopInfoWindowElement(
              hitStop.placeName || t('Parada'),
              `${formatTimeOfDay(hitStop.startTime)} – ${formatTimeOfDay(hitStop.endTime)} · ${formatDurationMs(hitStop.durationMs)}`,
              hitStop.isProlonged ? t('Parada prolongada (>20 min)') : undefined
            )
          );
          infoWindowRef.current.setPosition({ lat: hitStop.lat, lng: hitStop.lng });
          infoWindowRef.current.open({ map });
        }
        return;
      }

      current = next;
      if (next >= maxProgress) {
        setPlaybackProgress(maxProgress);
        setIsPlaying(false);
        return;
      }
      setPlaybackProgress(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeTimelinePath, events, isPlaying, playbackSpeed, t]);

  useEffect(() => {
    let active = true;
    let resizeObserver: ResizeObserver | null = null;

    void loadGoogleMaps(language)
      .then(() => {
        if (!active || !mapContainerRef.current) return;
        const map = new google.maps.Map(mapContainerRef.current, {
          center: { lat: 23.0626, lng: -109.7036 },
          zoom: 13,
          mapId: import.meta.env.VITE_GOOGLE_MAP_ID || 'DEMO_MAP_ID',
          mapTypeId: google.maps.MapTypeId.ROADMAP,
          colorScheme: google.maps.ColorScheme.LIGHT,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
          backgroundColor: '#e9eef2',
        });
        mapInstanceRef.current = map;
        infoWindowRef.current = new google.maps.InfoWindow({ disableAutoPan: true });
        map.addListener('dragstart', () => setFollowPlayback(false));
        resizeObserver = new ResizeObserver(() => google.maps.event.trigger(map, 'resize'));
        resizeObserver.observe(mapContainerRef.current);
        setMapError('');
        setMapReady(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('Google Maps history initialization failed:', error);
        setMapError(t('No se pudo cargar Google Maps. Revisa la clave API y sus restricciones.'));
      });

    return () => {
      active = false;
      resizeObserver?.disconnect();
      setMapReady(false);
      mapInstanceRef.current = null;
      infoWindowRef.current = null;
    };
  }, [language, t]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!mapReady || !map) return;

    routePolylineRef.current?.setMap(null);
    routePolylineRef.current = null;
    progressPolylineRef.current?.setMap(null);
    progressPolylineRef.current = null;
    personMarkerRef.current = null;
    highlightPolylineRef.current?.setMap(null);
    highlightPolylineRef.current = null;
    for (const marker of markersRef.current) marker.map = null;
    markersRef.current = [];
    for (const listener of markerListenersRef.current) listener.remove();
    markerListenersRef.current = [];
    infoWindowRef.current?.close();

    if (activeFullPath.length > 1) {
      map.fitBounds(historyBounds(activeFullPath), historyFitPadding());
    } else if (activeFullPath.length === 1) {
      map.setCenter({ lat: activeFullPath[0][0], lng: activeFullPath[0][1] });
      map.setZoom(16);
    }

    if (activeTimelinePath.length > 0) {
      const firstPoint = activeTimelinePath[0];
      const personMarker = new google.maps.marker.AdvancedMarkerElement({
        map,
        position: { lat: firstPoint.lat, lng: firstPoint.lng },
        title: t('Posición del técnico en la línea de tiempo'),
        zIndex: 20,
        content: createPersonMarkerElement(),
      });
      personMarkerRef.current = personMarker;
      markersRef.current.push(personMarker);
    }

    for (const event of events) {
      if (event.type !== 'stop') continue;
      const stop = event as HistoryStop;
      let toneClass = 'is-regular';
      let iconSymbol = '•';
      if (stop.placeCategory === 'villa') { toneClass = 'is-villa'; iconSymbol = 'V'; }
      else if (stop.placeCategory === 'office') { toneClass = 'is-office'; iconSymbol = 'B'; }
      else if (stop.isProlonged) { toneClass = 'is-prolonged'; iconSymbol = '!'; }

      const marker = new google.maps.marker.AdvancedMarkerElement({
        map,
        position: { lat: stop.lat, lng: stop.lng },
        title: stop.placeName || t('Parada'),
        content: createStopMarkerElement(toneClass, iconSymbol, formatDurationMs(stop.durationMs)),
      });
      const listener = marker.addListener('click', () => {
        onSelectEvent(stop);
        infoWindowRef.current?.setContent(
          createStopInfoWindowElement(
            stop.placeName || t('Parada'),
            `${formatTimeOfDay(stop.startTime)} – ${formatTimeOfDay(stop.endTime)} · ${formatDurationMs(stop.durationMs)}`,
            stop.isProlonged ? t('Parada prolongada (>20 min)') : undefined
          )
        );
        infoWindowRef.current?.open({ map, anchor: marker });
      });
      markersRef.current.push(marker);
      markerListenersRef.current.push(listener);
    }

    return () => {
      routePolylineRef.current?.setMap(null);
      highlightPolylineRef.current?.setMap(null);
      progressPolylineRef.current?.setMap(null);
      for (const marker of markersRef.current) marker.map = null;
      for (const listener of markerListenersRef.current) listener.remove();
    };
  }, [activeFullPath, activeTimelinePath, events, mapReady, onSelectEvent, t]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const marker = personMarkerRef.current;
    if (!mapReady || !map || !marker || activeTimelinePath.length === 0) return;

    const { point, trail } = interpolateAlongTimedPath(activeTimelinePath, playbackProgress);
    marker.position = { lat: point.lat, lng: point.lng };
    const speedText = typeof point.speedKmH === 'number' ? ` · ${Math.round(point.speedKmH)} km/h` : '';
    marker.title = `${t('Ubicación registrada')} · ${formatTimeOfDay(point.time)}${speedText}`;

    if (isPlaying && followPlayback) {
      const currentZoom = map.getZoom() || 13;
      if (currentZoom < 15) map.setZoom(16);
      map.setCenter({ lat: point.lat, lng: point.lng });
    }

    if (playbackProgress > 0 && trail.length > 1) {
      if (progressPolylineRef.current) {
        progressPolylineRef.current.setPath(trail);
      } else {
        progressPolylineRef.current = new google.maps.Polyline({
          map,
          path: trail,
          strokeColor: '#f78c26',
          strokeWeight: 3.5,
          strokeOpacity: 0.85,
          geodesic: true,
          zIndex: 5,
        });
      }
    } else if (progressPolylineRef.current) {
      progressPolylineRef.current.setMap(null);
      progressPolylineRef.current = null;
    }
  }, [activeTimelinePath, followPlayback, isPlaying, mapReady, playbackProgress, t]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!mapReady || !map || !selectedEvent) return;
    highlightPolylineRef.current?.setMap(null);
    highlightPolylineRef.current = null;

    if (activeTimelinePath.length >= 2) {
      const startTime = activeTimelinePath[0].time;
      const endTime = activeTimelinePath[activeTimelinePath.length - 1].time;
      const totalSpan = endTime - startTime;
      if (totalSpan > 0) {
        const ratio = Math.max(0, Math.min(1, (selectedEvent.startTime - startTime) / totalSpan));
        setIsPlaying(false);
        setPlaybackProgress(ratio * (activeTimelinePath.length - 1));
      }
    }

    if (selectedEvent.type === 'stop') {
      const stop = selectedEvent as HistoryStop;
      map.panTo({ lat: stop.lat, lng: stop.lng });
      map.setZoom(16);
      return;
    }

    const movement = selectedEvent as HistoryMovement;
    if (!movement.path.length) return;
    const rawCoords = movement.path.map(([lat, lng]) => ({ lat, lng }));
    const highlightLine = new google.maps.Polyline({
      map,
      path: rawCoords,
      strokeColor: '#2563eb',
      strokeWeight: 4,
      strokeOpacity: 0.85,
      geodesic: true,
    });
    highlightPolylineRef.current = highlightLine;
    map.fitBounds(historyBounds(movement.path), historyFitPadding());

    let cancelled = false;
    if (useRoadSnap && rawCoords.length >= 2) {
      void snapPathToRoads(rawCoords).then((res) => {
        if (!cancelled && res.matched && highlightPolylineRef.current === highlightLine) {
          highlightLine.setPath(res.coordinates);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [activeTimelinePath, mapReady, selectedEvent, useRoadSnap]);

  const handleFitAll = () => {
    if (!mapInstanceRef.current || !activeFullPath.length) return;
    mapInstanceRef.current.fitBounds(historyBounds(activeFullPath), historyFitPadding());
  };

  const currentPlaybackPoint = useMemo(
    () => interpolateAlongTimedPath(activeTimelinePath, playbackProgress).point,
    [activeTimelinePath, playbackProgress]
  );

  const playbackStatusLabel = useMemo(() => {
    const speed = Math.round(currentPlaybackPoint?.speedKmH || 0);
    if (currentPlaybackPoint?.actividad === 'conduciendo' || speed >= 12) {
      return `${t('Conduciendo')} · ${speed} km/h`;
    }
    if (currentPlaybackPoint?.actividad === 'caminando' || speed >= 2.5) {
      return `${t('Caminando')} · ${speed} km/h`;
    }
    return t('Detenido');
  }, [currentPlaybackPoint, t]);

  const isPlaybackMoving = (currentPlaybackPoint?.speedKmH || 0) >= 2.5 || currentPlaybackPoint?.actividad === 'conduciendo' || currentPlaybackPoint?.actividad === 'caminando';

  const scrubberMeta = useMemo(() => {
    if (activeTimelinePath.length < 2) return { segments: [], stopDots: [] };
    const start = activeTimelinePath[0].time;
    const end = activeTimelinePath[activeTimelinePath.length - 1].time;
    const span = Math.max(1, end - start);
    const segments = events.map((ev) => {
      const leftPct = Math.max(0, Math.min(100, ((ev.startTime - start) / span) * 100));
      const rightPct = Math.max(leftPct, Math.min(100, ((ev.endTime - start) / span) * 100));
      const widthPct = Math.max(1.2, rightPct - leftPct);
      const kind = ev.type === 'movement' ? 'move' : (ev as HistoryStop).isProlonged ? 'prolonged' : 'stop';
      return { id: ev.id, leftPct, widthPct, kind };
    });
    const stopDots = events
      .filter((ev): ev is HistoryStop => ev.type === 'stop')
      .map((stop) => ({
        id: stop.id,
        pct: Math.max(0, Math.min(100, ((stop.startTime - start) / span) * 100)),
        label: `${formatTimeOfDay(stop.startTime)} · ${stop.placeName || t('Parada')}`,
        stop,
      }));
    return { segments, stopDots };
  }, [activeTimelinePath, events, t]);

  return (
    <div className="route-history-map">
      <div ref={mapContainerRef} className="route-history-map-canvas" />

      {snappedTimeline && snappedTimeline.length >= 2 ? (
        <button
          type="button"
          onClick={() => setUseRoadSnap((prev) => !prev)}
          className={`route-history-snap-pill ${useRoadSnap ? 'is-active' : ''}`}
          aria-pressed={useRoadSnap}
          title={t('Alternar ajuste a calles')}
        >
          <Route size={13} aria-hidden="true" />
          <span>{useRoadSnap ? t('Ajustada a calles') : t('GPS directo')}</span>
        </button>
      ) : null}

      {mapError ? (
        <div className="route-history-map-empty" role="alert">
          <div><MapPinned size={22} aria-hidden="true" /></div>
          <strong>{t('Mapa no disponible')}</strong>
          <span>{mapError}</span>
        </div>
      ) : activeFullPath.length === 0 && mapReady ? (
        <div className="route-history-map-empty">
          <div><MapPinned size={22} aria-hidden="true" /></div>
          <strong>{t('Sin ruta para mostrar')}</strong>
          <span>{t('El mapa se actualizará cuando existan puntos GPS en la fecha seleccionada.')}</span>
        </div>
      ) : null}

      <div className="route-history-map-controls">
        <button type="button" onClick={() => mapInstanceRef.current?.setZoom((mapInstanceRef.current.getZoom() || 13) + 1)} title={t('Acercar mapa')} aria-label={t('Acercar mapa')}>
          <ZoomIn size={18} />
        </button>
        <button type="button" onClick={() => mapInstanceRef.current?.setZoom((mapInstanceRef.current.getZoom() || 13) - 1)} title={t('Alejar mapa')} aria-label={t('Alejar mapa')}>
          <ZoomOut size={18} />
        </button>
        {activeFullPath.length > 0 ? (
          <button type="button" onClick={handleFitAll} title={t('Centrar en la flota')} aria-label={t('Mostrar ruta completa')}>
            <Navigation size={18} />
          </button>
        ) : null}
        {activeTimelinePath.length > 1 ? (
          <button
            type="button"
            onClick={() => {
              setFollowPlayback((prev) => {
                const next = !prev;
                if (next && mapInstanceRef.current && currentPlaybackPoint) {
                  mapInstanceRef.current.panTo({ lat: currentPlaybackPoint.lat, lng: currentPlaybackPoint.lng });
                  if ((mapInstanceRef.current.getZoom() || 13) < 15) mapInstanceRef.current.setZoom(16);
                }
                return next;
              });
            }}
            style={followPlayback ? { color: '#f78c26' } : undefined}
            title={followPlayback ? t('Siguiendo al técnico') : t('Seguir al técnico')}
            aria-label={t('Seguir al técnico')}
          >
            <LocateFixed size={17} />
          </button>
        ) : null}
        {onRefresh ? (
          <button type="button" onClick={onRefresh} disabled={isRefreshing} title={t('Actualizar historial')} aria-label={t('Actualizar historial')}>
            <RefreshCw size={17} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
        ) : null}
      </div>

      {activeTimelinePath.length > 0 ? (
        <div className="route-history-playback" aria-label={t('Línea de tiempo de la ruta')}>
          <button
            type="button"
            onClick={() => {
              if (playbackProgress >= activeTimelinePath.length - 1) setPlaybackProgress(0);
              setIsPlaying((playing) => {
                const next = !playing;
                if (next) setFollowPlayback(true);
                return next;
              });
            }}
            disabled={activeTimelinePath.length < 2}
            aria-label={isPlaying ? t('Pausar recorrido') : t('Reproducir recorrido')}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <span>{formatTimeOfDay(currentPlaybackPoint?.time || activeTimelinePath[0].time)}</span>
          <span className={`route-history-status-pill ${isPlaybackMoving ? 'is-moving' : ''}`}>
            {playbackStatusLabel}
          </span>
          <div className="route-history-scrubber">
            <div className="route-history-segments" aria-hidden="true">
              {scrubberMeta.segments.map((seg) => (
                <span
                  key={seg.id}
                  className={`is-${seg.kind}`}
                  style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                />
              ))}
            </div>
            {scrubberMeta.stopDots.map((dot) => (
              <button
                key={`dot-${dot.id}`}
                type="button"
                className="route-history-stop-dot"
                style={{ left: `${dot.pct}%` }}
                title={dot.label}
                aria-label={dot.label}
                onClick={() => {
                  setIsPlaying(false);
                  lastPausedStopIdRef.current = dot.id;
                  onSelectEvent(dot.stop);
                }}
              />
            ))}
            <input
              type="range"
              min="0"
              max={Math.max(0, activeTimelinePath.length - 1)}
              step="0.05"
              value={Math.min(playbackProgress, Math.max(0, activeTimelinePath.length - 1))}
              onChange={(event) => {
                setIsPlaying(false);
                lastPausedStopIdRef.current = null;
                setPlaybackProgress(Number(event.target.value));
              }}
              aria-label={t('Momento del recorrido')}
            />
          </div>
          <span>{formatTimeOfDay(activeTimelinePath[activeTimelinePath.length - 1].time)}</span>
          <button
            type="button"
            className="route-history-speed-btn"
            onClick={() => {
              const speeds: Array<0.5 | 1 | 2 | 4> = [0.5, 1, 2, 4];
              const next = speeds[(speeds.indexOf(playbackSpeed) + 1) % speeds.length];
              setPlaybackSpeed(next);
            }}
            title={t('Velocidad de reproducción')}
            aria-label={t('Velocidad de reproducción')}
          >
            {playbackSpeed}x
          </button>
        </div>
      ) : null}
    </div>
  );
};
