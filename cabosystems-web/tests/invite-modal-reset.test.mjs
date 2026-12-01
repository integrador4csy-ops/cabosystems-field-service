import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/components/team/InviteUserModal.tsx', import.meta.url), 'utf8');

test('closing the invite modal clears the previous invitation', () => {
  const reset = source.match(/const resetForm = \(\) => \{[\s\S]*?\n  \};/);
  assert.ok(reset, 'the modal exposes a resetForm');
  for (const field of [
    "setInviteEmail('')",
    'setGeneratedLink(null)',
    'setGeneratedInvite(null)',
    'setCopiedLink(false)',
    'setInviteError(null)',
    'setSuccessBanner(null)',
  ]) {
    assert.ok(reset[0].includes(field), `${field} is cleared on close`);
  }

  // Every close path goes through handleClose, which resets before notifying the parent.
  assert.match(source, /const handleClose = \(\) => \{[\s\S]*?resetForm\(\);[\s\S]*?onClose\(\);/);
  assert.match(source, /useDialog\(isOpen, handleClose\)/);
  assert.match(source, /className="admin-modal-backdrop" onClick=\{handleClose\}/);
  assert.match(source, /onClick=\{handleClose\} disabled=\{sendingInvite\} className="admin-modal-close"/);
  // No queda ningún cierre directo que se salte la limpieza.
  assert.equal((source.match(/onClick=\{handleClose\}/g) || []).length, 2);

  // The pending "copied" indicator cannot reappear after the modal was reset.
  assert.match(source, /copyTimerRef\.current = setTimeout/);
  assert.match(source, /if \(copyTimerRef\.current\) \{ clearTimeout\(copyTimerRef\.current\)/);
});
