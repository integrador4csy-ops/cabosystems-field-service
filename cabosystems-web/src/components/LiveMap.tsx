import { useTranslation } from '../context/LanguageContext';
import { useCallback, useEffect, useRef, useState } from 'react';
import './Life360Map.css';
import type { LiveWorker } from '../types/fleet';
import { createLife360MarkerElement, createHoverCardElement, getLife360MarkerSignature } from './markerHtml';
import { detectPlace, formatDwellTime } from '../lib/places';
import { loadGoogleMaps } from '../lib/googleMapsLoader';
import {
  advanceAlongPolyline,
  estimateRemainingEtaSeconds,
  fetchWorkerActiveDestinations,
  formatEtaLabel,
  haversineDistanceMeters,
  locateOnPolyline,
  predictRouteToDestination,
  projectKinematicPosition,
  shouldRecomputeRoute,
  type LatLngPoint,
  type PredictedRoute,
  type WorkerDestination,
} from '../lib/trajectoryRouting';
import { LocateFixed, MapPinned, Navigation, RotateCw, Route, ZoomIn, ZoomOut } from 'lucide-react';

interface LiveMapProps {
  workers: LiveWorker[];
  selectedWorkerId: string | null;
  onSelectWorker: (workerId: string) => void;
  focusTrigger?: number;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  onOpenHistory?: (workerId: string) => void;
}

/**
 * Oculta la X nativa del InfoWindow de Google (su ubicación en el DOM cambia
 * entre versiones: hijo directo del .gm-style-iw, dentro de .gm-style-iw-c o
 * dentro de .gm-style-iw-tc) dejando visible solo la X propia de la tarjeta.
 */
function hideNativeInfoWindowClose(card: HTMLElement): void {
  try {
    const isOurs = (el: Element) => el === card || card.contains(el) || el.contains(card);
    const hideIn = (scope: ParentNode | null) => {
      if (!scope) return;
      scope
        .querySelectorAll<HTMLElement>('.gm-style-iw-tc, button, [role="button"], img, svg')
        .forEach((el) => {
          if (isOurs(el)) return;
          el.style.setProperty('display', 'none', 'important');
        });
    };
    const iw = card.closest('.gm-style-iw');
    hideIn(iw);
    // Por si Google saca la X del .gm-style-iw y la deja en el panel del overlay:
    // aquí se busca solo lo que parezca cierre (nunca botones/controles del mapa).
    iw?.parentElement
      ?.querySelectorAll<HTMLElement>('.gm-style-iw-tc, [class*="close" i]')
      .forEach((el) => {
        if (isOurs(el)) return;
        el.style.setProperty('display', 'none', 'important');
      });
  } catch {
    // Best-effort: si Google cambia el DOM, que no se rompa la tarjeta.
  }
}

function calculateBearing(startLat: number, startLng: number, destLat: number, destLng: number): number {
  const startLatRad = (startLat * Math.PI) / 180;
  const startLngRad = (startLng * Math.PI) / 180;
  const destLatRad = (destLat * Math.PI) / 180;
  const destLngRad = (destLng * Math.PI) / 180;
  const y = Math.sin(destLngRad - startLngRad) * Math.cos(destLatRad);
  const x = Math.cos(startLatRad) * Math.sin(destLatRad) -
    Math.sin(startLatRad) * Math.cos(destLatRad) * Math.cos(destLngRad - startLngRad);
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
}

function fleetBounds(points: Array<[number, number]>) {
  const bounds = new google.maps.LatLngBounds();
  for (const [lat, lng] of points) bounds.extend({ lat, lng });
  return bounds;
}

interface MarkerAnimationState {
  marker: google.maps.marker.AdvancedMarkerElement;
  content: HTMLDivElement;
  clickListener: google.maps.MapsEventListener;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  startTime: number;
  duration: number;
  animFrameId?: number;
  lastMarkerSignature?: string;
  buildHoverCard: () => HTMLDivElement;
  currentHeading?: number;
  speedKmH?: number;
  isOffline?: boolean;
}

function createDestinationPinElement(labelText: string): HTMLDivElement {
  const root = document.createElement('div');
  root.className = 'inline-flex items-center gap-1.5 rounded-full border-2 border-white bg-[#ea580c] px-2.5 py-1 text-[11px] font-bold text-white shadow-md whitespace-nowrap';
  const dot = document.createElement('span');
  dot.className = 'h-2 w-2 rounded-full bg-white';
  const label = document.createElement('span');
  label.textContent = labelText;
  root.append(dot, label);
  return root;
}

function removeMarker(state: MarkerAnimationState) {
  if (state.animFrameId) cancelAnimationFrame(state.animFrameId);
  state.content.removeEventListener('mouseenter', state.onMouseEnter);
  state.content.removeEventListener('mouseleave', state.onMouseLeave);
  state.clickListener.remove();
  state.marker.map = null;
}

export const LiveMap: React.FC<LiveMapProps> = ({
  workers,
  selectedWorkerId,
  onSelectWorker,
  focusTrigger,
  onRefresh,
  isRefreshing,
  onOpenHistory,
}) => {
  const { t, language } = useTranslation();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const savedView = useRef<{ center: google.maps.LatLngLiteral; zoom: number } | null>(null);
  const markersRef = useRef<Map<string, MarkerAnimationState>>(new Map());
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const selectedWorkerIdRef = useRef(selectedWorkerId);
  const dwellTrackerRef = useRef<Record<string, { lat: number; lng: number; startedAt: number }>>({});
  const hasCenteredOnceRef = useRef(false);
  const predictedPolylineRef = useRef<google.maps.Polyline | null>(null);
  const destinationMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const routeCacheRef = useRef<Record<string, PredictedRoute>>({});
  const activeRouteCoordsRef = useRef<{ workerId: string; coords: LatLngPoint[] } | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [followSelected, setFollowSelected] = useState(true);
  const followSelectedRef = useRef(true);
  followSelectedRef.current = followSelected;
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [destinations, setDestinations] = useState<Record<string, WorkerDestination>>({});
  const [selectedPrediction, setSelectedPrediction] = useState<{
    workerId: string;
    destination: WorkerDestination;
    route: PredictedRoute;
    etaLabel: string;
    distanceKm: string;
  } | null>(null);
  selectedWorkerIdRef.current = selectedWorkerId;

  useEffect(() => {
    let active = true;
    const loadDestinations = () => {
      void fetchWorkerActiveDestinations().then((next) => {
        if (active) setDestinations(next);
      });
    };
    loadDestinations();
    const timer = window.setInterval(loadDestinations, 45_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let resizeObserver: ResizeObserver | null = null;

    void loadGoogleMaps(language)
      .then(() => {
        if (!active || !mapContainerRef.current) return;
        const map = new google.maps.Map(mapContainerRef.current, {
          center: savedView.current?.center || { lat: 23.0626, lng: -109.7036 },
          zoom: savedView.current?.zoom ?? 14,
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
        map.addListener('dragstart', () => setFollowSelected(false));
        resizeObserver = new ResizeObserver(() => google.maps.event.trigger(map, 'resize'));
        resizeObserver.observe(mapContainerRef.current);
        setMapError('');
        setMapReady(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('Google Maps radar initialization failed:', error);
        setMapError(t('No se pudo cargar Google Maps. Revisa la clave API y sus restricciones.'));
      });

    return () => {
      active = false;
      resizeObserver?.disconnect();
      const map = mapInstanceRef.current;
      if (map) savedView.current = { center: map.getCenter()?.toJSON() || { lat: 23.0626, lng: -109.7036 }, zoom: map.getZoom() || 14 };
      predictedPolylineRef.current?.setMap(null);
      predictedPolylineRef.current = null;
      if (destinationMarkerRef.current) destinationMarkerRef.current.map = null;
      destinationMarkerRef.current = null;
      for (const state of markersRef.current.values()) removeMarker(state);
      markersRef.current.clear();
      infoWindowRef.current?.close();
      infoWindowRef.current = null;
      mapInstanceRef.current = null;
      hasCenteredOnceRef.current = false;
      setMapReady(false);
    };
  }, [language, t]);

  const animateMarker = useCallback((
    userId: string,
    targetLat: number,
    targetLng: number,
    speedKmH?: number | null,
    headingDeg?: number | null,
    isOffline?: boolean
  ) => {
    const state = markersRef.current.get(userId);
    if (!state) return;
    if (state.animFrameId) cancelAnimationFrame(state.animFrameId);

    const currentPos = state.marker.position as google.maps.LatLngLiteral | undefined;
    state.fromLat = typeof currentPos?.lat === 'number' ? currentPos.lat : state.toLat;
    state.fromLng = typeof currentPos?.lng === 'number' ? currentPos.lng : state.toLng;
    state.toLat = targetLat;
    state.toLng = targetLng;
    state.speedKmH = speedKmH ?? 0;
    if (headingDeg != null) state.currentHeading = headingDeg;
    state.isOffline = Boolean(isOffline);
    state.startTime = performance.now();
    state.duration = 1400;

    const canProjectForward =
      !isOffline &&
      typeof speedKmH === 'number' &&
      speedKmH >= 8 &&
      typeof state.currentHeading === 'number';
    const maxProjectionMs = 6000;

    const step = (now: number) => {
      const elapsed = now - state.startTime;
      if (elapsed <= state.duration) {
        const progress = Math.min(elapsed / state.duration, 1);
        const ease = 1 - Math.pow(1 - progress, 3);
        const nextPos = {
          lat: state.fromLat + (state.toLat - state.fromLat) * ease,
          lng: state.fromLng + (state.toLng - state.fromLng) * ease,
        };
        state.marker.position = nextPos;
        if (selectedWorkerIdRef.current === userId && followSelectedRef.current) {
          mapInstanceRef.current?.setCenter(nextPos);
        }
        state.animFrameId = requestAnimationFrame(step);
        return;
      }

      if (canProjectForward && elapsed <= state.duration + maxProjectionMs) {
        const postSec = (elapsed - state.duration) / 1000;
        const activeRoute = activeRouteCoordsRef.current;
        const speedMps = (state.speedKmH || 0) / 3.6;
        const effectiveMeters = speedMps * (Math.min(postSec, 5) + Math.max(0, Math.min(postSec - 5, 5)) * 0.45);
        const roadProjected =
          activeRoute && activeRoute.workerId === userId && activeRoute.coords.length >= 2
            ? advanceAlongPolyline({ lat: state.toLat, lng: state.toLng }, activeRoute.coords, effectiveMeters)
            : null;
        const projected =
          roadProjected ||
          projectKinematicPosition(
            state.toLat,
            state.toLng,
            state.speedKmH,
            state.currentHeading,
            postSec
          );
        state.marker.position = projected;
        if (selectedWorkerIdRef.current === userId && followSelectedRef.current) {
          mapInstanceRef.current?.setCenter(projected);
        }
        state.animFrameId = requestAnimationFrame(step);
      }
    };
    state.animFrameId = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const infoWindow = infoWindowRef.current;
    if (!mapReady || !map || !infoWindow) return;

    const currentWorkerIds = new Set(workers.map((worker) => worker.profile.id));
    for (const [userId, state] of markersRef.current) {
      if (!currentWorkerIds.has(userId)) {
        removeMarker(state);
        markersRef.current.delete(userId);
      }
    }

    for (const worker of workers) {
      const { id } = worker.profile;
      const targetLat = worker.location.latitud;
      const targetLng = worker.location.longitud;
      if (!Number.isFinite(targetLat) || !Number.isFinite(targetLng)) continue;
      const detectedPlace = detectPlace(targetLat, targetLng);

      const prevDwell = dwellTrackerRef.current[id];
      const updatedAtMs = new Date(worker.location.updated_at).getTime();
      const validUpdatedAt = Number.isFinite(updatedAtMs) ? updatedAtMs : Date.now();
      if (!prevDwell || haversineDistanceMeters({ lat: prevDwell.lat, lng: prevDwell.lng }, { lat: targetLat, lng: targetLng }) > 50) {
        dwellTrackerRef.current[id] = { lat: targetLat, lng: targetLng, startedAt: validUpdatedAt };
      }
      const dwellStartedAt = dwellTrackerRef.current[id].startedAt;
      const dwellText = formatDwellTime(dwellStartedAt);
      const existingState = markersRef.current.get(id);
      let currentHeading = worker.location.rumbo;
      if (existingState && (existingState.toLat !== targetLat || existingState.toLng !== targetLng)) {
        const distance = Math.hypot(targetLat - existingState.toLat, targetLng - existingState.toLng);
        if (distance > 0.00003) {
          currentHeading = calculateBearing(existingState.toLat, existingState.toLng, targetLat, targetLng);
          existingState.currentHeading = currentHeading;
        } else if (existingState.currentHeading !== undefined) currentHeading = existingState.currentHeading;
      } else if (existingState?.currentHeading !== undefined) currentHeading = existingState.currentHeading;

      const markerSignature = getLife360MarkerSignature(worker, currentHeading, detectedPlace?.name, dwellText, language);
      const placeName = detectedPlace?.name;
      const buildHoverCard = () => createHoverCardElement(worker, placeName, dwellStartedAt, language);

      if (!existingState) {
        const content = document.createElement('div');
        content.className = 'google-life360-marker';
        content.replaceChildren(createLife360MarkerElement(worker, currentHeading, placeName, dwellText, language));
        let closeTimer: number | undefined;
        const marker = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: { lat: targetLat, lng: targetLng },
          title: worker.profile.nombre || worker.profile.full_name || t('Técnico'),
          content,
        });
        const onMouseEnter = () => {
          if (closeTimer) window.clearTimeout(closeTimer);
          const current = markersRef.current.get(id);
          const card = (current?.buildHoverCard ?? buildHoverCard)();
          infoWindow.setContent(card);
          infoWindow.open({ map, anchor: marker, shouldFocus: false });
          // La X nativa de Google a veces se inyecta al DOM de forma asíncrona:
          // se oculta de inmediato y otra vez en el siguiente frame.
          hideNativeInfoWindowClose(card);
          window.requestAnimationFrame(() => hideNativeInfoWindowClose(card));
          // La tarjeta vive fuera del contenido del marker: si el mouse entra a ella,
          // se cancela el cierre programado para poder leerla / usar su X.
          card.addEventListener('mouseenter', () => {
            if (closeTimer) window.clearTimeout(closeTimer);
          });
          card.addEventListener('mouseleave', () => {
            closeTimer = window.setTimeout(() => infoWindow.close(), 180);
          });
          card.querySelector<HTMLButtonElement>('.hover-card-close')?.addEventListener('click', (event) => {
            event.stopPropagation();
            if (closeTimer) window.clearTimeout(closeTimer);
            infoWindow.close();
          });
        };
        const onMouseLeave = () => {
          closeTimer = window.setTimeout(() => infoWindow.close(), 180);
        };
        content.addEventListener('mouseenter', onMouseEnter);
        content.addEventListener('mouseleave', onMouseLeave);
        const clickListener = marker.addListener('click', () => onSelectWorker(id));
        markersRef.current.set(id, {
          marker,
          content,
          clickListener,
          onMouseEnter,
          onMouseLeave,
          fromLat: targetLat,
          fromLng: targetLng,
          toLat: targetLat,
          toLng: targetLng,
          startTime: performance.now(),
          duration: 2000,
          lastMarkerSignature: markerSignature,
          buildHoverCard,
          currentHeading: currentHeading ?? undefined,
        });
      } else {
        if (existingState.lastMarkerSignature !== markerSignature) {
          existingState.lastMarkerSignature = markerSignature;
          existingState.content.replaceChildren(createLife360MarkerElement(worker, currentHeading, placeName, dwellText, language));
        }
        existingState.buildHoverCard = buildHoverCard;
        if (existingState.toLat !== targetLat || existingState.toLng !== targetLng) {
          animateMarker(
            id,
            targetLat,
            targetLng,
            worker.location.velocidad,
            currentHeading,
            worker.isOffline
          );
        }
      }

      if (selectedWorkerIdRef.current === id) {
        const bounds = map.getBounds();
        if (bounds && !bounds.contains({ lat: targetLat, lng: targetLng })) map.panTo({ lat: targetLat, lng: targetLng });
      }
    }

    if (!hasCenteredOnceRef.current) {
      const validPoints = workers
        .filter((worker) => Number.isFinite(worker.location.latitud) && Number.isFinite(worker.location.longitud))
        .map((worker) => [worker.location.latitud, worker.location.longitud] as [number, number]);
      if (validPoints.length === 1) {
        map.setCenter({ lat: validPoints[0][0], lng: validPoints[0][1] });
        map.setZoom(16);
        hasCenteredOnceRef.current = true;
      } else if (validPoints.length > 1) {
        map.fitBounds(fleetBounds(validPoints), 60);
        google.maps.event.addListenerOnce(map, 'idle', () => { if ((map.getZoom() || 0) > 16) map.setZoom(16); });
        hasCenteredOnceRef.current = true;
      }
    }
  }, [animateMarker, language, mapReady, onSelectWorker, t, workers]);

  useEffect(() => {
    if (!selectedWorkerId) return;
    setFollowSelected(true);
    setNowTs(Date.now());
    const timer = window.setInterval(() => setNowTs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [selectedWorkerId]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!mapReady || !selectedWorkerId || !map) return;
    const worker = workers.find((item) => item.profile.id === selectedWorkerId);
    if (!worker) return;
    map.panTo({ lat: worker.location.latitud, lng: worker.location.longitud });
    if ((map.getZoom() || 0) < 13) map.setZoom(15);
  }, [focusTrigger, mapReady, selectedWorkerId, workers]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const clearPredictionOverlays = () => {
      predictedPolylineRef.current?.setMap(null);
      predictedPolylineRef.current = null;
      if (destinationMarkerRef.current) {
        destinationMarkerRef.current.map = null;
        destinationMarkerRef.current = null;
      }
    };

    if (!mapReady || !map || !selectedWorkerId) {
      clearPredictionOverlays();
      activeRouteCoordsRef.current = null;
      setSelectedPrediction(null);
      return;
    }

    const worker = workers.find((item) => item.profile.id === selectedWorkerId);
    const dest = worker ? destinations[worker.profile.id] : undefined;
    if (!worker || !dest) {
      clearPredictionOverlays();
      activeRouteCoordsRef.current = null;
      setSelectedPrediction(null);
      return;
    }

    const origin = { lat: worker.location.latitud, lng: worker.location.longitud };
    const directDistance = haversineDistanceMeters(origin, { lat: dest.lat, lng: dest.lng });
    if (directDistance <= 120) {
      clearPredictionOverlays();
      activeRouteCoordsRef.current = null;
      setSelectedPrediction(null);
      return;
    }

    let cancelled = false;
    const renderPrediction = (route: PredictedRoute) => {
      if (cancelled || mapInstanceRef.current !== map) return;
      activeRouteCoordsRef.current = { workerId: worker.profile.id, coords: route.coordinates };
      const loc = locateOnPolyline(origin, route.coordinates);
      const remainingMeters = Math.max(loc.remainingMeters, Math.round(directDistance * 0.8));
      const etaSeconds = estimateRemainingEtaSeconds(
        remainingMeters,
        worker.location.velocidad,
        route.durationSeconds,
        route.distanceMeters
      );

      setSelectedPrediction({
        workerId: worker.profile.id,
        destination: dest,
        route,
        etaLabel: formatEtaLabel(etaSeconds, language === 'en'),
        distanceKm: (remainingMeters / 1000).toFixed(1),
      });

      const linePath = route.coordinates.map((pt) => ({ lat: pt.lat, lng: pt.lng }));
      if (predictedPolylineRef.current) {
        predictedPolylineRef.current.setPath(linePath);
      } else {
        predictedPolylineRef.current = new google.maps.Polyline({
          map,
          path: linePath,
          strokeColor: '#ea580c',
          strokeOpacity: 0,
          strokeWeight: 4,
          geodesic: true,
          zIndex: 8,
          icons: [
            {
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeWeight: 4, scale: 3 },
              offset: '0',
              repeat: '16px',
            },
          ],
        });
      }

      if (destinationMarkerRef.current) {
        destinationMarkerRef.current.position = { lat: dest.lat, lng: dest.lng };
        destinationMarkerRef.current.content = createDestinationPinElement(dest.projectLabel);
      } else {
        destinationMarkerRef.current = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: { lat: dest.lat, lng: dest.lng },
          title: dest.projectLabel,
          content: createDestinationPinElement(dest.projectLabel),
          zIndex: 15,
        });
      }
    };

    const existing = routeCacheRef.current[worker.profile.id];
    if (!shouldRecomputeRoute(existing, origin, { lat: dest.lat, lng: dest.lng })) {
      renderPrediction(existing);
      return () => {
        cancelled = true;
      };
    }

    void predictRouteToDestination(origin, { lat: dest.lat, lng: dest.lng }).then((route) => {
      if (cancelled) return;
      routeCacheRef.current[worker.profile.id] = route;
      renderPrediction(route);
    });

    return () => {
      cancelled = true;
    };
  }, [destinations, language, mapReady, selectedWorkerId, workers]);

  const handleCenterAll = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const validPoints = workers
      .filter((worker) => Number.isFinite(worker.location.latitud) && Number.isFinite(worker.location.longitud))
      .map((worker) => [worker.location.latitud, worker.location.longitud] as [number, number]);
    if (validPoints.length === 1) {
      map.panTo({ lat: validPoints[0][0], lng: validPoints[0][1] });
      map.setZoom(18);
    } else if (validPoints.length > 1) map.fitBounds(fleetBounds(validPoints), 60);
  };

  const selectedWorker = workers.find((worker) => worker.profile.id === selectedWorkerId);
  const signalAgeSec = selectedWorker
    ? Math.max(0, Math.round((nowTs - new Date(selectedWorker.location.updated_at).getTime()) / 1000))
    : null;
  const isFreshLive = Boolean(selectedWorker && !selectedWorker.isOffline && signalAgeSec !== null && signalAgeSec <= 25);
  const signalStatusText = !selectedWorker
    ? ''
    : selectedWorker.isOffline
      ? t('Offline')
      : signalAgeSec !== null && signalAgeSec < 60
        ? t('En vivo · {value0}s', { value0: String(signalAgeSec) })
        : t('Hace {value0} min', { value0: String(Math.max(1, Math.round((signalAgeSec || 60) / 60))) });

  return (
    <div className="map-wrapper relative h-full w-full">
      <div ref={mapContainerRef} className="google-map-canvas" />

      {mapError ? (
        <div className="google-map-error" role="alert">
          <MapPinned size={22} aria-hidden="true" />
          <strong>{t('Mapa no disponible')}</strong>
          <span>{mapError}</span>
        </div>
      ) : null}

      {selectedWorker ? (
        <div className="absolute top-4 left-4 z-[1000] flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur-md transition-all animate-in fade-in slide-in-from-top-2 duration-150 max-w-xs">
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 border border-orange-200 text-[#f78c26] font-bold text-xs">
            {selectedWorker.profile.avatar_url ? <img src={selectedWorker.profile.avatar_url} alt="" className="h-full w-full rounded-xl object-cover" /> : (
              <span>{(selectedWorker.profile.nombre || selectedWorker.profile.full_name || 'CS').split(' ').filter(Boolean).map((part) => part[0]).join('').substring(0, 2).toUpperCase()}</span>
            )}
            <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${selectedWorker.isOffline ? 'bg-slate-400' : 'bg-emerald-500'}`}>
              {isFreshLive ? <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-75" /> : null}
            </span>
          </div>
          <div className="flex flex-col overflow-hidden min-w-0 pr-1">
            <span className="truncate text-xs font-bold text-[#343e48]">{selectedWorker.profile.nombre || selectedWorker.profile.full_name || t('Técnico')}</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className={`rounded px-1.5 py-0.2 text-[9.5px] font-bold shrink-0 ${selectedWorker.isOffline ? 'bg-slate-100 text-slate-500' : isFreshLive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' : 'bg-amber-50 text-amber-700 border border-amber-200/60'}`}>{signalStatusText}</span>
              <span className="truncate text-[10.5px] text-slate-400">{selectedWorker.location.actividad === 'conduciendo' ? t('En ruta · {value0}', { value0: `${Math.round(selectedWorker.location.velocidad || 0)} km/h` }) : (selectedWorker.profile.rol?.replace(/_/g, ' ') || t('Técnico'))}</span>
            </div>
            {selectedPrediction && selectedPrediction.workerId === selectedWorker.profile.id ? (
              <div className="mt-1 flex items-center gap-1.5 truncate text-[10.5px] font-semibold text-[#c2410c]">
                <span className="truncate">{t('Rumbo a {value0}', { value0: selectedPrediction.destination.projectLabel })}</span>
                <span className="shrink-0 rounded bg-orange-100 px-1.5 py-0.2 text-[9.5px] font-bold text-[#c2410c]">
                  {selectedPrediction.etaLabel} · {selectedPrediction.distanceKm} km
                </span>
              </div>
            ) : null}
          </div>
          {onOpenHistory ? <button type="button" onClick={() => onOpenHistory(selectedWorker.profile.id)} className="flex items-center gap-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-[#f78c26] px-2 py-1 text-[11px] font-bold transition-colors shrink-0" aria-label={t('Ver historial de rutas')} title={t('Ver historial de rutas')}><Route size={12} aria-hidden="true" /><span>{t('Historial')}</span></button> : null}
          <button type="button" onClick={() => onSelectWorker('')} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-[#343e48] hover:bg-slate-100 transition-colors" aria-label={t('Quitar enfoque')} title={t('Quitar enfoque')}><span aria-hidden="true">✕</span></button>
        </div>
      ) : null}

      <div className="floating-map-controls">
        <button type="button" onClick={() => mapInstanceRef.current?.setZoom((mapInstanceRef.current.getZoom() || 14) + 1)} aria-label={t('Acercar mapa')} title={t('Acercar mapa')} className="map-control-btn"><ZoomIn size={18} aria-hidden="true" /></button>
        <button type="button" onClick={() => mapInstanceRef.current?.setZoom((mapInstanceRef.current.getZoom() || 14) - 1)} aria-label={t('Alejar mapa')} title={t('Alejar mapa')} className="map-control-btn"><ZoomOut size={18} aria-hidden="true" /></button>
        <div className="control-divider" />
        <button type="button" onClick={handleCenterAll} aria-label={t('Centrar en la flota')} title={t('Centrar en la flota')} className="map-control-btn center-btn"><Navigation size={18} aria-hidden="true" /></button>
        {selectedWorker ? (
          <>
            <div className="control-divider" />
            <button
              type="button"
              onClick={() => {
                setFollowSelected((prev) => {
                  const next = !prev;
                  if (next && mapInstanceRef.current) {
                    mapInstanceRef.current.panTo({ lat: selectedWorker.location.latitud, lng: selectedWorker.location.longitud });
                    if ((mapInstanceRef.current.getZoom() || 14) < 16) mapInstanceRef.current.setZoom(16);
                  }
                  return next;
                });
              }}
              aria-label={followSelected ? t('Siguiendo en vivo') : t('Seguir en vivo')}
              title={followSelected ? t('Siguiendo en vivo') : t('Seguir en vivo')}
              className={`map-control-btn ${followSelected ? 'text-[#f78c26]' : ''}`}
            >
              <LocateFixed size={18} aria-hidden="true" />
            </button>
          </>
        ) : null}
        {onRefresh ? <><div className="control-divider" /><button type="button" onClick={onRefresh} disabled={isRefreshing} aria-label={t('Forzar actualización de radar ahora')} title={t('Forzar actualización de radar ahora')} className="map-control-btn"><RotateCw size={17} aria-hidden="true" className={isRefreshing ? 'animate-spin text-[#f78c26]' : ''} /></button></> : null}
      </div>
    </div>
  );
};
