import { supabase } from './supabase';
import {
  rowToGpsSchedule,
  normalizeActiveDays,
  type GpsTrackingConfigRow,
  type GpsTrackingSchedule,
} from './gpsSchedule';

export async function fetchGpsTrackingSchedule(): Promise<GpsTrackingSchedule> {
  const { data, error } = await supabase
    .from('gps_tracking_config')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error) throw error;
  return rowToGpsSchedule(data as GpsTrackingConfigRow | null);
}

export async function saveGpsTrackingSchedule(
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
  return rowToGpsSchedule(data as GpsTrackingConfigRow);
}
