import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdult, canApproveAlone, validLink, publicSummary } from '../functions/domain.js';
const now = new Date('2026-12-17T12:00:00Z');
test('age is calculated using the Kyiv calendar and rejects invalid dates', () => {
  assert.equal(isAdult('2008-12-17', now), true);
  assert.equal(isAdult('2008-12-18', now), false);
  assert.equal(isAdult('2010-02-30', now), false);
  assert.equal(isAdult('2999-01-01', now), false);
});
test('only pending coaches and adult players can be approved alone', () => {
  assert.equal(canApproveAlone({ requestedRole: 'coach', status: 'pending' }, now), true);
  assert.equal(canApproveAlone({ requestedRole: 'player', status: 'pending', birthDate: '2012-01-01' }, now), false);
  assert.equal(canApproveAlone({ requestedRole: 'parent', status: 'pending' }, now), false);
  assert.equal(canApproveAlone({ requestedRole: 'super_admin', status: 'pending' }, now), false);
});
test('link requires verified guardian, correct roles and consent', () => {
  const parent = { requestedRole: 'parent', status: 'pending', consent: true };
  const player = { requestedRole: 'player', status: 'pending', consent: true };
  assert.equal(validLink(parent, player, true), true);
  assert.equal(validLink(parent, player, false), false);
  assert.equal(validLink(parent, { ...player, status: 'rejected' }, true), false);
  assert.equal(validLink(player, parent, true), false);
});
test('admin summary excludes private fields such as invitation codes', () => {
  const summary = publicSummary('uid', { firstName: 'Test', inviteCode: 'secret', phone: 'private' });
  assert.equal(summary.inviteCode, undefined);
  assert.equal(summary.phone, undefined);
});
