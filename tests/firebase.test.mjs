import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
test('Spark client registers and writes a pending profile without Functions', async () => {
  const uri = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  const store = await readFile(new URL('../src/spark-store.js', import.meta.url), 'utf8');
  const source = (await readFile(new URL('../src/firebase.js', import.meta.url), 'utf8'))
    .replace("import { firebaseConfig as config } from '/firebase-config.local.js';", "const config = { apiKey:'test', projectId:'demo-test' };")
    .replace("'./spark-store.js'", JSON.stringify(uri(store)));
  const storage = new Map(), calls = [];
  globalThis.sessionStorage = { getItem:k => storage.get(k) || null, setItem:(k,v) => storage.set(k,v), removeItem:k => storage.delete(k) };
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.includes('/accounts:signUp')) return Response.json({ localId:'uid1', email:'test@example.com', idToken:'id', refreshToken:'refresh', expiresIn:'3600' });
    if (url.includes('/mayak_hub_')) return Response.json({}, { status:404 });
    if (url.endsWith('/documents:commit')) return Response.json({ writeResults:[] });
    throw new Error('Unexpected request');
  };
  const client = await import(uri(source));
  await client.signUp('TEST@example.com','password123');
  assert.equal(client.currentSession().uid,'uid1');
  assert.equal(await client.getProfile(),null);
  await client.createProfile({ requestedRole:'coach', firstName:'Іван', lastName:'Тест', consent:true });
  const commit = calls.at(-1);
  assert.equal(commit.options.headers.Authorization,'Bearer id');
  assert.equal(JSON.parse(commit.options.body).writes[0].update.fields.status.stringValue,'pending');
  assert.ok(calls.every(c => !c.url.includes('cloudfunctions')));
  client.signOut();
  assert.equal(client.currentSession(),null);
  assert.equal(storage.size,0);
});
