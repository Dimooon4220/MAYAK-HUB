import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRegistration, profileFromRegistration } from '../src/validation.js';
const valid = { role: 'player', firstName: 'Іван', lastName: 'Тест', email: 'ivan@example.com', password: 'password123', confirmPassword: 'password123', birthDate: '2010-01-02', groupName: 'Ліцей 12', inviteCode: 'MAYAK', consent: true };
test('valid player registration', () => assert.deepEqual(validateRegistration(valid), {}));
test('admin role and missing consent rejected', () => {
  const errors = validateRegistration({ ...valid, role: 'super_admin', consent: false });
  assert.ok(errors.role); assert.ok(errors.consent);
});
test('password mismatch and future birth date rejected', () => {
  const errors = validateRegistration({ ...valid, confirmPassword: 'different', birthDate: '2999-01-01' });
  assert.ok(errors.confirmPassword); assert.ok(errors.birthDate);
});
test('parent requires child, code and phone', () => {
  const errors = validateRegistration({ ...valid, role: 'parent', inviteCode: '', childName: '', phone: '' });
  assert.ok(errors.childName); assert.ok(errors.inviteCode); assert.ok(errors.phone);
});
test('coach requires phone and does not require invitation', () => {
  const errors = validateRegistration({ ...valid, role: 'coach', inviteCode: '', phone: '+380671234567' });
  assert.deepEqual(errors, {});
});
test('stored profile excludes credentials and never grants privileges', () => {
  const p = profileFromRegistration(valid);
  assert.equal(p.status, 'pending'); assert.equal(p.requestedRole, 'player');
  assert.equal(p.password, undefined); assert.equal(p.confirmPassword, undefined);
});
