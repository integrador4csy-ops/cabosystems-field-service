const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadModule(file, imports = {}) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '../lib', file), 'utf8');
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      require: name => {
        if (name in imports) return imports[name];
        throw Error(`Unexpected import ${name}`);
      },
      Map,
      Set,
      Date,
      Math,
      JSON,
      console,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    }
  );
  return exports;
}

function createTrackingHarness(initialSchedule) {
  const calls = { started: 0, stopped: 0, transmitted: 0, backgroundHandler: null, upserts: [] };
  let currentSchedule = initialSchedule;
  let registered = true;
  const listeners = new Set();

  const gpsSchedule = loadModule('gpsSchedule.ts');
  const service = loadModule('liveTrackingService.ts', {
    './localization': { translateCurrent: x => x },
    'react-native': {
      Platform: { OS: 'android' },
      Alert: { alert: () => {} },
      Linking: { openSettings: () => {} },
      AppState: { addEventListener: () => ({ remove: () => {} }) },
    },
    'expo-location': {
      Accuracy: { High: 4, Balanced: 3 },
      requestForegroundPermissionsAsync: async () => ({ status: 'granted' }),
      getBackgroundPermissionsAsync: async () => ({ status: 'granted' }),
      startLocationUpdatesAsync: async () => { calls.started++; registered = true; },
      stopLocationUpdatesAsync: async () => { calls.stopped++; registered = false; },
      watchPositionAsync: async () => ({ remove: () => {} }),
      getCurrentPositionAsync: async () => null,
      hasStartedLocationUpdatesAsync: async () => registered,
    },
    'expo-battery': {
      BatteryState: { CHARGING: 2, FULL: 3 },
      getBatteryLevelAsync: async () => 0.85,
      getBatteryStateAsync: async () => 1,
      addBatteryStateListener: () => ({ remove: () => {} }),
      addBatteryLevelListener: () => ({ remove: () => {} }),
    },
    'expo-task-manager': {
      defineTask: (_, handler) => { calls.backgroundHandler = handler; },
      isTaskRegisteredAsync: async () => registered,
    },
    'expo-secure-store': {
      getItemAsync: async () => 'tech-1',
      setItemAsync: async () => {},
    },
    './supabase': {
      supabase: {
        from: () => ({
          upsert: async payload => { calls.transmitted++; calls.upserts.push(payload); return { error: null }; },
          update: () => ({ eq: async () => ({ error: null }) }),
          insert: async () => ({ error: null }),
        }),
      },
    },
    './activityRecognitionService': {
      startActivityRecognition: async () => {},
      stopActivityRecognition: () => {},
      classifyActivity: () => 'detenido',
    },
    './locationHistorySampling': { shouldRecordLocationHistory: () => false },
    './kalmanLocationFilter': {
      globalKalmanFilter: {
        reset: () => {},
        filter: (lat, lng, acc) => ({ latitude: lat, longitude: lng, accuracy: acc }),
      },
    },
    './gpsSchedule': gpsSchedule,
    './gpsScheduleStorage': {
      readCachedGpsSchedule: async () => currentSchedule,
      refreshGpsScheduleFromServer: async () => currentSchedule,
      subscribeToGpsSchedule: fn => { listeners.add(fn); return () => listeners.delete(fn); },
      writeCachedGpsSchedule: async next => { currentSchedule = next; return next; },
    },
    '@/components/BackgroundLocationModal': { shouldShowBackgroundLocationPrompt: async () => false },
  });

  return {
    service,
    calls,
    setSchedule: next => {
      currentSchedule = next;
      for (const fn of listeners) fn(next);
    },
  };
}

test('isWithinGpsSchedule allows 24/7 tracking when scheduleEnabled is false', () => {
  const { isWithinGpsSchedule } = loadModule('gpsSchedule.ts');
  const sundayMidnight = new Date(2026, 10, 29, 2, 30);
  assert.equal(isWithinGpsSchedule({
    scheduleEnabled: false,
    startTime: '08:00',
    endTime: '18:00',
    activeDays: [1, 2, 3, 4, 5],
  }, sundayMidnight), true);
});

test('isWithinGpsSchedule enforces weekday and inclusive start / exclusive end time window', () => {
  const { isWithinGpsSchedule } = loadModule('gpsSchedule.ts');
  const schedule = {
    scheduleEnabled: true,
    startTime: '08:00',
    endTime: '18:00',
    activeDays: [1, 2, 3, 4, 5, 6],
  };

  assert.equal(isWithinGpsSchedule(schedule, new Date(2026, 10, 26, 7, 59)), false);
  assert.equal(isWithinGpsSchedule(schedule, new Date(2026, 10, 26, 8, 0)), true);
  assert.equal(isWithinGpsSchedule(schedule, new Date(2026, 10, 26, 17, 59)), true);
  assert.equal(isWithinGpsSchedule(schedule, new Date(2026, 10, 26, 18, 0)), false);
  assert.equal(isWithinGpsSchedule(schedule, new Date(2026, 10, 29, 12, 0)), false);
});

test('isWithinGpsSchedule handles overnight windows across midnight', () => {
  const { isWithinGpsSchedule } = loadModule('gpsSchedule.ts');
  const overnight = {
    scheduleEnabled: true,
    startTime: '22:00',
    endTime: '06:00',
    activeDays: [1, 2, 3, 4, 5],
  };

  assert.equal(isWithinGpsSchedule(overnight, new Date(2026, 10, 23, 23, 0)), true);
  assert.equal(isWithinGpsSchedule(overnight, new Date(2026, 10, 24, 5, 30)), true);
  assert.equal(isWithinGpsSchedule(overnight, new Date(2026, 10, 28, 5, 30)), true);
  assert.equal(isWithinGpsSchedule(overnight, new Date(2026, 10, 29, 5, 30)), false);
  assert.equal(isWithinGpsSchedule(overnight, new Date(2026, 10, 23, 12, 0)), false);
});

test('startLiveTracking respects schedule changes and background task stops outside hours', async () => {
  const offSchedule = {
    scheduleEnabled: true,
    startTime: '00:00',
    endTime: '00:01',
    activeDays: [],
  };
  const h = createTrackingHarness(offSchedule);
  try {
    const started = await h.service.startLiveTracking('tech-1');
    assert.equal(started, false);
    assert.equal(h.calls.started, 0);

    await h.calls.backgroundHandler({
      data: { locations: [{ coords: { latitude: 23.0, longitude: -109.7, accuracy: 5, speed: 0 } }] },
    });
    assert.equal(h.calls.transmitted, 0);
    assert.ok(h.calls.stopped >= 1);

    h.setSchedule({
      scheduleEnabled: false,
      startTime: '08:00',
      endTime: '18:00',
      activeDays: [1, 2, 3, 4, 5, 6],
    });
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(h.calls.started, 1);
  } finally {
    await h.service.stopLiveTracking();
  }
});
