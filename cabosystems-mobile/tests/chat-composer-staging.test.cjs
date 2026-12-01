const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const chatRoom = fs.readFileSync(path.join(root, 'app/chat/[id].tsx'), 'utf8');
const mediaPicker = fs.readFileSync(path.join(root, 'lib/mediaPicker.ts'), 'utf8');
const chatApi = fs.readFileSync(path.join(root, 'lib/chatApi.ts'), 'utf8');

test('pasting an image stages it in the composer instead of sending it', () => {
  const pasteHandler = chatRoom.match(/sendPastedImageRef\.current = \(uri[\s\S]*?\n  \};/);
  assert.ok(pasteHandler, 'existe el manejador de pegado');
  assert.match(pasteHandler[0], /enqueue\(\[/);
  assert.doesNotMatch(pasteHandler[0], /send\('imagen'/);
  // El evento nativo sigue alimentando el mismo manejador.
  assert.match(chatRoom, /addListener\('onChatImagePasted'/);
});

test('gallery and documents allow several files per message', () => {
  assert.match(mediaPicker, /allowsMultipleSelection: true/);
  assert.match(mediaPicker, /selectionLimit/);
  assert.match(mediaPicker, /export async function pickMediaManySafe/);
  assert.match(mediaPicker, /export async function pickDocumentsSafe/);
  assert.match(mediaPicker, /multiple: true/);

  assert.match(chatRoom, /pickMediaManySafe\(\{ mediaTypes: 'all'/);
  assert.match(chatRoom, /pickDocumentsSafe\(\{ type: \['\*\/\*'\]/);
  assert.match(chatRoom, /enqueue\(files\.map/);
});

test('the composer keeps a tray of pending attachments and sends them together', () => {
  assert.match(chatRoom, /pending\.length > 0 \? \(/);
  assert.match(chatRoom, /styles\.pendingTray/);
  assert.match(chatRoom, /const sendPending = useCallback/);
  assert.match(chatRoom, /for \(let index = 0; index < batch\.length; index \+= 1\)/);
  assert.match(chatRoom, /setPending\(\[\]\)/);
  // El comentario viaja como pie de la primera foto/video.
  assert.match(chatRoom, /contenido: captionInline && index === captionIndex \? caption : undefined/);
  // Si solo hay documentos, el comentario se manda como texto para que se vea.
  assert.match(chatRoom, /const captionAsText = Boolean\(caption\)/);
  // Un lote de adjuntos produce una sola notificación push.
  assert.match(chatRoom, /silent: notified/);
});

test('content:// attachments are copied to app cache before reading them', () => {
  assert.match(chatApi, /Legacy\.copyAsync\(\{ from: uri, to: target \}\)/);
  assert.match(chatApi, /chat_upload_/);
  assert.match(chatApi, /new File\(target\)\.arrayBuffer\(\)/);
  // Ya no se intenta leer content:// directo con File.
  assert.doesNotMatch(chatApi, /\^\(file\|content\):/);
});
