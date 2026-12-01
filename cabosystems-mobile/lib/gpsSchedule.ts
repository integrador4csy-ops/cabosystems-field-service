export interface GpsTrackingSchedule {
  scheduleEnabled: boolean;
  startTime: string;
  endTime: string;
  activeDays: number[];
  updatedAt?: string | null;
}

export interface GpsTrackingConfigRow {
  id?: number;
  schedule_enabled?: boolean | null;
  start_time?: string | null;
  end_time?: string | null;
  active_days?: number[] | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

export const DEFAULT_GPS_SCHEDULE: GpsTrackingSchedule = {
  scheduleEnabled: false,
  startTime: '08:00',
  endTime: '18:00',
  activeDays: [1, 2, 3, 4, 5, 6],
  updatedAt: null,
};

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const ORDERED_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export function parseTimeMinutes(value: string): number | null {
  const match = TIME_PATTERN.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function normalizeActiveDays(days: unknown): number[] {
  if (!Array.isArray(days)) return [...DEFAULT_GPS_SCHEDULE.activeDays];
  const unique = new Set<number>();
  for (const entry of days) {
    const num = Number(entry);
    if (Number.isInteger(num) && num >= 0 && num <= 6) unique.add(num);
  }
  return ORDERED_WEEKDAYS.filter((day) => unique.has(day));
}

export function normalizeGpsSchedule(
  input?: Partial<GpsTrackingSchedule> | null
): GpsTrackingSchedule {
  if (!input) return { ...DEFAULT_GPS_SCHEDULE, activeDays: [...DEFAULT_GPS_SCHEDULE.activeDays] };
  const startTime =
    typeof input.startTime === 'string' && TIME_PATTERN.test(input.startTime.trim())
      ? input.startTime.trim()
      : DEFAULT_GPS_SCHEDULE.startTime;
  const endTime =
    typeof input.endTime === 'string' && TIME_PATTERN.test(input.endTime.trim())
      ? input.endTime.trim()
      : DEFAULT_GPS_SCHEDULE.endTime;
  const activeDays = Array.isArray(input.activeDays)
    ? normalizeActiveDays(input.activeDays)
    : [...DEFAULT_GPS_SCHEDULE.activeDays];

  return {
    scheduleEnabled: Boolean(input.scheduleEnabled),
    startTime,
    endTime,
    activeDays,
    updatedAt: input.updatedAt ?? null,
  };
}

export function rowToGpsSchedule(row?: GpsTrackingConfigRow | null): GpsTrackingSchedule {
  if (!row) return normalizeGpsSchedule(null);
  return normalizeGpsSchedule({
    scheduleEnabled: Boolean(row.schedule_enabled),
    startTime: row.start_time ?? DEFAULT_GPS_SCHEDULE.startTime,
    endTime: row.end_time ?? DEFAULT_GPS_SCHEDULE.endTime,
    activeDays: Array.isArray(row.active_days) ? row.active_days : DEFAULT_GPS_SCHEDULE.activeDays,
    updatedAt: row.updated_at ?? null,
  });
}

export function validateGpsSchedule(schedule: GpsTrackingSchedule): string | null {
  if (!TIME_PATTERN.test(schedule.startTime.trim()) || !TIME_PATTERN.test(schedule.endTime.trim())) {
    return 'Selecciona horas válidas en formato HH:MM.';
  }
  if (schedule.scheduleEnabled && normalizeActiveDays(schedule.activeDays).length === 0) {
    return 'Selecciona al menos un día activo para el horario de GPS.';
  }
  return null;
}

/**
 * Evaluates whether live GPS tracking should be active at `now` (in device local time).
 * Supports both daytime ranges (08:00-18:00) and overnight ranges (22:00-06:00).
 */
export function isWithinGpsSchedule(
  config: GpsTrackingSchedule,
  now: Date = new Date()
): boolean {
  if (!config.scheduleEnabled) return true;
  const activeDays = normalizeActiveDays(config.activeDays);
  if (activeDays.length === 0) return false;

  const startMinutes = parseTimeMinutes(config.startTime);
  const endMinutes = parseTimeMinutes(config.endTime);
  if (startMinutes === null || endMinutes === null) return true;

  const currentDay = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  if (startMinutes === endMinutes) {
    return activeDays.includes(currentDay);
  }
  if (startMinutes < endMinutes) {
    return (
      activeDays.includes(currentDay) &&
      currentMinutes >= startMinutes &&
      currentMinutes < endMinutes
    );
  }

  const prevDay = (currentDay + 6) % 7;
  return (
    (activeDays.includes(currentDay) && currentMinutes >= startMinutes) ||
    (activeDays.includes(prevDay) && currentMinutes < endMinutes)
  );
}

const DAY_LABELS_ES: Record<number, string> = {
  0: 'Dom',
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
};

const DAY_LABELS_EN: Record<number, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

export function getWeekdayShortLabel(day: number, language: 'es' | 'en'): string {
  return (language === 'en' ? DAY_LABELS_EN : DAY_LABELS_ES)[day] || '';
}

export function formatActiveDaysSummary(days: number[], language: 'es' | 'en'): string {
  const ordered = normalizeActiveDays(days);
  if (ordered.length === 7) return language === 'en' ? 'Every day' : 'Todos los días';
  if (
    ordered.length === 6 &&
    [1, 2, 3, 4, 5, 6].every((day, idx) => ordered[idx] === day)
  ) {
    return language === 'en' ? 'Mon–Sat' : 'Lun–Sáb';
  }
  if (
    ordered.length === 5 &&
    [1, 2, 3, 4, 5].every((day, idx) => ordered[idx] === day)
  ) {
    return language === 'en' ? 'Mon–Fri' : 'Lun–Vie';
  }
  return ordered.map((day) => getWeekdayShortLabel(day, language)).join(', ');
}

export function formatGpsScheduleBadge(
  config: GpsTrackingSchedule,
  language: 'es' | 'en'
): string {
  if (!config.scheduleEnabled) {
    return language === 'en' ? '24/7 active' : 'Activo 24/7';
  }
  return `${formatActiveDaysSummary(config.activeDays, language)} · ${config.startTime}–${config.endTime}`;
}
