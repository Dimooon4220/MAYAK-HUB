import test from 'node:test';
import assert from 'node:assert/strict';
test('offline demo switches roles and shows assigned groups locally', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k), setItem: (k,v) => store.set(k,v) };
  globalThis.window = {};
  globalThis.location = { reload() {} };
  const demo = await import('../scripts/demo-firebase.js');
  window.mayakDemoRole('coach');
  assert.equal((await demo.getProfile()).approvedRole, 'coach');
  const groups = await demo.hubCall('hubMyGroups');
  assert.equal(groups.groups[0].players.length, 2);
  await assert.rejects(demo.hubCall('hubGroupAdminData'));
  window.mayakDemoRole('parent');
  assert.equal((await demo.hubCall('hubMyGroups')).children.length, 2);
  window.mayakDemoRole('admin');
  assert.ok((await demo.hubCall('hubGroupAdminData')).locations.length);
});
