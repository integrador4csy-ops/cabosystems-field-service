import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LocateFixed, Pause, Play, Route, Search, UserRound, Users, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BOTTOM_BAR_HEIGHT, BOTTOM_BAR_MIN_INSET } from '@/constants/NavigationLayout';
import { Colors } from '@/constants/Theme';
import { getFleetMapWorkers, type FleetMapWorker } from '@/lib/fleetMap';
import { AssigneeAvatar } from '@/components/AssigneeAvatar';
import { useLanguage } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import {
  computeAdaptivePlaybackProgress,
  interpolateAlongTimedPath,
  snapTimelineBySegments,
} from '@/lib/trajectoryRouting';

type HistoryPoint = LatLng & { time: number; accuracy: number; speed: number; actividad?: string | null };

interface Props { searchQuery: string; overlayTop: number }

const INITIAL_REGION = { latitude: 23.0626, longitude: -109.7036, latitudeDelta: 0.18, longitudeDelta: 0.18 };

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'CS';
}

function distanceMeters(a: LatLng, b: LatLng) {
  const radius = 6371e3;
  const p1 = a.latitude * Math.PI / 180;
  const p2 = b.latitude * Math.PI / 180;
  const dp = (b.latitude - a.latitude) * Math.PI / 180;
  const dl = (b.longitude - a.longitude) * Math.PI / 180;
  const value = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function stabilize(rows: any[]): HistoryPoint[] {
  const result: HistoryPoint[] = [];
  let anchor: HistoryPoint | null = null;
  for (const row of rows) {
    const point: HistoryPoint = {
      latitude: Number(row.latitud), longitude: Number(row.longitud),
      time: new Date(row.created_at).getTime(), accuracy: Math.min(Math.max(Number(row.precision) || 25, 5), 150),
      speed: Math.max(0, Number(row.velocidad) || 0),
      actividad: row.actividad ?? null,
    };
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || !Number.isFinite(point.time)) continue;
    if (!anchor) { anchor = point; result.push(point); continue; }
    const uncertainty = Math.min(110, Math.max(12, anchor.accuracy, point.accuracy));
    const reliableMovement = point.speed >= 12 ? point.accuracy <= 80 : point.speed >= 2.5 && point.accuracy <= 25;
    if (!reliableMovement && distanceMeters(anchor, point) <= uncertainty) {
      result.push({ ...point, latitude: anchor.latitude, longitude: anchor.longitude });
    } else {
      anchor = point;
      result.push(point);
    }
  }
  return result.filter((point, index) => index === 0 || point.time - result[index - 1].time >= 15_000);
}

function formatTime(time: number, en: boolean) {
  return new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', { hour: 'numeric', minute: '2-digit' }).format(new Date(time));
}

export function MobileRouteHistory({ searchQuery, overlayTop }: Props) {
  const { language } = useLanguage();
  const [mapReady, setMapReady] = useState(false);
  const en = language === 'en';
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const [workers, setWorkers] = useState<FleetMapWorker[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [techSearch, setTechSearch] = useState('');
  const [day, setDay] = useState(() => dateKey(new Date()));
  const [rawPoints, setRawPoints] = useState<HistoryPoint[]>([]);
  const [snappedPoints, setSnappedPoints] = useState<HistoryPoint[] | null>(null);
  const [useRoadSnap, setUseRoadSnap] = useState(true);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1 | 2 | 4>(1);
  const [followPlayback, setFollowPlayback] = useState(true);
  const lastCameraFollowAt = useRef(0);
  const lastPausedStopIdRef = useRef<string | null>(null);

  const points = useMemo(
    () => (useRoadSnap && snappedPoints && snappedPoints.length >= 2 ? snappedPoints : rawPoints),
    [rawPoints, snappedPoints, useRoadSnap]
  );

  const nonAdminWorkers = useMemo(
    () => workers.filter((worker) => worker.profile.rol !== 'admin'),
    [workers]
  );

  const filteredWorkers = useMemo(() => {
    const query = (techSearch || searchQuery).trim().toLocaleLowerCase();
    return query
      ? nonAdminWorkers.filter((worker) => worker.profile.nombre.toLocaleLowerCase().includes(query))
      : nonAdminWorkers;
  }, [nonAdminWorkers, searchQuery, techSearch]);

  const selectedWorker = useMemo(() => {
    return nonAdminWorkers.find(w => w.profile.id === selectedId) || null;
  }, [nonAdminWorkers, selectedId]);

  useEffect(() => { void getFleetMapWorkers().then(setWorkers).catch(() => setWorkers([])); }, []);
  useEffect(() => {
    if (filteredWorkers.length && !filteredWorkers.some(worker => worker.profile.id === selectedId)) setSelectedId(filteredWorkers[0].profile.id);
  }, [filteredWorkers, selectedId]);

  const loadHistory = useCallback(async () => {
    if (!selectedId) { setRawPoints([]); setSnappedPoints(null); setLoading(false); return; }
    setLoading(true); setPlaying(false); setProgress(0); setSnappedPoints(null);
    const start = new Date(`${day}T00:00:00`);
    const end = new Date(`${day}T23:59:59.999`);
    const { data } = await supabase.from('historial_ubicaciones').select('latitud,longitud,precision,velocidad,actividad,created_at')
      .eq('usuario_id', selectedId).gte('created_at', start.toISOString()).lte('created_at', end.toISOString()).order('created_at');
    const stabilized = stabilize(data || []);
    setRawPoints(stabilized);
    setLoading(false);

    if (stabilized.length >= 2) {
      const timedInput = stabilized.map((p) => ({
        lat: p.latitude,
        lng: p.longitude,
        time: p.time,
        speedKmH: p.speed,
        actividad: p.actividad,
      }));
      void snapTimelineBySegments(timedInput).then((res) => {
        if (!res.matched) return;
        setSnappedPoints(
          res.timeline.map((pt) => ({
            latitude: pt.lat,
            longitude: pt.lng,
            time: pt.time,
            accuracy: 10,
            speed: pt.speedKmH ?? 0,
            actividad: pt.actividad ?? null,
          }))
        );
      });
    }
  }, [day, selectedId]);

  const timedPoints = useMemo(
    () => points.map((p) => ({ lat: p.latitude, lng: p.longitude, time: p.time, speedKmH: p.speed, actividad: p.actividad })),
    [points]
  );

  const timelineMeta = useMemo(() => {
    if (points.length < 2) return { segments: [] as Array<{ id: string; leftPct: number; widthPct: number; kind: 'move' | 'stop' | 'prolonged' }>, stops: [] as Array<{ id: string; startTime: number; endTime: number; pct: number; latitude: number; longitude: number }> };
    const start = points[0].time;
    const end = points[points.length - 1].time;
    const span = Math.max(1, end - start);

    const segments: Array<{ id: string; leftPct: number; widthPct: number; kind: 'move' | 'stop' | 'prolonged' }> = [];
    const stops: Array<{ id: string; startTime: number; endTime: number; pct: number; latitude: number; longitude: number }> = [];

    let segStartIdx = 0;
    let segKind: 'move' | 'stop' = distanceMeters(points[0], points[1]) < 25 ? 'stop' : 'move';

    const pushSeg = (fromIdx: number, toIdx: number, kind: 'move' | 'stop') => {
      const sTime = points[fromIdx].time;
      const eTime = points[toIdx].time;
      const dur = eTime - sTime;
      const resolvedKind = kind === 'stop' && dur >= 20 * 60_000 ? 'prolonged' : kind;
      const leftPct = Math.max(0, Math.min(100, ((sTime - start) / span) * 100));
      const rightPct = Math.max(leftPct, Math.min(100, ((eTime - start) / span) * 100));
      segments.push({ id: `seg-${fromIdx}-${toIdx}`, leftPct, widthPct: Math.max(1.5, rightPct - leftPct), kind: resolvedKind });
      if (kind === 'stop' && dur >= 3 * 60_000) {
        stops.push({
          id: `stop-${fromIdx}-${toIdx}`,
          startTime: sTime,
          endTime: eTime,
          pct: leftPct,
          latitude: points[fromIdx].latitude,
          longitude: points[fromIdx].longitude,
        });
      }
    };

    for (let i = 1; i < points.length; i += 1) {
      const stepKind: 'move' | 'stop' = distanceMeters(points[i - 1], points[i]) < 25 ? 'stop' : 'move';
      if (stepKind !== segKind) {
        pushSeg(segStartIdx, i - 1, segKind);
        segStartIdx = i - 1;
        segKind = stepKind;
      }
    }
    pushSeg(segStartIdx, points.length - 1, segKind);

    return { segments, stops };
  }, [points]);

  useEffect(() => { void loadHistory(); }, [loadHistory]);
  useEffect(() => {
    if (!playing || points.length < 2) return;
    const maxProgress = points.length - 1;
    const startTime = points[0].time;
    const endTime = points[maxProgress].time;
    const totalSpan = Math.max(1, endTime - startTime);
    const stepMs = 60;
    const timer = setInterval(() => {
      setProgress((current) => {
        if (current === 0) lastPausedStopIdRef.current = null;
        const prevTime = startTime + totalSpan * (current / maxProgress);
        const next = computeAdaptivePlaybackProgress(timedPoints, current, stepMs, playbackSpeed);
        const nextTime = startTime + totalSpan * (next / maxProgress);

        const hitStop = timelineMeta.stops.find(
          (stop) =>
            stop.startTime > startTime + 30_000 &&
            prevTime < stop.startTime &&
            nextTime >= stop.startTime &&
            lastPausedStopIdRef.current !== stop.id
        );
        if (hitStop) {
          lastPausedStopIdRef.current = hitStop.id;
          setPlaying(false);
          try {
            mapRef.current?.animateCamera({ center: { latitude: hitStop.latitude, longitude: hitStop.longitude }, zoom: 16 }, { duration: 250 });
          } catch {}
          return Math.max(0, Math.min(maxProgress, ((hitStop.startTime - startTime) / totalSpan) * maxProgress));
        }

        if (next >= maxProgress) {
          setPlaying(false);
          return maxProgress;
        }
        return next;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [playbackSpeed, playing, points, timedPoints, timelineMeta.stops]);
  useEffect(() => {
    if (!mapReady || !points.length) return;
    const unique = points.filter((point, index) => index === 0 || point.latitude !== points[index - 1].latitude || point.longitude !== points[index - 1].longitude);
    const timer = setTimeout(() => {
      try {
        if (unique.length === 1) {
          mapRef.current?.animateCamera({ center: unique[0], zoom: 16 }, { duration: 350 });
        } else {
          mapRef.current?.fitToCoordinates(unique, { animated: true, edgePadding: { top: overlayTop + 130, right: 40, bottom: 170, left: 40 } });
        }
      } catch {}
    }, 200);
    return () => clearTimeout(timer);
  }, [mapReady, overlayTop, points]);

  const moveDay = (offset: number) => {
    const next = new Date(`${day}T12:00:00`); next.setDate(next.getDate() + offset); setDay(dateKey(next));
  };
  const playbackState = useMemo(
    () => interpolateAlongTimedPath(timedPoints, progress),
    [progress, timedPoints]
  );
  const speedRounded = Math.round(playbackState.point.speedKmH || 0);
  const playbackStatusText =
    playbackState.point.actividad === 'conduciendo' || speedRounded >= 12
      ? `${en ? 'Driving' : 'Conduciendo'} · ${speedRounded} km/h`
      : playbackState.point.actividad === 'caminando' || speedRounded >= 2.5
        ? `${en ? 'Walking' : 'Caminando'} · ${speedRounded} km/h`
        : en ? 'Stopped' : 'Detenido';
  const playbackIsMoving = speedRounded >= 2.5 || playbackState.point.actividad === 'conduciendo' || playbackState.point.actividad === 'caminando';
  const currentLatLng: LatLng | null = points.length
    ? { latitude: playbackState.point.lat, longitude: playbackState.point.lng }
    : null;
  useEffect(() => {
    if (!mapReady || !playing || !followPlayback || !currentLatLng) return;
    const now = Date.now();
    if (now - lastCameraFollowAt.current < 90) return;
    lastCameraFollowAt.current = now;
    try {
      mapRef.current?.setCamera({ center: currentLatLng, zoom: 16 });
    } catch {}
  }, [currentLatLng, followPlayback, mapReady, playing]);
  const progressTrail: LatLng[] = useMemo(
    () => playbackState.trail.map((pt) => ({ latitude: pt.lat, longitude: pt.lng })),
    [playbackState.trail]
  );
  const bottom = Math.max(insets.bottom, BOTTOM_BAR_MIN_INSET) + BOTTOM_BAR_HEIGHT + 12;

  return <View style={styles.container}>
    <MapView
      provider={PROVIDER_GOOGLE}
      ref={mapRef}
      style={styles.map}
      initialRegion={INITIAL_REGION}
      mapType="standard"
      userInterfaceStyle="light"
      toolbarEnabled={false}
      onPanDrag={() => setFollowPlayback(false)}
      onMapReady={() => setMapReady(true)}
    >
      {progress > 0 && progressTrail.length > 1 ? <Polyline coordinates={progressTrail} strokeColor="rgba(247, 140, 38, 0.85)" strokeWidth={3.5} /> : null}
      {currentLatLng ? <Marker coordinate={currentLatLng} anchor={{ x: 0.5, y: 0.5 }}>
        <View style={styles.personMarker}><UserRound size={19} color="#FFFFFF" strokeWidth={2.2} /></View>
      </Marker> : null}
    </MapView>

    <View style={[styles.filters, { top: overlayTop + 8 }]}>
      <View style={styles.topControlsRow}>
        <View style={styles.dateRow}>
          <Pressable onPress={() => moveDay(-1)} style={styles.dateButton} accessibilityLabel={en ? 'Previous day' : 'Día anterior'}>
            <ChevronLeft size={17} color="#343E48" />
          </Pressable>
          <Text style={styles.dateText}>{day}</Text>
          <Pressable disabled={day >= dateKey(new Date())} onPress={() => moveDay(1)} style={styles.dateButton} accessibilityLabel={en ? 'Next day' : 'Día siguiente'}>
            <ChevronRight size={17} color={day >= dateKey(new Date()) ? '#CBD5E1' : '#343E48'} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => setListOpen(prev => !prev)}
          style={[styles.techTrigger, listOpen && styles.techTriggerActive]}
          accessibilityRole="button"
          accessibilityLabel={en ? 'Select technician' : 'Seleccionar técnico'}
        >
          {selectedWorker ? (
            <AssigneeAvatar
              name={selectedWorker.profile.nombre}
              avatarUrl={selectedWorker.profile.avatar_url}
              size={22}
            />
          ) : (
            <UserRound size={15} color="#f78c26" strokeWidth={2.4} />
          )}
          <Text numberOfLines={1} style={[styles.techTriggerText, listOpen && styles.techTriggerTextActive]}>
            {selectedWorker?.profile?.nombre || (en ? 'Select technician' : 'Seleccionar técnico')}
          </Text>
          {listOpen ? (
            <ChevronUp size={14} color="#f78c26" />
          ) : (
            <ChevronDown size={14} color="#343E48" />
          )}
        </Pressable>
      </View>

      {listOpen && (
        <View style={styles.checklistCard}>
          <View style={styles.checklistHeader}>
            <View style={styles.checklistHeaderLeft}>
              <View style={styles.checklistIconCircle}>
                <Users size={14} color="#f78c26" strokeWidth={2.4} />
              </View>
              <Text style={styles.checklistTitle}>{en ? 'Technicians' : 'Técnicos'}</Text>
            </View>
            <View style={styles.checklistBadge}>
              <Text style={styles.checklistBadgeText}>{filteredWorkers.length}</Text>
            </View>
          </View>
          <View style={styles.checklistSearchBox}>
            <Search size={14} color="#64748B" />
            <TextInput
              value={techSearch}
              onChangeText={setTechSearch}
              placeholder={en ? 'Search technician...' : 'Buscar técnico...'}
              placeholderTextColor="#94A3B8"
              style={styles.checklistSearchInput}
              returnKeyType="search"
            />
            {techSearch.length > 0 && (
              <Pressable onPress={() => setTechSearch('')} hitSlop={8}>
                <X size={14} color="#64748B" />
              </Pressable>
            )}
          </View>
          <ScrollView
            nestedScrollEnabled
            style={styles.checklistScroll}
            contentContainerStyle={styles.checklistScrollContent}
            showsVerticalScrollIndicator={filteredWorkers.length > 4}
          >
            {filteredWorkers.map(worker => {
              const isSelected = selectedId === worker.profile.id;
              const name = worker.profile.nombre;
              return (
                <Pressable
                  key={worker.profile.id}
                  onPress={() => {
                    setSelectedId(worker.profile.id);
                    setListOpen(false);
                  }}
                  style={[styles.checklistItem, isSelected && styles.checklistItemActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <AssigneeAvatar
                    name={name}
                    avatarUrl={worker.profile.avatar_url}
                    size={30}
                  />
                  <Text numberOfLines={1} style={[styles.checklistItemText, isSelected && styles.checklistItemTextActive]}>
                    {name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>

    {loading ? <View style={styles.empty}><ActivityIndicator color={Colors.primary} /></View> : !points.length ? <View style={styles.empty}><Route size={24} color={Colors.primary} /><Text style={styles.emptyTitle}>{en ? 'No route recorded' : 'Sin ruta registrada'}</Text><Text style={styles.emptyText}>{en ? 'Choose another technician or date.' : 'Selecciona otro técnico o fecha.'}</Text></View> : null}

    {points.length ? <View style={[styles.playbackWrap, { bottom }]}>
      <View style={[styles.statusBadge, playbackIsMoving && styles.statusBadgeMoving]}>
        <Text style={[styles.statusBadgeText, playbackIsMoving && styles.statusBadgeTextMoving]}>{playbackStatusText}</Text>
      </View>
      <View style={styles.playback}>
      <Pressable onPress={() => { if (progress >= points.length - 1) { lastPausedStopIdRef.current = null; setProgress(0); } setPlaying(value => { const next = !value; if (next) setFollowPlayback(true); return next; }); }} style={styles.playButton}>{playing ? <Pause size={16} color="#FFFFFF" /> : <Play size={16} color="#FFFFFF" />}</Pressable>
      <Text style={styles.time} numberOfLines={1}>{formatTime(playbackState.point.time, en)}</Text>
      <View style={styles.trackWrap}>
        <View style={styles.track}>
          {timelineMeta.segments.map((seg) => (
            <View
              key={seg.id}
              style={[
                styles.segment,
                seg.kind === 'move' ? styles.segmentMove : seg.kind === 'prolonged' ? styles.segmentProlonged : styles.segmentStop,
                { left: `${seg.leftPct}%`, width: `${seg.widthPct}%` },
              ]}
            />
          ))}
        </View>
        {timelineMeta.stops.map((stop) => (
          <Pressable
            key={stop.id}
            hitSlop={8}
            onPress={() => {
              setPlaying(false);
              lastPausedStopIdRef.current = stop.id;
              const startT = points[0].time;
              const endT = points[points.length - 1].time;
              const span = Math.max(1, endT - startT);
              setProgress(((stop.startTime - startT) / span) * (points.length - 1));
              try {
                mapRef.current?.animateCamera({ center: { latitude: stop.latitude, longitude: stop.longitude }, zoom: 16 }, { duration: 250 });
              } catch {}
            }}
            style={[styles.stopDot, { left: `${stop.pct}%` }]}
          />
        ))}
        <View style={[styles.thumb, { left: `${points.length < 2 ? 100 : (Math.min(progress, points.length - 1) / (points.length - 1)) * 100}%` }]} />
      </View>
      <Text style={styles.time} numberOfLines={1}>{formatTime(points[points.length - 1].time, en)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={en ? 'Follow technician' : 'Seguir al técnico'}
        onPress={() => {
          setFollowPlayback((prev) => {
            const next = !prev;
            if (next && currentLatLng) {
              try { mapRef.current?.animateCamera({ center: currentLatLng, zoom: 16 }, { duration: 250 }); } catch {}
            }
            return next;
          });
        }}
        style={[styles.snapChip, followPlayback && styles.snapChipActive]}
      >
        <LocateFixed size={13} color={followPlayback ? '#C2410C' : '#64748B'} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={en ? 'Playback speed' : 'Velocidad de reproducción'}
        onPress={() => {
          const speeds: Array<0.5 | 1 | 2 | 4> = [0.5, 1, 2, 4];
          setPlaybackSpeed((prev) => speeds[(speeds.indexOf(prev) + 1) % speeds.length]);
        }}
        style={styles.speedChip}
      >
        <Text style={styles.speedChipText}>{playbackSpeed}x</Text>
      </Pressable>
      {snappedPoints && snappedPoints.length >= 2 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={en ? 'Toggle road match' : 'Ajustar a calles'}
          onPress={() => {
            setPlaying(false);
            setProgress(0);
            setUseRoadSnap((prev) => !prev);
          }}
          style={[styles.snapChip, useRoadSnap && styles.snapChipActive]}
        >
          <Route size={12} color={useRoadSnap ? '#C2410C' : '#64748B'} />
        </Pressable>
      ) : null}
    </View>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFill, flex: 1, width: '100%', height: '100%', backgroundColor: '#E9EEF2' },
  map: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  filters: { position: 'absolute', left: 12, right: 12, gap: 7, zIndex: 30 },
  topControlsRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dateRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.96)', borderWidth: 1, borderColor: 'rgba(52,62,72,0.12)', overflow: 'hidden', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 3 },
  dateButton: { width: 34, height: 36, alignItems: 'center', justifyContent: 'center' },
  dateText: { minWidth: 84, fontFamily: 'Outfit_600SemiBold', fontSize: 11.5, color: '#343E48', textAlign: 'center' },
  techTrigger: { flex: 1, height: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.96)', borderWidth: 1, borderColor: 'rgba(52,62,72,0.12)', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 3 },
  techTriggerActive: { backgroundColor: '#FFF7ED', borderColor: '#F78C26' },
  techTriggerText: { flex: 1, fontFamily: 'Outfit_600SemiBold', fontSize: 12, color: '#343E48' },
  techTriggerTextActive: { color: '#C2410C' },
  checklistCard: { borderRadius: 14, borderWidth: 1, borderColor: 'rgba(52,62,72,0.12)', backgroundColor: '#FFFFFF', overflow: 'hidden', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 10, elevation: 6 },
  checklistSearchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 10, marginTop: 8, marginBottom: 4, paddingHorizontal: 12, height: 36, borderRadius: 999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
  checklistSearchInput: { flex: 1, fontFamily: 'Outfit_400Regular', fontSize: 13, color: '#0F172A', paddingVertical: 0 },
  checklistHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(52,62,72,0.08)', backgroundColor: '#FAFAFB' },
  checklistHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  checklistIconCircle: { width: 24, height: 24, borderRadius: 6, backgroundColor: 'rgba(247,140,38,0.12)', alignItems: 'center', justifyContent: 'center' },
  checklistTitle: { fontFamily: 'Outfit_700Bold', fontSize: 13, color: '#000000' },
  checklistBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(52,62,72,0.08)' },
  checklistBadgeText: { fontFamily: 'Outfit_600SemiBold', fontSize: 11, color: '#343E48' },
  checklistScroll: { maxHeight: 220 },
  checklistScrollContent: { paddingVertical: 4 },
  checklistItem: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10, paddingHorizontal: 14 },
  checklistItemActive: { backgroundColor: '#FFF7ED' },
  avatarCircle: { width: 30, height: 30, borderRadius: 15, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(52,62,72,0.08)' },
  avatarCircleActive: { backgroundColor: 'rgba(247,140,38,0.18)' },
  avatarLetter: { color: '#343E48', fontFamily: 'Outfit_700Bold', fontSize: 11.5 },
  avatarLetterActive: { color: '#f78c26' },
  checklistItemText: { flex: 1, color: '#343E48', fontFamily: 'Outfit_500Medium', fontSize: 13.5 },
  checklistItemTextActive: { color: '#000000', fontFamily: 'Outfit_700Bold' },
  personMarker: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: Colors.primary, elevation: 5 },
  empty: { position: 'absolute', top: '42%', left: 40, right: 40, alignItems: 'center', gap: 6, borderRadius: 16, padding: 18, backgroundColor: 'rgba(255,255,255,0.94)' },
  emptyTitle: { fontFamily: 'Outfit_700Bold', fontSize: 14, color: '#1E293B' },
  emptyText: { fontFamily: 'Outfit_400Regular', fontSize: 12, color: '#64748B' },
  playbackWrap: { position: 'absolute', left: 12, right: 12, gap: 6, alignItems: 'flex-start' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.95)', borderWidth: 1, borderColor: '#E2E8F0', elevation: 3 },
  statusBadgeMoving: { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' },
  statusBadgeText: { fontFamily: 'Outfit_600SemiBold', fontSize: 11, color: '#334155' },
  statusBadgeTextMoving: { color: '#C2410C' },
  playback: { width: '100%', minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 999, paddingHorizontal: 8, backgroundColor: 'rgba(255,255,255,0.96)', elevation: 5 },
  playButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: Colors.primary },
  time: { minWidth: 50, fontFamily: 'Outfit_600SemiBold', fontSize: 10, color: '#475569', textAlign: 'center', flexShrink: 0 },
  trackWrap: { flex: 1, height: 22, justifyContent: 'center', position: 'relative' },
  track: { width: '100%', height: 7, overflow: 'hidden', borderRadius: 999, backgroundColor: '#E2E8F0', position: 'relative' },
  segment: { position: 'absolute', top: 0, bottom: 0 },
  segmentMove: { backgroundColor: Colors.primary },
  segmentStop: { backgroundColor: '#CBD5E1' },
  segmentProlonged: { backgroundColor: '#FDE68A' },
  stopDot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#334155', borderWidth: 2, borderColor: '#FFFFFF', marginLeft: -5, zIndex: 3, elevation: 2 },
  thumb: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: Colors.primary, borderWidth: 2, borderColor: '#FFFFFF', marginLeft: -7, zIndex: 4, elevation: 3 },
  snapChip: { width: 32, height: 32, borderRadius: 9, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' },
  snapChipActive: { borderColor: '#FED7AA', backgroundColor: '#FFF7ED' },
  speedChip: { minWidth: 36, height: 30, paddingHorizontal: 6, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' },
  speedChipText: { fontFamily: 'Outfit_700Bold', fontSize: 11, color: '#334155' },
});
