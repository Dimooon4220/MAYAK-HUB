import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProfile, profileView, imageMatches } from '../functions/profile-domain.js';
const coach = { requestedRole:'coach', firstName:'Test', lastName:'Coach', phone:'+380671234567', consent:true };
test('profile creation ignores client privilege and identity fields', () => {
  const p = validateProfile({ ...coach, status:'approved', approvedRole:'super_admin', email:'other@example.com' }, 'real@example.com');
  assert.equal(p.status, 'pending');
  assert.equal(p.email, 'real@example.com');
  assert.equal(p.approvedRole, undefined);
});
test('invalid role, consent and dates are rejected', () => {
  assert.equal(validateProfile({ ...coach, requestedRole:'super_admin' }, 'a@example.com'), null);
  assert.equal(validateProfile({ ...coach, consent:false }, 'a@example.com'), null);
  assert.equal(validateProfile({ ...coach, requestedRole:'player', birthDate:'2010-02-30', groupName:'U15', inviteCode:'x' }, 'a@example.com'), null);
});
test('profile view omits invitation codes and internal metadata', () => {
  assert.deepEqual(profileView({ firstName:'Test', inviteCode:'secret', reviewedBy:'admin' }), { firstName:'Test' });
});
test('avatar type must match file signature', () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10]);
  assert.equal(imageMatches(png, 'image/png'), true);
  assert.equal(imageMatches(png, 'image/jpeg'), false);
});
