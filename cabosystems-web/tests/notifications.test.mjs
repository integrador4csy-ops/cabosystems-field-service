import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatChatMessagePreview,
  getGroupInitials,
  stripNotificationEmojis,
} from '../src/lib/notificationPresentation.ts';

const identityT = (key) => key;

test('stripNotificationEmojis removes legacy emoji prefixes cleanly', () => {
  assert.equal(stripNotificationEmojis('📷 Foto · Avance'), 'Foto · Avance');
  assert.equal(stripNotificationEmojis('🎥 Video'), 'Video');
  assert.equal(stripNotificationEmojis('💬 Villa 01'), 'Villa 01');
  assert.equal(stripNotificationEmojis('🔔 Prueba CaboSystems'), 'Prueba CaboSystems');
});

test('formatChatMessagePreview generates emoji-free media labels with optional captions', () => {
  assert.equal(formatChatMessagePreview('imagen', 'Avance en rack', identityT), 'Foto · Avance en rack');
  assert.equal(formatChatMessagePreview('imagen', null, identityT), 'Foto');
  assert.equal(formatChatMessagePreview('video', null, identityT), 'Video');
  assert.equal(formatChatMessagePreview('audio', null, identityT), 'Nota de voz');
  assert.equal(formatChatMessagePreview('documento', 'Plano.pdf', identityT), 'Documento · Plano.pdf');
  assert.equal(formatChatMessagePreview('sticker', null, identityT), 'Sticker');
  assert.equal(formatChatMessagePreview('sistema', null, identityT), 'Avance de tarea');
  assert.equal(formatChatMessagePreview('texto', '', identityT), 'Nuevo mensaje');
});

test('getGroupInitials derives 1-2 uppercase characters', () => {
  assert.equal(getGroupInitials('Villa 12'), 'V1');
  assert.equal(getGroupInitials('Instalación'), 'IN');
  assert.equal(getGroupInitials(''), 'CS');
});
