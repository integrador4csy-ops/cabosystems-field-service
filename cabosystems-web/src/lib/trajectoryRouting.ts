import { supabase } from './supabase';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface TimedLatLngPoint extends LatLngPoint {
  time: number;
  speedKmH?: number;
  actividad?: string | null;
}

export interface PredictedRoute {
  origin: LatLngPoint;
  destination: LatLngPoint;
  coordinates: LatLngPoint[];
  distanceMeters: number;
  durationSeconds: number;
  provider: 'google' | 'osrm' | 'direct';
  computedAt: number;
}

export interface WorkerDestination {
  workerId: string;
  taskId: string;
  taskTitle: string;
  taskStatus: 'en_proceso' | 'pendiente';
  projectId: string;
  projectLabel: string;
  lat: number;
  lng: number;
}

const OSRM_BASE = 'https://router.project-osrm.org';
const snapCache = new Map<string, LatLngPoint[]>();
const routeCache = new Map<string, PredictedRoute>();

export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371e3;
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dp = ((b.lat - a.lat) * Math.PI) / 180;
  const dl = ((b.lng - a.lng) * Math.PI) / 180;
  const val = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(val), Math.sqrt(1 - val));
}

export function projectKinematicPosition(
  lat: number,
  lng: number,
  speedKmH: number | null | undefined,
  headingDeg: number | null | undefined,
  elapsedSeconds: number
): LatLngPoint {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    typeof speedKmH !== 'number' ||
    !Number.isFinite(speedKmH) ||
    speedKmH < 6 ||
    typeof headingDeg !== 'number' ||
    !Number.isFinite(headingDeg) ||
    elapsedSeconds <= 0
  ) {
    return { lat, lng };
  }

  // Smoothly damp forward extrapolation after 5s and cap at 120m so stale pings never overshoot.
  const effectiveSeconds = Math.min(elapsedSeconds, 5) + Math.max(0, Math.min(elapsedSeconds - 5, 5)) * 0.45;
  const rawMeters = (speedKmH / 3.6) * effectiveSeconds;
  const distanceMeters = Math.min(120, Math.max(0, rawMeters));
  if (distanceMeters < 1) return { lat, lng };

  const radHeading = (headingDeg * Math.PI) / 180;
  const metersPerLatDeg = 111319.49;
  const metersPerLngDeg = Math.max(111319.49 * Math.cos((lat * Math.PI) / 180), 1000);
  const dLat = (distanceMeters * Math.cos(radHeading)) / metersPerLatDeg;
  const dLng = (distanceMeters * Math.sin(radHeading)) / metersPerLngDeg;

  return { lat: lat + dLat, lng: lng + dLng };
}

function projectToSegmentMeters(p: LatLngPoint, a: LatLngPoint, b: LatLngPoint) {
  const cosLat = Math.max(Math.cos((p.lat * Math.PI) / 180), 0.1);
  const kx = 111319.49 * cosLat;
  const ky = 111319.49;

  const ax = a.lng * kx;
  const ay = a.lat * ky;
  const bx = b.lng * kx;
  const by = b.lat * ky;
  const px = p.lng * kx;
  const py = p.lat * ky;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.001) {
    const dist = Math.hypot(px - ax, py - ay);
    return { distance: dist, lat: a.lat, lng: a.lng, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return {
    distance: Math.hypot(px - projX, py - projY),
    lat: projY / ky,
    lng: projX / kx,
    t,
  };
}

export function locateOnPolyline(point: LatLngPoint, polyline: LatLngPoint[]) {
  if (polyline.length === 0) {
    return { distanceMeters: Infinity, snapped: point, remainingMeters: 0, segmentIndex: 0 };
  }
  if (polyline.length === 1) {
    const d = haversineDistanceMeters(point, polyline[0]);
    return { distanceMeters: d, snapped: polyline[0], remainingMeters: d, segmentIndex: 0 };
  }

  let bestDist = Infinity;
  let bestPoint = polyline[0];
  let bestSegment = 0;

  for (let i = 0; i < polyline.length - 1; i += 1) {
    const proj = projectToSegmentMeters(point, polyline[i], polyline[i + 1]);
    if (proj.distance < bestDist) {
      bestDist = proj.distance;
      bestPoint = { lat: proj.lat, lng: proj.lng };
      bestSegment = i;
    }
  }

  let remainingMeters = haversineDistanceMeters(bestPoint, polyline[bestSegment + 1]);
  for (let i = bestSegment + 1; i < polyline.length - 1; i += 1) {
    remainingMeters += haversineDistanceMeters(polyline[i], polyline[i + 1]);
  }

  return {
    distanceMeters: bestDist,
    snapped: bestPoint,
    remainingMeters: Math.round(remainingMeters),
    segmentIndex: bestSegment,
  };
}

export function advanceAlongPolyline(
  origin: LatLngPoint,
  polyline: LatLngPoint[],
  metersToAdvance: number
): LatLngPoint | null {
  if (polyline.length < 2 || metersToAdvance <= 0) return null;
  const loc = locateOnPolyline(origin, polyline);
  if (loc.distanceMeters > 80) return null;

  let remaining = Math.min(metersToAdvance, 140);
  let curr = loc.snapped;
  for (let i = loc.segmentIndex + 1; i < polyline.length; i += 1) {
    const next = polyline[i];
    const segLen = haversineDistanceMeters(curr, next);
    if (segLen <= 0.5) {
      curr = next;
      continue;
    }
    if (remaining <= segLen) {
      const frac = remaining / segLen;
      return {
        lat: curr.lat + (next.lat - curr.lat) * frac,
        lng: curr.lng + (next.lng - curr.lng) * frac,
      };
    }
    remaining -= segLen;
    curr = next;
  }
  return polyline[polyline.length - 1];
}

export function shouldRecomputeRoute(
  existing: PredictedRoute | undefined,
  origin: LatLngPoint,
  destination: LatLngPoint,
  now = Date.now()
): boolean {
  if (!existing) return true;
  if (haversineDistanceMeters(existing.destination, destination) > 40) return true;
  if (now - existing.computedAt >= 180_000) return true;
  if (existing.provider === 'direct' && now - existing.computedAt >= 30_000) return true;
  const loc = locateOnPolyline(origin, existing.coordinates);
  return loc.distanceMeters > 120;
}

export function estimateRemainingEtaSeconds(
  remainingMeters: number,
  speedKmH?: number | null,
  fallbackDurationSeconds?: number,
  totalRouteMeters?: number
): number {
  if (remainingMeters <= 60) return 0;
  if (
    typeof fallbackDurationSeconds === 'number' &&
    fallbackDurationSeconds > 0 &&
    typeof totalRouteMeters === 'number' &&
    totalRouteMeters > 100
  ) {
    const ratio = Math.min(1.2, Math.max(0.05, remainingMeters / totalRouteMeters));
    return Math.max(60, Math.round(fallbackDurationSeconds * ratio));
  }
  const effectiveSpeedMps =
    typeof speedKmH === 'number' && speedKmH >= 10
      ? Math.min(25, speedKmH / 3.6)
      : 11.1; // ~40 km/h urban Cabo fallback
  return Math.max(60, Math.round(remainingMeters / effectiveSpeedMps));
}

export function formatEtaLabel(seconds: number, en = false): string {
  if (seconds <= 60) return en ? '< 1 min' : '< 1 min';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `~${h} h ${m} min` : `~${h} h`;
}

export function estimatePlaybackDurationMs(points: TimedLatLngPoint[]): number {
  if (points.length < 2) return 8_000;
  let totalDist = 0;
  let movingTimeMs = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dist = haversineDistanceMeters(points[i - 1], points[i]);
    const dt = Math.max(0, points[i].time - points[i - 1].time);
    totalDist += dist;
    // Ignore long stationary pauses (> 15 min on a single segment) when estimating driving time
    if (dist >= 5 && dt <= 15 * 60 * 1000) {
      movingTimeMs += dt;
    }
  }
  const distanceDrivenMs = totalDist * 4.5;
  const timeDrivenMs = movingTimeMs / 45;
  const blended = Math.round((distanceDrivenMs + timeDrivenMs) / 2);
  return Math.min(110_000, Math.max(8_000, blended));
}

export function computeAdaptivePlaybackProgress(
  points: TimedLatLngPoint[],
  currentProgress: number,
  dtFrameMs: number,
  speed: number
): number {
  if (points.length < 2) return currentProgress;
  const maxProgress = points.length - 1;
  const startTime = points[0].time;
  const endTime = points[maxProgress].time;
  const totalSpan = endTime - startTime;
  if (totalSpan <= 0) {
    const baseMs = estimatePlaybackDurationMs(points);
    return Math.min(maxProgress, currentProgress + (dtFrameMs / (baseMs / speed)) * maxProgress);
  }

  const clamped = Math.max(0, Math.min(maxProgress, currentProgress));
  let currentTime = startTime + totalSpan * (clamped / maxProgress);
  let idx = 0;
  while (idx < maxProgress - 1 && points[idx + 1].time <= currentTime) {
    idx += 1;
  }

  let remainingFrameMs = Math.max(0, dtFrameMs * speed);
  let steps = 0;
  while (remainingFrameMs > 0.001 && idx < maxProgress && steps < 64) {
    steps += 1;
    const a = points[idx];
    const b = points[idx + 1];
    const segTime = b.time - a.time;
    if (segTime <= 0) {
      idx += 1;
      continue;
    }

    const segDist = haversineDistanceMeters(a, b);
    const avgSegSpeed = ((a.speedKmH || 0) + (b.speedKmH || 0)) / 2;
    const isStationary =
      segDist < 25 &&
      ((a.actividad === 'detenido' && b.actividad === 'detenido' && avgSegSpeed < 2) ||
        (segDist < 2 && segTime >= 60_000));

    let segPlaybackMs: number;
    if (isStationary) {
      // Parked/stationary segment: glide through quickly (~0.4s to ~2.2s at 1x)
      segPlaybackMs = Math.min(2_200, Math.max(400, (segTime / 3_600_000) * 350));
    } else {
      // Moving segment: ~1 real minute = 1 second at 1x (60,000 ms -> 1,000 ms)
      segPlaybackMs = Math.max(8, Math.min(90_000, segTime / 60));
    }

    const remainingSegTime = Math.max(0, b.time - currentTime);
    const msNeeded = (remainingSegTime / segTime) * segPlaybackMs;
    if (remainingFrameMs <= msNeeded) {
      currentTime += (remainingFrameMs / segPlaybackMs) * segTime;
      remainingFrameMs = 0;
      break;
    }

    currentTime = b.time;
    remainingFrameMs -= msNeeded;
    idx += 1;
  }

  return Math.min(maxProgress, ((currentTime - startTime) / totalSpan) * maxProgress);
}

export function interpolateAlongTimedPath(
  points: TimedLatLngPoint[],
  progress: number
): { point: TimedLatLngPoint; trail: LatLngPoint[] } {
  if (points.length === 0) {
    return { point: { lat: 0, lng: 0, time: Date.now() }, trail: [] };
  }
  if (points.length === 1) {
    return { point: points[0], trail: [{ lat: points[0].lat, lng: points[0].lng }] };
  }
  const maxProgress = points.length - 1;
  const clamped = Math.max(0, Math.min(maxProgress, progress));
  if (clamped <= 0) {
    return { point: points[0], trail: [{ lat: points[0].lat, lng: points[0].lng }] };
  }
  if (clamped >= maxProgress) {
    return {
      point: points[maxProgress],
      trail: points.map(({ lat, lng }) => ({ lat, lng })),
    };
  }

  const startTime = points[0].time;
  const endTime = points[maxProgress].time;
  const totalSpan = endTime - startTime;

  if (totalSpan <= 0) {
    const idx = Math.floor(clamped);
    const frac = clamped - idx;
    const baseTrail = points.slice(0, idx + 1).map(({ lat, lng }) => ({ lat, lng }));
    if (idx >= maxProgress || frac <= 0.001) {
      return { point: points[idx], trail: baseTrail };
    }
    const a = points[idx];
    const b = points[idx + 1];
    const interpolated: TimedLatLngPoint = {
      lat: a.lat + (b.lat - a.lat) * frac,
      lng: a.lng + (b.lng - a.lng) * frac,
      time: a.time,
    };
    baseTrail.push({ lat: interpolated.lat, lng: interpolated.lng });
    return { point: interpolated, trail: baseTrail };
  }

  // Interpolate by real clock time so slider timestamp and map position always match the timeline
  const targetTime = startTime + totalSpan * (clamped / maxProgress);
  let idx = 0;
  while (idx < maxProgress - 1 && points[idx + 1].time < targetTime) {
    idx += 1;
  }
  const a = points[idx];
  const b = points[idx + 1];
  const segSpan = Math.max(1, b.time - a.time);
  const frac = Math.max(0, Math.min(1, (targetTime - a.time) / segSpan));
  const interpolated: TimedLatLngPoint = {
    lat: a.lat + (b.lat - a.lat) * frac,
    lng: a.lng + (b.lng - a.lng) * frac,
    time: Math.round(targetTime),
    speedKmH: Math.round(((a.speedKmH || 0) + ((b.speedKmH || 0) - (a.speedKmH || 0)) * frac) * 10) / 10,
    actividad: frac < 0.5 ? (a.actividad ?? b.actividad ?? null) : (b.actividad ?? a.actividad ?? null),
  };
  const trail = points.slice(0, idx + 1).map(({ lat, lng }) => ({ lat, lng }));
  trail.push({ lat: interpolated.lat, lng: interpolated.lng });
  return { point: interpolated, trail };
}

function cacheInsert<T>(map: Map<string, T>, key: string, value: T, limit = 60) {
  if (map.size >= limit) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, value);
}

function downsampleForMatch(points: LatLngPoint[], maxPoints = 80): LatLngPoint[] {
  const deduped: LatLngPoint[] = [];
  for (const pt of points) {
    const prev = deduped[deduped.length - 1];
    if (!prev || haversineDistanceMeters(prev, pt) >= 18) {
      deduped.push(pt);
    }
  }
  if (deduped.length <= maxPoints) return deduped;
  const sampled: LatLngPoint[] = [deduped[0]];
  const step = (deduped.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i += 1) {
    sampled.push(deduped[Math.round(i * step)]);
  }
  sampled.push(deduped[deduped.length - 1]);
  return sampled;
}

function hasLargeSegmentJump(coords: LatLngPoint[], maxJumpMeters = 180): boolean {
  for (let i = 1; i < coords.length; i += 1) {
    if (haversineDistanceMeters(coords[i - 1], coords[i]) > maxJumpMeters) {
      return true;
    }
  }
  return false;
}

async function routeWaypointsAlongRoads(waypoints: LatLngPoint[]): Promise<LatLngPoint[] | null> {
  if (waypoints.length < 2) return null;
  const CHUNK_SIZE = 25;
  const stitched: LatLngPoint[] = [];

  for (let start = 0; start < waypoints.length - 1; start += CHUNK_SIZE - 1) {
    const chunk = waypoints.slice(start, start + CHUNK_SIZE);
    if (chunk.length < 2) break;
    const coordsStr = chunk.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const url = `${OSRM_BASE}/route/v1/driving/${coordsStr}?overview=full&geometries=geojson&steps=false`;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), 7000) : null;
    try {
      const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (timeout) clearTimeout(timeout);
      if (!response.ok) return null;
      const data = (await response.json()) as {
        code?: string;
        routes?: Array<{ geometry?: { coordinates?: [number, number][] } }>;
      };
      const coords = data.routes?.[0]?.geometry?.coordinates;
      if (data.code !== 'Ok' || !coords?.length) return null;
      for (const [lng, lat] of coords) {
        const prev = stitched[stitched.length - 1];
        if (!prev || haversineDistanceMeters(prev, { lat, lng }) >= 3) {
          stitched.push({ lat, lng });
        }
      }
    } catch {
      if (timeout) clearTimeout(timeout);
      return null;
    }
  }

  return stitched.length >= 2 ? stitched : null;
}

export async function snapPathToRoads(points: LatLngPoint[]): Promise<{ coordinates: LatLngPoint[]; matched: boolean }> {
  if (points.length < 2) return { coordinates: points, matched: false };

  const sampled = downsampleForMatch(points, 80);
  if (sampled.length < 2) return { coordinates: points, matched: false };

  const first = sampled[0];
  const last = sampled[sampled.length - 1];
  const cacheKey = `${sampled.length}:${first.lat.toFixed(4)},${first.lng.toFixed(4)}->${last.lat.toFixed(4)},${last.lng.toFixed(4)}`;
  const cached = snapCache.get(cacheKey);
  if (cached) return { coordinates: cached, matched: true };

  try {
    // Prefer Google Directions first when Google Maps JS is loaded (accurate, fast, works with or without intermediate points)
    const googleSnapped = await fetchGoogleSnappedSegment(downsampleForMatch(points, 25));
    if (googleSnapped && googleSnapped.length >= 2) {
      cacheInsert(snapCache, cacheKey, googleSnapped);
      return { coordinates: googleSnapped, matched: true };
    }

    // Fallback to OSRM /match for dense GPS traces, or OSRM /route for sparse hops
    if (sampled.length >= 4) {
      const coordsStr = sampled.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
      const radiusesStr = sampled.map(() => '100').join(';');
      const url = `${OSRM_BASE}/match/v1/driving/${coordsStr}?overview=full&geometries=geojson&gaps=split&tidy=true&radiuses=${radiusesStr}`;

      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeout = controller ? setTimeout(() => controller.abort(), 7000) : null;
      const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (timeout) clearTimeout(timeout);

      if (response.ok) {
        const data = (await response.json()) as {
          code?: string;
          matchings?: Array<{ geometry?: { coordinates?: [number, number][] } }>;
        };
        if (data.code === 'Ok' && data.matchings && data.matchings.length >= 1) {
          const snapped: LatLngPoint[] = [];
          for (const matching of data.matchings) {
            const coords = matching.geometry?.coordinates || [];
            for (const [lng, lat] of coords) {
              const prev = snapped[snapped.length - 1];
              if (!prev || haversineDistanceMeters(prev, { lat, lng }) >= 3) {
                snapped.push({ lat, lng });
              }
            }
          }
          if (snapped.length >= 2 && !hasLargeSegmentJump(snapped)) {
            cacheInsert(snapCache, cacheKey, snapped);
            return { coordinates: snapped, matched: true };
          }
        }
      }
    }

    const routed = await routeWaypointsAlongRoads(downsampleForMatch(points, 45));
    if (routed && routed.length >= 2) {
      cacheInsert(snapCache, cacheKey, routed);
      return { coordinates: routed, matched: true };
    }
    return { coordinates: points, matched: false };
  } catch {
    return { coordinates: points, matched: false };
  }
}

export async function snapTimelineBySegments(
  timeline: TimedLatLngPoint[]
): Promise<{ timeline: TimedLatLngPoint[]; matched: boolean }> {
  if (timeline.length < 2) return { timeline, matched: false };

  // Split into contiguous moving trips and stationary dwells so each trip snaps independently
  type Segment = { moving: boolean; points: TimedLatLngPoint[] };
  const segments: Segment[] = [];
  let current: TimedLatLngPoint[] = [timeline[0]];
  let currentMoving = false;

  for (let i = 1; i < timeline.length; i += 1) {
    const prev = timeline[i - 1];
    const pt = timeline[i];
    const dist = haversineDistanceMeters(prev, pt);
    // Any hop >= 25 m is real movement, even if both stop endpoints were marked 'detenido'
    const isStepMoving = dist >= 25;

    if (i === 1) {
      currentMoving = isStepMoving;
      current.push(pt);
      continue;
    }

    if (isStepMoving === currentMoving) {
      current.push(pt);
    } else {
      segments.push({ moving: currentMoving, points: current });
      currentMoving = isStepMoving;
      // Include transition boundary point so each moving trip starts/ends at exact stop coordinates
      current = [prev, pt];
    }
  }
  segments.push({ moving: currentMoving, points: current });

  const stitched: TimedLatLngPoint[] = [];
  let anyMatched = false;

  for (const seg of segments) {
    let segPoints = seg.points;
    if (seg.moving && seg.points.length >= 2) {
      const result = await snapPathToRoads(seg.points);
      if (result.matched && result.coordinates.length >= 2) {
        segPoints = alignTimestampsToSnappedPath(seg.points, result.coordinates);
        anyMatched = true;
      }
    }

    for (const pt of segPoints) {
      const last = stitched[stitched.length - 1];
      if (!last) {
        stitched.push(pt);
        continue;
      }
      if (pt.time < last.time) continue;
      if (pt.time === last.time && haversineDistanceMeters(last, pt) < 3) continue;
      stitched.push(pt);
    }
  }

  return {
    timeline: stitched.length >= 2 ? stitched : timeline,
    matched: anyMatched,
  };
}

export function alignTimestampsToSnappedPath(
  original: TimedLatLngPoint[],
  snapped: LatLngPoint[]
): TimedLatLngPoint[] {
  if (original.length === 0 || snapped.length === 0) return original;
  if (snapped.length === 1) {
    return [{ lat: snapped[0].lat, lng: snapped[0].lng, time: original[0].time }];
  }

  // Precompute cumulative road distance along the snapped polyline
  const cumDist: number[] = [0];
  for (let i = 1; i < snapped.length; i += 1) {
    cumDist.push(cumDist[i - 1] + haversineDistanceMeters(snapped[i - 1], snapped[i]));
  }

  // Map each original GPS point monotonically to its nearest snapped road point
  const snappedIdxForOrig: number[] = new Array(original.length).fill(0);
  let sCursor = 0;
  for (let j = 0; j < original.length; j += 1) {
    if (j === 0) {
      snappedIdxForOrig[j] = 0;
      continue;
    }
    if (j === original.length - 1) {
      snappedIdxForOrig[j] = snapped.length - 1;
      continue;
    }
    const stepDist = haversineDistanceMeters(original[j - 1], original[j]);
    if (stepDist < 20) {
      snappedIdxForOrig[j] = sCursor;
      continue;
    }
    let bestIdx = sCursor;
    let bestDist = haversineDistanceMeters(original[j], snapped[sCursor]);
    const maxRoadSpan = Math.max(stepDist * 2.5, 2_000);
    for (let s = sCursor + 1; s < snapped.length; s += 1) {
      if (cumDist[s] - cumDist[sCursor] > maxRoadSpan && bestDist <= 120) break;
      const d = haversineDistanceMeters(original[j], snapped[s]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = s;
      }
      // Stop early once we clearly reached this waypoint and start moving away
      if (bestDist <= 35 && d > bestDist + 40) break;
    }
    sCursor = bestIdx;
    snappedIdxForOrig[j] = bestIdx;
  }

  // Build aligned timeline with smooth distance-proportional timestamps across snapped segments
  const aligned: TimedLatLngPoint[] = [
    {
      lat: snapped[0].lat,
      lng: snapped[0].lng,
      time: original[0].time,
      speedKmH: original[0].speedKmH,
      actividad: original[0].actividad,
    },
  ];

  let prevOrigIdx = 0;
  for (let j = 1; j < original.length; j += 1) {
    const sA = snappedIdxForOrig[prevOrigIdx];
    const sB = snappedIdxForOrig[j];
    const origA = original[prevOrigIdx];
    const origB = original[j];

    if (sB === sA) {
      // Stationary dwell at the same road coordinate (e.g. parked 00:00 -> 06:15 or 06:58 -> 16:58)
      if (origB.time > aligned[aligned.length - 1].time) {
        const lastPt = aligned[aligned.length - 1];
        if (
          aligned.length >= 2 &&
          aligned[aligned.length - 2].lat === lastPt.lat &&
          aligned[aligned.length - 2].lng === lastPt.lng
        ) {
          lastPt.time = origB.time;
          lastPt.speedKmH = origB.speedKmH ?? 0;
          lastPt.actividad = origB.actividad ?? 'detenido';
        } else {
          aligned.push({
            lat: snapped[sB].lat,
            lng: snapped[sB].lng,
            time: origB.time,
            speedKmH: origB.speedKmH ?? 0,
            actividad: origB.actividad ?? 'detenido',
          });
        }
      }
      prevOrigIdx = j;
      continue;
    }

    const spanDist = cumDist[sB] - cumDist[sA];
    const startTime = Math.max(aligned[aligned.length - 1].time, origA.time);
    const endTime = Math.max(startTime, origB.time);
    const spanHours = (endTime - startTime) / 3_600_000;
    const derivedSpanKmH = spanHours > 0.001 ? Math.min(120, Math.round((spanDist / 1000 / spanHours) * 10) / 10) : 35;
    const sSpeedA = (origA.speedKmH || 0) > 1 ? (origA.speedKmH || 0) : derivedSpanKmH;
    const sSpeedB = (origB.speedKmH || 0) > 1 ? (origB.speedKmH || 0) : derivedSpanKmH;

    for (let s = sA + 1; s <= sB; s += 1) {
      const frac = spanDist > 0.5 ? (cumDist[s] - cumDist[sA]) / spanDist : (s - sA) / (sB - sA);
      const t = Math.round(startTime + (endTime - startTime) * frac);
      const prevTime = aligned[aligned.length - 1].time;
      const interpSpeed = Math.round((sSpeedA + (sSpeedB - sSpeedA) * frac) * 10) / 10;
      const rawAct = frac < 0.5 ? (origA.actividad ?? origB.actividad ?? null) : (origB.actividad ?? origA.actividad ?? null);
      const resolvedAct =
        spanDist >= 25 && (rawAct === null || rawAct === 'detenido')
          ? (interpSpeed >= 12 ? 'conduciendo' : 'caminando')
          : rawAct;
      aligned.push({
        lat: snapped[s].lat,
        lng: snapped[s].lng,
        time: Math.max(prevTime, t),
        speedKmH: interpSpeed,
        actividad: resolvedAct,
      });
    }
    prevOrigIdx = j;
  }

  return aligned;
}

async function fetchGoogleSnappedSegment(waypoints: LatLngPoint[]): Promise<LatLngPoint[] | null> {
  if (waypoints.length < 2) return null;
  const gMaps = (globalThis as { google?: typeof google }).google?.maps;
  if (!gMaps?.DirectionsService) return null;

  const origin = waypoints[0];
  const destination = waypoints[waypoints.length - 1];
  const middle = waypoints.slice(1, -1).slice(0, 23).map((pt) => ({ location: pt, stopover: false }));

  return new Promise((resolve) => {
    try {
      const service = new gMaps.DirectionsService();
      service.route(
        {
          origin,
          destination,
          waypoints: middle,
          travelMode: gMaps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (status !== gMaps.DirectionsStatus.OK || !result?.routes?.length) {
            resolve(null);
            return;
          }
          const overview = result.routes[0].overview_path || [];
          const coords: LatLngPoint[] = [];
          for (const pt of overview) {
            const next = { lat: pt.lat(), lng: pt.lng() };
            const prev = coords[coords.length - 1];
            if (!prev || haversineDistanceMeters(prev, next) >= 3) {
              coords.push(next);
            }
          }
          resolve(coords.length >= 2 ? coords : null);
        }
      );
    } catch {
      resolve(null);
    }
  });
}

async function fetchGoogleRoute(origin: LatLngPoint, destination: LatLngPoint): Promise<PredictedRoute | null> {
  const gMaps = (globalThis as { google?: typeof google }).google?.maps;
  if (!gMaps?.DirectionsService) return null;

  return new Promise((resolve) => {
    try {
      const service = new gMaps.DirectionsService();
      service.route(
        {
          origin,
          destination,
          travelMode: gMaps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (status !== gMaps.DirectionsStatus.OK || !result?.routes?.length) {
            resolve(null);
            return;
          }
          const route = result.routes[0];
          const overview = route.overview_path || [];
          const coordinates = overview.map((pt) => ({ lat: pt.lat(), lng: pt.lng() }));
          const leg = route.legs?.[0];
          const distanceMeters = leg?.distance?.value ?? haversineDistanceMeters(origin, destination);
          const durationSeconds = leg?.duration?.value ?? estimateRemainingEtaSeconds(distanceMeters);
          if (coordinates.length < 2) {
            resolve(null);
            return;
          }
          resolve({
            origin,
            destination,
            coordinates,
            distanceMeters,
            durationSeconds,
            provider: 'google',
            computedAt: Date.now(),
          });
        }
      );
    } catch {
      resolve(null);
    }
  });
}

async function fetchOsrmRoute(origin: LatLngPoint, destination: LatLngPoint): Promise<PredictedRoute | null> {
  try {
    const url = `${OSRM_BASE}/route/v1/driving/${origin.lng.toFixed(6)},${origin.lat.toFixed(6)};${destination.lng.toFixed(6)},${destination.lat.toFixed(6)}?overview=full&geometries=geojson`;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), 6000) : null;
    const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (timeout) clearTimeout(timeout);
    if (!response.ok) return null;

    const data = (await response.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
      }>;
    };
    const best = data.routes?.[0];
    const coords = best?.geometry?.coordinates || [];
    if (data.code !== 'Ok' || coords.length < 2) return null;

    return {
      origin,
      destination,
      coordinates: coords.map(([lng, lat]) => ({ lat, lng })),
      distanceMeters: Math.round(best?.distance ?? haversineDistanceMeters(origin, destination)),
      durationSeconds: Math.round(best?.duration ?? estimateRemainingEtaSeconds(haversineDistanceMeters(origin, destination))),
      provider: 'osrm',
      computedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function predictRouteToDestination(
  origin: LatLngPoint,
  destination: LatLngPoint
): Promise<PredictedRoute> {
  const key = `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
  const cached = routeCache.get(key);
  if (cached && Date.now() - cached.computedAt < 120_000) {
    return cached;
  }

  const googleRoute = await fetchGoogleRoute(origin, destination);
  if (googleRoute) {
    cacheInsert(routeCache, key, googleRoute);
    return googleRoute;
  }

  const osrmRoute = await fetchOsrmRoute(origin, destination);
  if (osrmRoute) {
    cacheInsert(routeCache, key, osrmRoute);
    return osrmRoute;
  }

  const directDistance = Math.round(haversineDistanceMeters(origin, destination));
  const fallback: PredictedRoute = {
    origin,
    destination,
    coordinates: [origin, destination],
    distanceMeters: directDistance,
    durationSeconds: estimateRemainingEtaSeconds(directDistance),
    provider: 'direct',
    computedAt: Date.now(),
  };
  return fallback;
}

function localTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function fetchWorkerActiveDestinations(): Promise<Record<string, WorkerDestination>> {
  try {
    const today = localTodayKey();
    const { data, error } = await supabase
      .from('tareas')
      .select(
        'id, titulo, estatus, asignado_a, proyecto_id, fecha_programada, hora_programada, proyectos!inner(id, desarrollo, villa, unidad, latitud, longitud)'
      )
      .in('estatus', ['en_proceso', 'pendiente'])
      .not('asignado_a', 'is', null)
      .not('proyecto_id', 'is', null);

    if (error || !data) return {};

    type TaskDestRow = {
      id: string;
      titulo: string;
      estatus: 'en_proceso' | 'pendiente';
      asignado_a: string | null;
      proyecto_id: string | null;
      fecha_programada: string | null;
      hora_programada: string | null;
      proyectos:
        | { id: string; desarrollo: string; villa: string | null; unidad: string | null; latitud: number | null; longitud: number | null }
        | Array<{ id: string; desarrollo: string; villa: string | null; unidad: string | null; latitud: number | null; longitud: number | null }>;
    };

    const byWorker = new Map<string, { score: number; dest: WorkerDestination }>();

    for (const row of data as unknown as TaskDestRow[]) {
      if (!row.asignado_a) continue;
      const proj = Array.isArray(row.proyectos) ? row.proyectos[0] : row.proyectos;
      if (!proj || !Number.isFinite(proj.latitud) || !Number.isFinite(proj.longitud)) continue;

      const isRunning = row.estatus === 'en_proceso';
      const isToday = row.fecha_programada === today;
      if (!isRunning && !isToday) continue;

      const hourScore = row.hora_programada ? Number(row.hora_programada.slice(0, 2)) * 60 + Number(row.hora_programada.slice(3, 5)) : 2400;
      const score = (isRunning ? 0 : 10000) + hourScore;

      const existing = byWorker.get(row.asignado_a);
      if (existing && existing.score <= score) continue;

      const label = [proj.desarrollo, proj.villa || proj.unidad].filter(Boolean).join(' · ');
      byWorker.set(row.asignado_a, {
        score,
        dest: {
          workerId: row.asignado_a,
          taskId: row.id,
          taskTitle: row.titulo,
          taskStatus: row.estatus,
          projectId: proj.id,
          projectLabel: label,
          lat: Number(proj.latitud),
          lng: Number(proj.longitud),
        },
      });
    }

    const result: Record<string, WorkerDestination> = {};
    for (const [workerId, item] of byWorker.entries()) {
      result[workerId] = item.dest;
    }
    return result;
  } catch {
    return {};
  }
}
