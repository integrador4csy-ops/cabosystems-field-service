const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadOfflineAuth() {
  const exports = {};
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../lib/offlineAuth.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  vm.runInNewContext(compiled, {
    exports,
    module: { exports },
    require: (name) => {
      throw new Error(`Unexpected require: ${name}`);
    },
    Date,
    Error,
    JSON,
    Promise,
  });
  return exports;
}

function createMemoryManager(mod) {
  let secret = null;
  let payload = null;
  let seq = 0;
  return {
    readRaw: () => ({ secret, payload }),
    manager: mod.createOfflineAuthManager({
      readSecret: async () => secret,
      writeSecret: async (v) => { secret = v; },
      deleteSecret: async () => { secret = null; },
      readPayload: async () => payload,
      writePayload: async (v) => { payload = v; },
      deletePayload: async () => { payload = null; },
      sha256: async (v) => crypto.createHash('sha256').update(v).digest('hex'),
      randomSalt: () => `salt-${++seq}`,
    }),
  };
}

const sampleUser = (id = 'u-1', email = 'tech@csy.mx') => ({
  id,
  email,
  app_metadata: {},
  user_metadata: { nombre: 'Tech One' },
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
});

const sampleSession = (id = 'u-1', email = 'tech@csy.mx', refresh = 'rt-1') => ({
  access_token: 'at-1',
  refresh_token: refresh,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) - 7200, // expired 2h ago
  user: sampleUser(id, email),
});

const sampleProfile = (id = 'u-1', email = 'tech@csy.mx', activo = true) => ({
  id,
  email,
  nombre: 'Tech One',
  rol: 'instalador',
  activo,
});

test('offline startup restores expired session only when user did not explicitly sign out', async () => {
  const mod = loadOfflineAuth();
  const { manager } = createMemoryManager(mod);

  await manager.save({
    session: sampleSession(),
    profile: sampleProfile(),
    password: 'SecretPassword123',
  });

  const restored = await manager.restoreStartup();
  assert.ok(restored);
  assert.equal(restored.session.user.id, 'u-1');
  assert.equal(restored.session.refresh_token, 'rt-1');
  assert.equal(restored.profile.nombre, 'Tech One');

  // Preserve password hash when token refreshes without password argument
  await manager.save({
    session: sampleSession('u-1', 'tech@csy.mx', 'rt-2'),
    profile: sampleProfile(),
  });
  assert.equal(await manager.readRefreshToken('u-1'), 'rt-2');
  const verifiedAfterRefresh = await manager.verifyPassword('TECH@CSY.MX', 'SecretPassword123');
  assert.ok(verifiedAfterRefresh);

  // Explicit sign out blocks automatic startup restore, but allows password or biometric unlock
  await manager.markExplicitSignOut();
  assert.equal(await manager.restoreStartup(), null);

  assert.equal(await manager.verifyPassword('tech@csy.mx', 'WrongPass'), null);
  assert.equal(await manager.verifyPassword('other@csy.mx', 'SecretPassword123'), null);

  const unlockedWithPass = await manager.verifyPassword('tech@csy.mx', '  SecretPassword123  ');
  assert.ok(unlockedWithPass);
  assert.equal(unlockedWithPass.session.user.id, 'u-1');
  assert.ok(await manager.restoreStartup(), 'Successful offline unlock clears explicitSignOut');

  await manager.markExplicitSignOut();
  assert.equal(await manager.unlockByEmail('other@csy.mx'), null);
  const unlockedBio = await manager.unlockByEmail('tech@csy.mx');
  assert.ok(unlockedBio);
  assert.equal(unlockedBio.profile.id, 'u-1');
});

test('suspended account wipes offline auth snapshot and blocks offline unlock', async () => {
  const mod = loadOfflineAuth();
  const { manager, readRaw } = createMemoryManager(mod);

  await manager.save({
    session: sampleSession(),
    profile: sampleProfile('u-1', 'tech@csy.mx', true),
    password: 'SecretPassword123',
  });
  assert.ok(await manager.restoreStartup());

  await manager.save({
    session: sampleSession(),
    profile: sampleProfile('u-1', 'tech@csy.mx', false),
  });

  assert.equal(readRaw().secret, null);
  assert.equal(readRaw().payload, null);
  assert.equal(await manager.restoreStartup(), null);
  assert.equal(await manager.verifyPassword('tech@csy.mx', 'SecretPassword123'), null);
  assert.equal(await manager.unlockByEmail('tech@csy.mx'), null);
});

test('isOfflineNetworkError distinguishes connectivity errors from auth rejections', () => {
  const mod = loadOfflineAuth();
  assert.equal(mod.isOfflineNetworkError({ name: 'AuthRetryableFetchError', message: 'Failed' }), true);
  assert.equal(mod.isOfflineNetworkError(new Error('Network request failed')), true);
  assert.equal(mod.isOfflineNetworkError(new Error('The operation was aborted')), true);
  assert.equal(mod.isOfflineNetworkError(new Error('Invalid login credentials')), false);
  assert.equal(mod.isOfflineNetworkError(new Error('invalid_grant')), false);
});
