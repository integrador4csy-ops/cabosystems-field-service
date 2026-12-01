import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'src/components/layout/NotificationCenter.tsx'), 'utf8');

test('notification center toggles panel cleanly, hydrates group photos and marks unread via action or item click', () => {
  assert.match(source, /onClick=\{\(\) => setOpen\(\(prev\) => !prev\)\}/);
  assert.match(source, /from\('chat_grupos'\)[\s\S]*?\.select\('id, nombre, foto_url'\)/);
  assert.match(source, /onClick=\{\(\) => void markAllRead\(\)\}/);
  assert.match(source, /\.update\(\{ read_at: readAt \}\)\s*\.eq\('user_id', user(?:\.id|Id)\)\s*\.is\('read_at', null\)/);
});
