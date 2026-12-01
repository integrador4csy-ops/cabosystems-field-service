import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { supabase } from './supabase';
import {
  DEFAULT_GPS_SCHEDULE,
  normalizeActiveDays,
  normalizeGpsSchedule,
  rowToGpsSchedule,
  type GpsTrackingConfigRow,
  type GpsTrackingSchedule,
} from './gpsSchedule';

const GPS_SCHEDULE_CACHE_KEY = 'csy_gps_tracking_schedule_v1';

let inMemorySchedule: GpsTrackingSchedule | null = null;
const scheduleListeners = new Set<(schedule: GpsTrackingSchedule) => void>();

function notifyScheduleListeners(schedule: GpsTrackingSchedule) {
  for (const listener of scheduleListeners) {
    try {
      listener(schedule);
    } catch {}
  }
}

export function subscribeToGpsSchedule(
  listener: (schedule: GpsTrackingSchedule) => void
): () => void {
  scheduleListeners.add(listener);
  return () => {
    scheduleListeners.delete(listener);
  };
}

export async function readCachedGpsSchedule(): Promise<GpsTrackingSchedule> {
  if (inMemorySchedule) return inMemorySchedule;
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') raw = window.localStorage.getItem(GPS_SCHEDULE_CACHE_KEY);
    } else {
      raw = await SecureStore.getItemAsync(GPS_SCHEDULE_CACHE_KEY);
    }
    if (raw) {
      const parsed = normalizeGpsSchedule(JSON.parse(raw));
      inMemorySchedule = parsed;
      return parsed;
    }
  } catch {}
  return { ...DEFAULT_GPS_SCHEDULE, activeDays: [...DEFAULT_GPS_SCHEDULE.activeDays] };
}

export async function writeCachedGpsSchedule(
  schedule: GpsTrackingSchedule
): Promise<GpsTrackingSchedule> {
  const normalized = normalizeGpsSchedule(schedule);
  inMemorySchedule = normalized;
  try {
    const serialized = JSON.stringify(normalized);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(GPS_SCHEDULE_CACHE_KEY, serialized);
      }
    } else {
      await SecureStore.setItemAsync(GPS_SCHEDULE_CACHE_KEY, serialized);
    }
  } catch {}
  notifyScheduleListeners(normalized);
  return normalized;
}

export async function refreshGpsScheduleFromServer(): Promise<GpsTrackingSchedule> {
  const cached = await readCachedGpsSchedule();
  try {
    const { data, error } = await supabase
      .from('gps_tracking_config')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) return cached;
    return await writeCachedGpsSchedule(rowToGpsSchedule(data as GpsTrackingConfigRow));
  } catch {
    return cached;
  }
}

export async function saveGpsScheduleRemote(
  schedule: GpsTrackingSchedule,
  userId?: string | null
): Promise<GpsTrackingSchedule> {
  const payload = {
    id: 1,
    schedule_enabled: schedule.scheduleEnabled,
    start_time: schedule.startTime.trim(),
    end_time: schedule.endTime.trim(),
    active_days: normalizeActiveDays(schedule.activeDays),
    updated_at: new Date().toISOString(),
    updated_by: userId || null,
  };

  const { data, error } = await supabase
    .from('gps_tracking_config')
    .upsert(payload, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) throw error;
  return await writeCachedGpsSchedule(rowToGpsSchedule(data as GpsTrackingConfigRow));
}
