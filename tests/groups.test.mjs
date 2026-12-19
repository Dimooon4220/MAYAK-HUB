import test from 'node:test';
import assert from 'node:assert/strict';
import { sports, approvedAs, cleanText, groupInput } from '../functions/group-domain.js';
test('group input validates sport and trims text', () => {
  assert.deepEqual(groupInput({ name: '  U15 ', sport: 'Флорбол', description: '  Junior ' }),
    { name: 'U15', sport: 'Флорбол', description: 'Junior' });
  assert.equal(groupInput({ name: 'U15', sport: 'Unknown' }), null);
  assert.equal(groupInput({ name: '', sport: sports[0] }), null);
  assert.equal(cleanText('x'.repeat(101), 100), null);
});
test('only approved roles can be assigned to groups', () => {
  assert.equal(approvedAs({ status: 'pending', approvedRole: 'coach' }, 'coach'), false);
  assert.equal(approvedAs({ status: 'approved', approvedRole: 'player' }, 'coach'), false);
  assert.equal(approvedAs({ status: 'approved', approvedRole: 'coach' }, 'coach'), true);
});
