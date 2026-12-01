import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);

function loadChatApi(supabaseStub) {
  const source = ts.transpileModule(readFileSync(new URL('../src/lib/chatApi.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    exports: module.exports,
    require: (name) => (name === './supabase' ? { supabase: supabaseStub } : require(name)),
    Date,
  });
  return module.exports;
}

test('sortChatGroups puts pinned groups first ordered by pinned_at desc then latest message', () => {
  const { sortChatGroups } = loadChatApi({});
  const sorted = sortChatGroups([
    { id: 'c', nombre: 'C', is_pinned: false, ultimo_mensaje: { created_at: '2026-11-26T12:00:00Z' }, created_at: '2026-11-01T00:00:00Z' },
    { id: 'a', nombre: 'A', is_pinned: true, pinned_at: '2026-11-25T10:00:00Z', ultimo_mensaje: null, created_at: '2026-11-01T00:00:00Z' },
    { id: 'b', nombre: 'B', is_pinned: true, pinned_at: '2026-11-26T10:00:00Z', ultimo_mensaje: null, created_at: '2026-11-01T00:00:00Z' },
  ]);
  assert.deepEqual(Array.from(sorted.map((g) => g.id)), ['b', 'a', 'c']);
});

test('pinChatGroup, unpinChatGroup, and setChatGroupArchived write expected rows and columns', async () => {
  const ops = [];
  const chain = (table) => {
    const entry = { table };
    const api = {
      upsert(payload, opts) { ops.push({ ...entry, op: 'upsert', payload, opts }); return Promise.resolve({ error: null }); },
      delete() { return { eq(k, v) { return { eq(k2, v2) { ops.push({ ...entry, op: 'delete', [k]: v, [k2]: v2 }); return Promise.resolve({ error: null }); } }; } }; },
      update(payload) { return { eq(k, v) { ops.push({ ...entry, op: 'update', payload, [k]: v }); return Promise.resolve({ error: null }); } }; },
    };
    return api;
  };
  const { pinChatGroup, unpinChatGroup, setChatGroupArchived } = loadChatApi({ from: chain });

  await pinChatGroup('g1', 'u1');
  assert.equal(ops[0].table, 'chat_pinned_groups');
  assert.equal(ops[0].op, 'upsert');
  assert.equal(ops[0].payload.grupo_id, 'g1');
  assert.equal(ops[0].payload.profile_id, 'u1');

  await unpinChatGroup('g1', 'u1');
  assert.equal(ops[1].table, 'chat_pinned_groups');
  assert.equal(ops[1].op, 'delete');

  await setChatGroupArchived('g1', true, 'admin1');
  assert.equal(ops[2].table, 'chat_grupos');
  assert.equal(ops[2].payload.archivado, true);
  assert.equal(ops[2].payload.archivado_por, 'admin1');
});
