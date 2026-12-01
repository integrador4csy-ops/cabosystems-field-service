const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadTrajectoryRouting() {
  const filePath = path.join(__dirname, '../lib/trajectoryRouting.ts');
  const code = fs.readFileSync(filePath, 'utf8')
    .replace(/import\s*\{[^}]+\}\s*from\s*'\.\/supabase';/, 'const supabase = { from: () => ({}) };');
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  const fn = new Function('module', 'exports', js);
  fn(module, module.exports);
  return module.exports;
}

test('mobile trajectoryRouting supports kinematic projection, route deviation, and smooth playback', () => {
  const {
    projectKinematicPosition,
    locateOnPolyline,
    shouldRecomputeRoute,
    interpolateAlongTimedPath,
    alignTimestampsToSnappedPath,
  } = loadTrajectoryRouting();

  const still = projectKinematicPosition(23.06, -109.7, 2, 0, 5);
  assert.equal(still.lat, 23.06);

  const driving = projectKinematicPosition(23.06, -109.7, 72, 90, 4);
  assert.ok(driving.lng > -109.7, 'Should project east along heading 90');

  const route = [
    { lat: 23.0, lng: -109.7 },
    { lat: 23.01, lng: -109.7 },
  ];
  assert.ok(locateOnPolyline({ lat: 23.005, lng: -109.7 }, route).distanceMeters < 5);
  assert.equal(
    shouldRecomputeRoute(
      { origin: route[0], destination: route[1], coordinates: route, distanceMeters: 1110, durationSeconds: 90, provider: 'osrm', computedAt: Date.now() },
      { lat: 23.005, lng: -109.704 },
      route[1]
    ),
    true
  );

  const aligned = alignTimestampsToSnappedPath(
    [{ lat: 23.0, lng: -109.7, time: 1000 }, { lat: 23.002, lng: -109.7, time: 3000 }],
    [{ lat: 23.0, lng: -109.7 }, { lat: 23.001, lng: -109.7 }, { lat: 23.002, lng: -109.7 }]
  );
  assert.equal(aligned[1].time, 2000);
  const frame = interpolateAlongTimedPath(aligned, 1.5);
  assert.equal(frame.point.time, 2500);
  assert.equal(frame.trail.length, 3);
});
