import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/weekCalendarLayout.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } }).outputText;
const mod = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const {
  buildAllDayLayout,
  buildMonthWeekLayout,
  buildTimedDayLayout,
  getActiveWeekHours,
  getInitialScrollHour,
  isAllDayBannerEvent,
  minutesToGridOffsetPx,
  parseTimeToMinutes,
  FOCUSED_MAX_TIMED_LANES,
} = mod;

const baseEvent = (patch = {}) => ({
  id: 'ev-1',
  titulo: 'Evento de prueba',
  descripcion: null,
  tipo: 'evento',
  fecha: '2026-11-16',
  hora: null,
  hora_fin: null,
  ubicacion: null,
  created_at: '',
  repeticion: 'ninguna',
  intervalo: 1,
  dias_semana: [],
  repetir_hasta: null,
  ...patch,
});

const WEEK = [
  '2026-11-16',
  '2026-11-17',
  '2026-11-18',
  '2026-11-19',
  '2026-11-20',
  '2026-11-21',
  '2026-11-22',
];

test('parseTimeToMinutes handles HH:MM, HH:MM:SS and invalid inputs', () => {
  assert.equal(parseTimeToMinutes('08:30'), 510);
  assert.equal(parseTimeToMinutes('17:45:00'), 1065);
  assert.equal(parseTimeToMinutes('24:00'), 1440);
  assert.equal(parseTimeToMinutes('25:00'), null);
  assert.equal(parseTimeToMinutes(null), null);
});

test('all-day multi-day Google events merge into a single continuous bar and track overflow rows', () => {
  const vac = (occ) =>
    baseEvent({
      id: 'gcal:team:vac-1',
      titulo: 'VACACIONES - GERARDO JACOME',
      fecha: '2026-11-15',
      occurrence_date: occ,
      google: {
        calendarId: 'team',
        calendarName: 'Equipo',
        etag: '1',
        recurring: false,
        editable: true,
        endDate: '2026-11-18',
        endTime: null,
        lastDay: '2026-11-18',
        timeZone: 'America/Mazatlan',
      },
    });

  const tuesdaySingles = [1, 2, 3, 4].map(n =>
    baseEvent({
      id: `tue-${n}`,
      titulo: `Tarea todo el día ${n}`,
      fecha: '2026-11-17',
      occurrence_date: '2026-11-17',
    }),
  );

  const layout = buildAllDayLayout([vac('2026-11-16'), vac('2026-11-17'), vac('2026-11-18'), ...tuesdaySingles], WEEK, 3);
  const vacSeg = layout.segments.find(s => s.event.id === 'gcal:team:vac-1');
  assert.ok(vacSeg, 'Multi-day vacation event should appear once');
  assert.equal(vacSeg.startCol, 0);
  assert.equal(vacSeg.endCol, 2);
  assert.equal(vacSeg.span, 3);
  assert.equal(vacSeg.continuesBefore, true);
  assert.equal(vacSeg.continuesAfter, false);
  assert.equal(vacSeg.row, 0);

  // Tuesday (col 1) has 5 all-day items total -> 3 visible, 2 hidden
  assert.equal(layout.totalRows, 5);
  assert.equal(layout.hiddenByCol[1], 2);
  assert.equal(layout.totalHidden, 2);
});

test('multi-day timed events >= 24h go to all-day banner while short overnight events stay timed', () => {
  const multiDay = baseEvent({
    id: 'gcal:team:long',
    titulo: 'Instalación continua',
    fecha: '2026-11-17',
    hora: '08:30:00',
    occurrence_date: '2026-11-17',
    google: {
      calendarId: 'team',
      calendarName: 'Equipo',
      etag: '1',
      recurring: false,
      editable: true,
      endDate: '2026-11-19',
      endTime: '17:00:00',
      lastDay: '2026-11-19',
      timeZone: 'America/Mazatlan',
    },
  });
  assert.equal(isAllDayBannerEvent(multiDay), true);

  const overnight = baseEvent({
    id: 'gcal:team:night',
    titulo: 'Mantenimiento nocturno',
    fecha: '2026-11-17',
    hora: '22:00:00',
    occurrence_date: '2026-11-17',
    google: {
      calendarId: 'team',
      calendarName: 'Equipo',
      etag: '1',
      recurring: false,
      editable: true,
      endDate: '2026-11-18',
      endTime: '02:00:00',
      lastDay: '2026-11-18',
      timeZone: 'America/Mazatlan',
    },
  });
  assert.equal(isAllDayBannerEvent(overnight), false);

  const day1 = buildTimedDayLayout([overnight], '2026-11-17', 2);
  assert.equal(day1.visible.length, 1);
  assert.equal(day1.visible[0].startMin, 22 * 60);
  assert.equal(day1.visible[0].endMin, 1440);
  assert.equal(day1.visible[0].continuesAfter, true);

  const day2 = buildTimedDayLayout([{ ...overnight, occurrence_date: '2026-11-18' }], '2026-11-18', 2);
  assert.equal(day2.visible.length, 1);
  assert.equal(day2.visible[0].startMin, 0);
  assert.equal(day2.visible[0].endMin, 2 * 60);
  assert.equal(day2.visible[0].continuesBefore, true);
});

test('timed layout caps dense overlaps in normal mode and expands to encompass all when focused', () => {
  const crowdedEvents = [1, 2, 3, 4, 5, 6].map(n =>
    baseEvent({
      id: `crowd-${n}`,
      titulo: `Obra Villa ${n}`,
      fecha: '2026-11-17',
      occurrence_date: '2026-11-17',
      hora: '08:30:00',
      hora_fin: '16:00:00',
    }),
  );

  // Normal mode: max 2 lanes visible + 1 overflow pill containing 4 hidden (6 total)
  const normal = buildTimedDayLayout(crowdedEvents, '2026-11-17', 2);
  assert.equal(normal.visible.length, 2);
  assert.equal(normal.overflows.length, 1);
  assert.equal(normal.overflows[0].hiddenEvents.length, 4);
  assert.equal(normal.overflows[0].allEvents.length, 6);
  assert.equal(normal.hasOverflow, true);
  assert.ok(normal.visible[0].widthPct > 35, 'Visible events keep readable width');

  // Custom capped mode: max 4 lanes visible + 1 overflow pill containing 2 hidden (6 total)
  const capped4 = buildTimedDayLayout(crowdedEvents, '2026-11-17', 4);
  assert.equal(capped4.visible.length, 4);
  assert.equal(capped4.overflows.length, 1);
  assert.equal(capped4.overflows[0].hiddenEvents.length, 2);
  assert.equal(capped4.overflows[0].allEvents.length, 6);

  // Focused day mode (FOCUSED_MAX_TIMED_LANES = Infinity): expands to encompass everything
  const focusedUnlimited = buildTimedDayLayout(crowdedEvents, '2026-11-17', FOCUSED_MAX_TIMED_LANES);
  assert.equal(focusedUnlimited.visible.length, 6);
  assert.equal(focusedUnlimited.overflows.length, 0);
  assert.equal(focusedUnlimited.hasOverflow, false);

  // 2 overlapping events: no overflow pill, 50% width each
  const pair = buildTimedDayLayout(crowdedEvents.slice(0, 2), '2026-11-17', 2);
  assert.equal(pair.visible.length, 2);
  assert.equal(pair.overflows.length, 0);
  assert.equal(pair.hasOverflow, false);
  assert.equal(pair.visible[0].widthPct, 50);
  assert.equal(pair.visible[1].leftPct, 50);
});

test('getInitialScrollHour defaults to 07:30 and adjusts for early morning events', () => {
  assert.equal(getInitialScrollHour([], WEEK), 7.5);
  const early = baseEvent({
    id: 'early',
    fecha: '2026-11-18',
    occurrence_date: '2026-11-18',
    hora: '06:00:00',
    hora_fin: '07:00:00',
  });
  assert.equal(getInitialScrollHour([early], WEEK), 5.5);
});

test('getActiveWeekHours returns only hours occupied by events and maps minutes accurately across gaps', () => {
  const morning = baseEvent({
    id: 'm1',
    fecha: '2026-11-16',
    occurrence_date: '2026-11-16',
    hora: '08:30:00',
    hora_fin: '10:00:00',
  });
  const afternoon = baseEvent({
    id: 'a1',
    fecha: '2026-11-19',
    occurrence_date: '2026-11-19',
    hora: '15:00:00',
    hora_fin: '17:00:00',
  });
  const layouts = WEEK.map(day => buildTimedDayLayout([morning, afternoon], day, 2));
  const hours = getActiveWeekHours(layouts);
  assert.deepEqual(hours, [8, 9, 15, 16]);

  const map = new Map(hours.map((h, i) => [h, i]));
  assert.equal(minutesToGridOffsetPx(8 * 60 + 30, map, 56), 28);
  assert.equal(minutesToGridOffsetPx(15 * 60 + 30, map, 56), 2.5 * 56);
  assert.equal(minutesToGridOffsetPx(12 * 60, map, 56), null);
});

test('buildMonthWeekLayout merges multi-day events across week days into continuous spanning bars', () => {
  // L204 runs from Thursday Nov 19 to Sunday Nov 22 (span 4: cols 3..6)
  const l204 = (occ) =>
    baseEvent({
      id: 'gcal:csy:l204',
      titulo: 'L204 - PRUEBAS DE A/V RACK - HÉCTOR',
      fecha: '2026-11-19',
      occurrence_date: occ,
      google: {
        calendarId: 'csy',
        calendarName: 'CaboSystems',
        etag: '1',
        recurring: false,
        editable: true,
        endDate: '2026-11-23',
        endTime: null,
        lastDay: '2026-11-22',
        timeZone: 'America/Mazatlan',
      },
    });

  // RE20 starts Saturday Nov 21 and ends Monday Nov 23 (crosses week boundary)
  const re20 = (occ) =>
    baseEvent({
      id: 'gcal:csy:re20',
      titulo: 'RE20 - INTERCONEXIÓN - PEDRO',
      fecha: '2026-11-21',
      hora: '08:30:00',
      occurrence_date: occ,
      google: {
        calendarId: 'csy',
        calendarName: 'CaboSystems',
        etag: '2',
        recurring: false,
        editable: true,
        endDate: '2026-11-23',
        endTime: '17:00:00',
        lastDay: '2026-11-23',
        timeZone: 'America/Mazatlan',
      },
    });

  const singleTue = baseEvent({
    id: 'single-tue',
    titulo: 'Juntas en patio CSY',
    fecha: '2026-11-17',
    occurrence_date: '2026-11-17',
  });

  const week1Events = [
    l204('2026-11-19'),
    l204('2026-11-20'),
    l204('2026-11-21'),
    l204('2026-11-22'),
    re20('2026-11-21'),
    re20('2026-11-22'),
    singleTue,
  ];

  const layout = buildMonthWeekLayout(week1Events, WEEK, 3);
  assert.equal(layout.segments.length, 3, 'Should deduplicate occurrences into 3 distinct segments');

  const l204Seg = layout.segments.find(s => s.event.id === 'gcal:csy:l204');
  assert.ok(l204Seg);
  assert.equal(l204Seg.startCol, 3, 'L204 starts on Thursday (col 3)');
  assert.equal(l204Seg.endCol, 6, 'L204 ends on Sunday (col 6)');
  assert.equal(l204Seg.span, 4, 'L204 spans 4 columns');
  assert.equal(l204Seg.continuesBefore, false);
  assert.equal(l204Seg.continuesAfter, false);
  assert.equal(l204Seg.isMultiDay, true);

  const re20Seg = layout.segments.find(s => s.event.id === 'gcal:csy:re20');
  assert.ok(re20Seg);
  assert.equal(re20Seg.startCol, 5, 'RE20 starts on Saturday (col 5)');
  assert.equal(re20Seg.endCol, 6, 'RE20 is clamped to Sunday (col 6) in this week');
  assert.equal(re20Seg.span, 2);
  assert.equal(re20Seg.continuesBefore, false);
  assert.equal(re20Seg.continuesAfter, true, 'RE20 continues into next week');

  const tueSeg = layout.segments.find(s => s.event.id === 'single-tue');
  assert.ok(tueSeg);
  assert.equal(tueSeg.startCol, 1);
  assert.equal(tueSeg.span, 1);

  // Check next week (starts Nov 23)
  const NEXT_WEEK = [
    '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29',
  ];
  const nextLayout = buildMonthWeekLayout([re20('2026-11-23')], NEXT_WEEK, 3);
  const re20ContSeg = nextLayout.segments.find(s => s.event.id === 'gcal:csy:re20');
  assert.ok(re20ContSeg);
  assert.equal(re20ContSeg.startCol, 0, 'RE20 continues on Monday (col 0)');
  assert.equal(re20ContSeg.endCol, 0);
  assert.equal(re20ContSeg.span, 1);
  assert.equal(re20ContSeg.continuesBefore, true, 'RE20 continues from previous week');
  assert.equal(re20ContSeg.continuesAfter, false);
});
