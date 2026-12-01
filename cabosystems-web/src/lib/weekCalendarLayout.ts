import type { CompanyEvent } from '../types/agenda';

export const WEEK_HOURS = Array.from({ length: 24 }, (_, hour) => hour);
export const WEEK_HOUR_HEIGHT = 56;
export const DEFAULT_MAX_ALLDAY_ROWS = 3;
export const DEFAULT_MAX_TIMED_LANES = 2;
export const FOCUSED_MAX_TIMED_LANES = Infinity;

export interface AllDaySegment {
  key: string;
  event: CompanyEvent;
  startCol: number;
  endCol: number;
  span: number;
  row: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
  timePrefix: string | null;
}

export interface AllDayLayout {
  segments: AllDaySegment[];
  totalRows: number;
  hiddenByCol: number[];
  totalHidden: number;
}

export interface TimedEventBlock {
  key: string;
  event: CompanyEvent;
  day: string;
  startMin: number;
  endMin: number;
  visualEndMin: number;
  lane: number;
  totalLanes: number;
  leftPct: number;
  widthPct: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export interface TimedOverflowCluster {
  id: string;
  day: string;
  startMin: number;
  endMin: number;
  leftPct: number;
  widthPct: number;
  hiddenEvents: TimedEventBlock[];
  allEvents: TimedEventBlock[];
}

export interface TimedDayLayout {
  visible: TimedEventBlock[];
  overflows: TimedOverflowCluster[];
  totalCount: number;
  hasOverflow: boolean;
}

export function parseTimeToMinutes(time?: string | null): number | null {
  if (!time) return null;
  const match = time.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
  if (hours === 24 && minutes > 0) return null;
  return Math.min(1440, hours * 60 + minutes);
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatHourAxisLabel(hour: number, locale: string): string {
  if (locale.startsWith('en')) {
    if (hour === 0) return '12 AM';
    if (hour < 12) return `${hour} AM`;
    if (hour === 12) return '12 PM';
    return `${hour - 12} PM`;
  }
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatCompactTimeRange(startMin: number, endMin: number, locale: string): string {
  const formatPoint = (mins: number) => {
    const h = Math.floor(Math.min(1439, Math.max(0, mins)) / 60);
    const m = Math.min(1439, Math.max(0, mins)) % 60;
    if (locale.startsWith('en')) {
      const period = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 || 12;
      return m === 0 ? `${h12} ${period}` : `${h12}:${String(m).padStart(2, '0')} ${period}`;
    }
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };
  return `${formatPoint(startMin)} – ${formatPoint(endMin)}`;
}

export function getGmtOffsetLabel(date = new Date()): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return minutes === 0 ? `GMT${sign}${hours}` : `GMT${sign}${hours}:${String(minutes).padStart(2, '0')}`;
}

function dayDiff(fromDay: string, toDay: string): number {
  const fromMs = Date.parse(`${fromDay}T12:00:00Z`);
  const toMs = Date.parse(`${toDay}T12:00:00Z`);
  return Math.round((toMs - fromMs) / 86400000);
}

/**
 * Events without a start time, or multi-day timed events lasting 24+ hours,
 * belong in the top all-day / multi-day banner strip so they never block the 24h grid.
 */
export function isAllDayBannerEvent(event: CompanyEvent): boolean {
  if (!event.hora) return true;
  const lastDay = event.google?.lastDay;
  if (!lastDay || lastDay <= event.fecha) return false;
  const endDate = event.google?.endDate || lastDay;
  const startMin = parseTimeToMinutes(event.hora) ?? 0;
  const endMin = parseTimeToMinutes(event.google?.endTime) ?? 0;
  const totalMinutes = dayDiff(event.fecha, endDate) * 1440 + (endMin - startMin);
  return totalMinutes >= 1440;
}

export function buildAllDayLayout(
  events: CompanyEvent[],
  visibleDays: string[],
  maxVisibleRows = DEFAULT_MAX_ALLDAY_ROWS,
): AllDayLayout {
  if (visibleDays.length === 0) {
    return { segments: [], totalRows: 0, hiddenByCol: [], totalHidden: 0 };
  }
  const firstDay = visibleDays[0];
  const lastVisibleDay = visibleDays[visibleDays.length - 1];
  const dayToCol = new Map(visibleDays.map((day, index) => [day, index]));

  const deduped = new Map<string, {
    key: string;
    event: CompanyEvent;
    startCol: number;
    endCol: number;
    continuesBefore: boolean;
    continuesAfter: boolean;
    timePrefix: string | null;
  }>();

  for (const event of events) {
    if (!isAllDayBannerEvent(event)) continue;
    const occDay = event.occurrence_date || event.fecha;
    const isMultiDayGoogle = Boolean(event.google?.lastDay && event.google.lastDay > event.fecha);

    if (isMultiDayGoogle) {
      const eventStart = event.fecha;
      const eventEnd = event.google!.lastDay;
      if (eventEnd < firstDay || eventStart > lastVisibleDay) continue;
      const clampedStart = eventStart < firstDay ? firstDay : eventStart;
      const clampedEnd = eventEnd > lastVisibleDay ? lastVisibleDay : eventEnd;
      const startCol = dayToCol.get(clampedStart);
      const endCol = dayToCol.get(clampedEnd);
      if (startCol === undefined || endCol === undefined) continue;
      const key = `${event.id}::${event.fecha}`;
      if (deduped.has(key)) continue;
      deduped.set(key, {
        key,
        event,
        startCol,
        endCol,
        continuesBefore: eventStart < firstDay,
        continuesAfter: eventEnd > lastVisibleDay,
        timePrefix: event.hora ? event.hora.slice(0, 5) : null,
      });
    } else {
      const col = dayToCol.get(occDay);
      if (col === undefined) continue;
      const key = `${event.id}::${occDay}`;
      if (deduped.has(key)) continue;
      deduped.set(key, {
        key,
        event,
        startCol: col,
        endCol: col,
        continuesBefore: false,
        continuesAfter: false,
        timePrefix: event.hora ? event.hora.slice(0, 5) : null,
      });
    }
  }

  const ordered = [...deduped.values()].sort((a, b) =>
    a.startCol - b.startCol
    || (b.endCol - b.startCol) - (a.endCol - a.startCol)
    || a.event.titulo.localeCompare(b.event.titulo)
    || a.key.localeCompare(b.key),
  );

  // Greedy row packing: place each segment in the topmost row with all its columns free.
  const rowOccupancy: boolean[][] = [];
  const segments: AllDaySegment[] = [];

  for (const item of ordered) {
    let row = 0;
    while (true) {
      if (!rowOccupancy[row]) rowOccupancy[row] = Array(visibleDays.length).fill(false);
      let fits = true;
      for (let col = item.startCol; col <= item.endCol; col++) {
        if (rowOccupancy[row][col]) {
          fits = false;
          break;
        }
      }
      if (fits) {
        for (let col = item.startCol; col <= item.endCol; col++) {
          rowOccupancy[row][col] = true;
        }
        segments.push({
          ...item,
          span: item.endCol - item.startCol + 1,
          row,
        });
        break;
      }
      row += 1;
    }
  }

  const hiddenByCol = Array(visibleDays.length).fill(0);
  let totalHidden = 0;
  for (const seg of segments) {
    if (seg.row >= maxVisibleRows) {
      totalHidden += 1;
      for (let col = seg.startCol; col <= seg.endCol; col++) {
        hiddenByCol[col] += 1;
      }
    }
  }

  return {
    segments,
    totalRows: rowOccupancy.length,
    hiddenByCol,
    totalHidden,
  };
}

interface RawTimedItem {
  key: string;
  event: CompanyEvent;
  day: string;
  startMin: number;
  endMin: number;
  visualEndMin: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export function buildTimedDayLayout(
  events: CompanyEvent[],
  day: string,
  maxVisibleLanes = DEFAULT_MAX_TIMED_LANES,
): TimedDayLayout {
  const seen = new Set<string>();
  const raw: RawTimedItem[] = [];

  for (const event of events) {
    if (isAllDayBannerEvent(event) || !event.hora) continue;
    const occDay = event.occurrence_date || event.fecha;
    if (occDay !== day) continue;

    const dedupeKey = `${event.id}::${occDay}::${event.hora}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const continuesBefore = event.fecha < day;
    const endDate = event.google?.endDate || event.fecha;
    const continuesAfter = endDate > day && (event.google?.endTime !== '00:00:00' && event.google?.endTime !== '00:00');

    let startMin: number;
    let endMin: number;

    if (continuesBefore) {
      startMin = 0;
      const parsedEnd = parseTimeToMinutes(event.google?.endTime);
      endMin = parsedEnd !== null && parsedEnd > 0 ? parsedEnd : 60;
    } else {
      startMin = parseTimeToMinutes(event.hora) ?? 0;
      if (continuesAfter) {
        endMin = 1440;
      } else {
        const parsedEnd = parseTimeToMinutes(event.google?.endTime || event.hora_fin);
        if (parsedEnd !== null && parsedEnd > startMin) {
          endMin = parsedEnd;
        } else if (parsedEnd === 0 && endDate > day) {
          endMin = 1440;
        } else {
          endMin = Math.min(1440, startMin + 60);
        }
      }
    }

    const visualEndMin = Math.min(1440, Math.max(endMin, startMin + 28));
    raw.push({
      key: dedupeKey,
      event,
      day,
      startMin,
      endMin,
      visualEndMin,
      continuesBefore,
      continuesAfter,
    });
  }

  if (raw.length === 0) {
    return { visible: [], overflows: [], totalCount: 0, hasOverflow: false };
  }

  raw.sort((a, b) =>
    a.startMin - b.startMin
    || b.visualEndMin - a.visualEndMin
    || a.event.titulo.localeCompare(b.event.titulo)
    || a.key.localeCompare(b.key),
  );

  // Partition into connected overlap clusters.
  const clusters: RawTimedItem[][] = [];
  let currentCluster: RawTimedItem[] = [];
  let clusterEnd = -1;

  for (const item of raw) {
    if (currentCluster.length === 0 || item.startMin < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.visualEndMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.visualEndMin;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const visible: TimedEventBlock[] = [];
  const overflows: TimedOverflowCluster[] = [];

  clusters.forEach((cluster, clusterIndex) => {
    const laneEndTimes: number[] = [];
    const placed: Array<RawTimedItem & { lane: number }> = [];

    for (const item of cluster) {
      let assignedLane = laneEndTimes.findIndex(end => end <= item.startMin);
      if (assignedLane === -1) {
        assignedLane = laneEndTimes.length;
        laneEndTimes.push(item.visualEndMin);
      } else {
        laneEndTimes[assignedLane] = item.visualEndMin;
      }
      placed.push({ ...item, lane: assignedLane });
    }

    const totalLanes = laneEndTimes.length;
    const safeCap = Math.max(1, maxVisibleLanes);

    if (totalLanes <= safeCap) {
      const colWidth = 100 / totalLanes;
      for (const item of placed) {
        visible.push({
          ...item,
          totalLanes,
          leftPct: item.lane * colWidth,
          widthPct: colWidth,
        });
      }
      return;
    }

    // Cap visible side-by-side lanes and group overflow events into a clean interactive rail.
    const overflowRailPct = safeCap === 1 ? 30 : safeCap === 2 ? 22 : 16;
    const laneWidthPct = (100 - overflowRailPct) / safeCap;

    const clusterVisible: TimedEventBlock[] = [];
    const clusterHidden: TimedEventBlock[] = [];

    for (const item of placed) {
      const block: TimedEventBlock = {
        ...item,
        totalLanes,
        leftPct: item.lane < safeCap ? item.lane * laneWidthPct : 100 - overflowRailPct,
        widthPct: item.lane < safeCap ? laneWidthPct : overflowRailPct,
      };
      if (item.lane < safeCap) {
        clusterVisible.push(block);
        visible.push(block);
      } else {
        clusterHidden.push(block);
      }
    }

    if (clusterHidden.length > 0) {
      const minStart = Math.min(...clusterHidden.map(item => item.startMin));
      const maxEnd = Math.max(...clusterHidden.map(item => item.visualEndMin));
      const hiddenSorted = [...clusterHidden].sort((a, b) =>
        a.startMin - b.startMin || a.event.titulo.localeCompare(b.event.titulo),
      );
      const allSorted = [...clusterVisible, ...clusterHidden].sort((a, b) =>
        a.startMin - b.startMin || a.event.titulo.localeCompare(b.event.titulo),
      );
      overflows.push({
        id: `${day}-overlap-${clusterIndex}`,
        day,
        startMin: minStart,
        endMin: Math.min(1440, Math.max(maxEnd, minStart + 44)),
        leftPct: 100 - overflowRailPct,
        widthPct: overflowRailPct,
        hiddenEvents: hiddenSorted,
        allEvents: allSorted,
      });
    }
  });

  return {
    visible,
    overflows,
    totalCount: raw.length,
    hasOverflow: overflows.length > 0,
  };
}

export function getActiveWeekHours(dayLayouts: TimedDayLayout[]): number[] {
  const occupied = new Set<number>();
  const markRange = (startMin: number, endMin: number) => {
    const safeStart = Math.max(0, Math.min(1439, startMin));
    const safeEnd = Math.max(safeStart + 1, Math.min(1440, endMin));
    const firstHour = Math.floor(safeStart / 60);
    const lastHour = Math.floor((safeEnd - 1) / 60);
    for (let hour = firstHour; hour <= lastHour; hour++) {
      occupied.add(hour);
    }
  };

  for (const layout of dayLayouts) {
    for (const block of layout.visible) {
      markRange(block.startMin, block.visualEndMin);
    }
    for (const overflow of layout.overflows) {
      markRange(overflow.startMin, overflow.endMin);
    }
  }

  return [...occupied].sort((a, b) => a - b);
}

export function minutesToGridOffsetPx(
  minutes: number,
  hourIndexMap: Map<number, number>,
  hourHeight = WEEK_HOUR_HEIGHT,
): number | null {
  const clamped = Math.max(0, Math.min(1440, minutes));
  if (clamped === 1440) {
    const lastIdx = hourIndexMap.get(23);
    return lastIdx === undefined ? null : (lastIdx + 1) * hourHeight;
  }
  const hour = Math.floor(clamped / 60);
  const rowIndex = hourIndexMap.get(hour);
  if (rowIndex === undefined) return null;
  return (rowIndex + (clamped % 60) / 60) * hourHeight;
}

export function getInitialScrollHour(events: CompanyEvent[], visibleDays: string[]): number {
  const visibleSet = new Set(visibleDays);
  let earliest = 8 * 60; // Default comfortable working-day view starting at 07:30
  for (const event of events) {
    if (isAllDayBannerEvent(event) || !event.hora) continue;
    const occDay = event.occurrence_date || event.fecha;
    if (!visibleSet.has(occDay)) continue;
    const startMin = parseTimeToMinutes(event.hora);
    if (startMin !== null && startMin >= 4 * 60 && startMin < earliest) {
      earliest = startMin;
    }
  }
  return Math.max(0, Math.min(7.5, (earliest - 30) / 60));
}

export interface MonthSegment {
  key: string;
  event: CompanyEvent;
  startCol: number;
  endCol: number;
  span: number;
  row: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
  isMultiDay: boolean;
  timePrefix: string | null;
}

export interface MonthWeekLayout {
  segments: MonthSegment[];
  visibleSegments: MonthSegment[];
  totalRows: number;
  visibleRowsCount: number;
  overflowByCol: number[];
  hasOverflow: boolean;
}

export function buildMonthWeekLayout(
  events: CompanyEvent[],
  weekDays: string[],
  defaultMaxRows = 3,
): MonthWeekLayout {
  if (weekDays.length === 0) {
    return {
      segments: [],
      visibleSegments: [],
      totalRows: 0,
      visibleRowsCount: 0,
      overflowByCol: Array(7).fill(0),
      hasOverflow: false,
    };
  }

  const weekStart = weekDays[0];
  const weekEnd = weekDays[weekDays.length - 1];
  const dayToCol = new Map(weekDays.map((day, idx) => [day, idx]));

  const deduped = new Map<string, {
    key: string;
    event: CompanyEvent;
    startCol: number;
    endCol: number;
    continuesBefore: boolean;
    continuesAfter: boolean;
    isMultiDay: boolean;
    timePrefix: string | null;
  }>();

  for (const event of events) {
    const isGoogleMultiDay = Boolean(event.google?.lastDay && event.google.lastDay > event.fecha);
    const isLocalMultiDay = Boolean(event.fecha_fin && event.fecha_fin > event.fecha);
    const isMultiDay = isGoogleMultiDay || isLocalMultiDay;

    let eventStart = event.fecha;
    let eventEnd = isGoogleMultiDay
      ? event.google!.lastDay
      : isLocalMultiDay
        ? event.fecha_fin!
        : (event.occurrence_date || event.fecha);

    if (!isMultiDay) {
      eventStart = event.occurrence_date || event.fecha;
      eventEnd = eventStart;
    }

    if (eventEnd < weekStart || eventStart > weekEnd) continue;

    const clampedStart = eventStart < weekStart ? weekStart : eventStart;
    const clampedEnd = eventEnd > weekEnd ? weekEnd : eventEnd;
    const startCol = dayToCol.get(clampedStart);
    const endCol = dayToCol.get(clampedEnd);
    if (startCol === undefined || endCol === undefined) continue;

    const key = isMultiDay
      ? `${event.id}::${eventStart}`
      : `${event.id}::${event.occurrence_date || event.fecha}::${event.hora || 'all'}`;

    if (deduped.has(key)) continue;

    let timePrefix: string | null = null;
    if (event.hora) {
      timePrefix = event.hora.slice(0, 5);
    }

    deduped.set(key, {
      key,
      event,
      startCol,
      endCol,
      continuesBefore: eventStart < weekStart,
      continuesAfter: eventEnd > weekEnd,
      isMultiDay,
      timePrefix,
    });
  }

  // Multi-day events first (longest span first, then earlier startCol), then single-day all-day, then timed.
  const ordered = [...deduped.values()].sort((a, b) => {
    if (a.isMultiDay !== b.isMultiDay) {
      return a.isMultiDay ? -1 : 1;
    }
    if (a.isMultiDay && b.isMultiDay) {
      const spanDiff = (b.endCol - b.startCol) - (a.endCol - a.startCol);
      if (spanDiff !== 0) return spanDiff;
      if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    }
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    const aAllDay = !a.event.hora;
    const bAllDay = !b.event.hora;
    if (aAllDay !== bAllDay) return aAllDay ? -1 : 1;
    const timeDiff = (a.event.hora || '').localeCompare(b.event.hora || '');
    if (timeDiff !== 0) return timeDiff;
    const titleDiff = a.event.titulo.localeCompare(b.event.titulo);
    if (titleDiff !== 0) return titleDiff;
    return a.key.localeCompare(b.key);
  });

  const rowOccupancy: boolean[][] = [];
  const segments: MonthSegment[] = [];

  for (const item of ordered) {
    let row = 0;
    while (true) {
      if (!rowOccupancy[row]) rowOccupancy[row] = Array(weekDays.length).fill(false);
      let fits = true;
      for (let col = item.startCol; col <= item.endCol; col++) {
        if (rowOccupancy[row][col]) {
          fits = false;
          break;
        }
      }
      if (fits) {
        for (let col = item.startCol; col <= item.endCol; col++) {
          rowOccupancy[row][col] = true;
        }
        segments.push({
          ...item,
          span: item.endCol - item.startCol + 1,
          row,
        });
        break;
      }
      row += 1;
    }
  }

  const totalRows = rowOccupancy.length;
  const maxRows = totalRows <= 4 ? 4 : defaultMaxRows;

  const overflowByCol = Array(weekDays.length).fill(0);
  for (const seg of segments) {
    if (seg.row >= maxRows) {
      for (let col = seg.startCol; col <= seg.endCol; col++) {
        overflowByCol[col] += 1;
      }
    }
  }

  const hasOverflow = overflowByCol.some(c => c > 0);
  const visibleRowsCount = hasOverflow ? maxRows : totalRows;
  const visibleSegments = hasOverflow
    ? segments.filter(seg => seg.row < maxRows)
    : segments;

  return {
    segments,
    visibleSegments,
    totalRows,
    visibleRowsCount,
    overflowByCol,
    hasOverflow,
  };
}
