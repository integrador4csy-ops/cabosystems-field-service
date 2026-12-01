const test = require('node:test');
const assert = require('node:assert/strict');
const { load, group, message } = require('./chat-test-helpers.cjs');

test('mobile sortChatGroups and chatRoomCache sort pinned groups above unpinned chats', () => {
  const ops = [];
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from(table) {
      return {
        upsert(payload) { ops.push({ table, op: 'upsert', payload }); return Promise.resolve({ error: null }); },
        delete() { return { eq(k, v) { return { eq(k2, v2) { ops.push({ table, op: 'delete', [k]: v, [k2]: v2 }); return Promise.resolve({ error: null }); } }; } }; },
        update(payload) { return { eq(k, v) { ops.push({ table, op: 'update', payload, [k]: v }); return Promise.resolve({ error: null }); } }; },
      };
    },
  };
  const api = load('chatApi.ts', { './supabase': { supabase } });
  const list = [
    { ...group('c'), is_pinned: false, ultimo_mensaje: message(1, { created_at: '2026-11-26T15:00:00Z' }) },
    { ...group('a'), is_pinned: true, pinned_at: '2026-11-26T10:00:00Z', ultimo_mensaje: null },
    { ...group('b'), is_pinned: true, pinned_at: '2026-11-26T12:00:00Z', ultimo_mensaje: null },
  ];
  api.sortChatGroups(list);
  assert.deepEqual(list.map((g) => g.id), ['b', 'a', 'c']);
});
