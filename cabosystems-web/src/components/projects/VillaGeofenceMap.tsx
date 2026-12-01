import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { loadGoogleMaps } from '../../lib/googleMapsLoader';
import type { ProjectCopy } from '../../lib/projectAccessCopy';

interface VillaGeofenceMapProps {
  latitude: string;
  longitude: string;
  radiusMeters: string;
  editable: boolean;
  disabled?: boolean;
  copy: ProjectCopy;
  onCoordinatesChange?: (latitude: string, longitude: string) => void;
  onRadiusChange?: (radius: string) => void;
}

const CABO_SAN_LUCAS: google.maps.LatLngLiteral = { lat: 22.8905, lng: -109.9167 };

function numericCoordinates(latitude: string, longitude: string): google.maps.LatLngLiteral | null {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return latitude.trim() && longitude.trim() && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : null;
}

function createGeofencePin(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'pd-geofence-marker is-centered-anchor';
  el.innerHTML = '<span></span>';
  return el;
}

function clearMarker(marker: google.maps.marker.AdvancedMarkerElement | google.maps.Marker | null) {
  if (!marker) return;
  if ('setMap' in marker) marker.setMap(null);
  else marker.map = null;
}

export function VillaGeofenceMap({
  latitude,
  longitude,
  radiusMeters,
  editable,
  disabled = false,
  copy,
  onCoordinatesChange,
  onRadiusChange,
}: VillaGeofenceMapProps) {
  const { language } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.marker.AdvancedMarkerElement | google.maps.Marker | null>(null);
  const markerListenersRef = useRef<google.maps.MapsEventListener[]>([]);
  const circleRef = useRef<google.maps.Circle | null>(null);
  const coordinatesChangeRef = useRef(onCoordinatesChange);
  const initialPositionRef = useRef(numericCoordinates(latitude, longitude));
  const hasFramedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    coordinatesChangeRef.current = onCoordinatesChange;
  }, [onCoordinatesChange]);

  const commitPosition = (position: google.maps.LatLng) => {
    coordinatesChangeRef.current?.(position.lat().toFixed(6), position.lng().toFixed(6));
  };

  useEffect(() => {
    if (!containerRef.current) return;
    let active = true;
    let resizeObserver: ResizeObserver | null = null;
    setReady(false);
    setError('');

    void loadGoogleMaps(language)
      .then(() => {
        if (!active || !containerRef.current) return;
        const initialPosition = initialPositionRef.current;
        const map = new google.maps.Map(containerRef.current, {
          center: initialPosition ?? CABO_SAN_LUCAS,
          zoom: initialPosition ? 17 : 13,
          mapId: import.meta.env.VITE_GOOGLE_MAP_ID || 'DEMO_MAP_ID',
          mapTypeId: google.maps.MapTypeId.ROADMAP,
          colorScheme: google.maps.ColorScheme.LIGHT,
          disableDefaultUI: false,
          zoomControl: true,
          mapTypeControl: true,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          gestureHandling: 'greedy',
          backgroundColor: '#e9eef2',
        });
        mapRef.current = map;
        resizeObserver = new ResizeObserver(() => google.maps.event.trigger(map, 'resize'));
        resizeObserver.observe(containerRef.current);
        setError('');
        setReady(true);
      })
      .catch((mapError) => {
        if (!active) return;
        console.error('Villa geofence map initialization failed:', mapError);
        setError(copy.mapLoadError);
      });

    return () => {
      active = false;
      resizeObserver?.disconnect();
      for (const listener of markerListenersRef.current) listener.remove();
      markerListenersRef.current = [];
      clearMarker(markerRef.current);
      markerRef.current = null;
      circleRef.current?.setMap(null);
      circleRef.current = null;
      mapRef.current = null;
      hasFramedRef.current = false;
      setReady(false);
    };
  }, [copy.mapLoadError, language]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !editable || disabled) return;
    const clickListener = map.addListener('click', (event: google.maps.MapMouseEvent) => {
      if (!event.latLng) return;
      commitPosition(event.latLng);
      map.panTo(event.latLng);
    });
    return () => {
      clickListener.remove();
    };
  }, [disabled, editable, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const position = numericCoordinates(latitude, longitude);

    if (!position) {
      for (const listener of markerListenersRef.current) listener.remove();
      markerListenersRef.current = [];
      clearMarker(markerRef.current);
      markerRef.current = null;
      circleRef.current?.setMap(null);
      circleRef.current = null;
      hasFramedRef.current = false;
      return;
    }

    const parsedRadius = Number(radiusMeters) || 150;
    if (!circleRef.current) {
      circleRef.current = new google.maps.Circle({
        map,
        center: position,
        radius: parsedRadius,
        fillColor: '#f78c26',
        fillOpacity: 0.18,
        strokeColor: '#f78c26',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        clickable: false,
      });
    } else {
      circleRef.current.setCenter(position);
      circleRef.current.setRadius(parsedRadius);
    }

    const canDrag = editable && !disabled;
    if (!markerRef.current) {
      let marker: google.maps.marker.AdvancedMarkerElement | google.maps.Marker;
      if (google.maps.marker?.AdvancedMarkerElement) {
        marker = new google.maps.marker.AdvancedMarkerElement({
          map,
          position,
          title: copy.mapMarkerTitle,
          gmpDraggable: canDrag,
          content: createGeofencePin(),
        });
      } else {
        marker = new google.maps.Marker({
          map,
          position,
          title: copy.mapMarkerTitle,
          draggable: canDrag,
        });
      }
      markerRef.current = marker;
      markerListenersRef.current = [
        marker.addListener('drag', (event: google.maps.MapMouseEvent) => {
          if (event.latLng) circleRef.current?.setCenter(event.latLng);
        }),
        marker.addListener('dragend', (event: google.maps.MapMouseEvent) => {
          if (!event.latLng) return;
          commitPosition(event.latLng);
          map.panTo(event.latLng);
        }),
      ];
    } else {
      const marker = markerRef.current;
      if ('setPosition' in marker) {
        marker.setPosition(position);
        marker.setDraggable(canDrag);
      } else {
        marker.position = position;
        marker.gmpDraggable = canDrag;
      }
    }

    if (!hasFramedRef.current) {
      const bounds = circleRef.current.getBounds();
      if (bounds) {
        map.fitBounds(bounds, 48);
        google.maps.event.addListenerOnce(map, 'idle', () => {
          if ((map.getZoom() ?? 0) > 18) map.setZoom(18);
        });
      }
      hasFramedRef.current = true;
    }
  }, [copy.mapMarkerTitle, disabled, editable, latitude, longitude, radiusMeters, ready]);

  const hasCoordinates = Boolean(numericCoordinates(latitude, longitude));

  return (
    <div className="pd-geofence-map-shell">
      <div ref={containerRef} className="pd-geofence-map" aria-label={copy.mapAriaLabel} />
      {!ready && !error && <div className="pd-map-state">{copy.mapLoading}</div>}
      {error && <div className="pd-map-state pd-map-error">{error}</div>}
      {ready && !hasCoordinates && (
        <div className="pd-map-empty">
          <MapPin size={18} />
          <span>{editable ? copy.mapEmpty : copy.locationNotSet}</span>
        </div>
      )}
      {ready && editable && <p className="pd-map-instruction">{copy.mapInstruction}</p>}
      {editable && (
        <div className="pd-radius-control">
          <label htmlFor="villa-geofence-radius">{copy.geofenceRadius}</label>
          <output htmlFor="villa-geofence-radius">{radiusMeters || 150} m</output>
          <input
            id="villa-geofence-radius"
            type="range"
            min="25"
            max="1000"
            step="25"
            value={Math.min(1000, Math.max(25, Number(radiusMeters) || 150))}
            disabled={disabled}
            onChange={(event) => onRadiusChange?.(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}
