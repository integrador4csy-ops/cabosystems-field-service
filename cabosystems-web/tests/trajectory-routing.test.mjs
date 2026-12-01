import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const code = readFileSync(new URL('../src/lib/trajectoryRouting.ts', import.meta.url), 'utf8')
  .replace(/import\s*\{[^}]+\}\s*from\s*'\.\/supabase';/, 'const supabase = { from: () => ({}) };');
const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const module = { exports: {} };
vm.runInNewContext(js, { module, exports: module.exports, require, Math, Date, Map, Set, fetch: globalThis.fetch });

const {
  projectKinematicPosition,
  locateOnPolyline,
  shouldRecomputeRoute,
  estimateRemainingEtaSeconds,
  interpolateAlongTimedPath,
  alignTimestampsToSnappedPath,
} = module.exports;

test('projectKinematicPosition clamps slow/stale readings and projects driving heading cleanly', () => {
  const still = projectKinematicPosition(23.06, -109.7, 3, 0, 5);
  assert.equal(still.lat, 23.06);
  assert.equal(still.lng, -109.7);

  // Driving north at 72 km/h (20 m/s) for 4s => ~80m north (+lat)
  const projected = projectKinematicPosition(23.06, -109.7, 72, 0, 4);
  assert.ok(projected.lat > 23.0605 && projected.lat < 23.061, `Unexpected lat ${projected.lat}`);
  assert.ok(Math.abs(projected.lng - -109.7) < 0.00001);

  // Even after 60s without ping, projection caps safely <= 120m (~0.00108 deg)
  const capped = projectKinematicPosition(23.06, -109.7, 100, 0, 60);
  assert.ok(capped.lat - 23.06 <= 0.0012);
});

test('locateOnPolyline detects deviation and computes remaining route distance', () => {
  const route = [
    { lat: 23.0, lng: -109.7 },
    { lat: 23.01, lng: -109.7 },
    { lat: 23.02, lng: -109.7 },
  ];
  const onRoute = locateOnPolyline({ lat: 23.005, lng: -109.7001 }, route);
  assert.ok(onRoute.distanceMeters < 20, `Expected on-route <20m, got ${onRoute.distanceMeters}`);
  assert.ok(onRoute.remainingMeters > 1500 && onRoute.remainingMeters < 1800);

  const offRoute = { lat: 23.005, lng: -109.703 };
  assert.equal(
    shouldRecomputeRoute({ origin: route[0], destination: route[2], coordinates: route, distanceMeters: 2220, durationSeconds: 200, provider: 'osrm', computedAt: Date.now() }, offRoute, route[2]),
    true
  );
  assert.equal(
    shouldRecomputeRoute({ origin: route[0], destination: route[2], coordinates: route, distanceMeters: 2220, durationSeconds: 200, provider: 'osrm', computedAt: Date.now() }, { lat: 23.005, lng: -109.7001 }, route[2]),
    false
  );
});

test('interpolateAlongTimedPath and alignTimestampsToSnappedPath smoothly distribute playback', () => {
  const timed = [
    { lat: 23.0, lng: -109.7, time: 1000 },
    { lat: 23.002, lng: -109.7, time: 2000 },
  ];
  const snapped = alignTimestampsToSnappedPath(timed, [
    { lat: 23.0, lng: -109.7 },
    { lat: 23.001, lng: -109.7 },
    { lat: 23.002, lng: -109.7 },
  ]);
  assert.equal(snapped.length, 3);
  assert.equal(snapped[1].time, 1500);

  const mid = interpolateAlongTimedPath(snapped, 0.5);
  assert.ok(Math.abs(mid.point.lat - 23.0005) < 1e-6);
  assert.equal(mid.point.time, 1250);
  assert.equal(mid.trail.length, 2);

  const eta = estimateRemainingEtaSeconds(5000, 50, 400, 10000);
  assert.equal(eta, 200);
});
