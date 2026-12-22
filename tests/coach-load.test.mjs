import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Exercise the coach UI and its actual event handlers without a Firebase session.
const source = (await readFile(new URL('../src/coach.js', import.meta.url), 'utf8'))
  .replace("import { hubCall } from './firebase.js';", 'let hubCall; export function useStore(fn){ hubCall=fn; }');
const coach = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const profile = { firstName:'Тест', lastName:'Тренер' };
const group = { id:'g', name:'Тестова група' };
const data = { groups:[group], members:[], events:[], attendance:[], submissions:[], absences:[], records:[], awards:[], dues:[] };
function setup(t, store) {
  const original = globalThis.document;
  const panel = {}, handlers = {};
  globalThis.document = { querySelector: s => s === '#coach-area' ? panel : null };
  coach.useStore(store);
  coach.installCoachHandlers({ addEventListener(type, handler){ handlers[type] = handler; } });
  t.after(() => {
    coach.clearCoach();
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  const click = (coachAction, id) => handlers.click({ target:{ closest:() => ({dataset:{coachAction,id}}) } });
  return { panel, click };
}

test('a failed read is distinct from an unassigned coach, including during retry', async t => {
  const { panel, click } = setup(t, async () => { throw Error('Немає зв’язку'); });
  const loading = coach.hydrateCoach(profile);
  assert.match(panel.innerHTML, /Завантажуємо/);
  assert.doesNotMatch(panel.innerHTML, /Групи не призначено/);
  await loading;
  await click('tab', 'dues');
  assert.match(panel.innerHTML, /Немає зв’язку/);
  assert.match(panel.innerHTML, /Спробувати ще раз/);
  assert.doesNotMatch(panel.innerHTML, /Групи не призначено|Без нарахувань/);
  coach.useStore(async () => ({groups:[]}));
  await click('retry');
  assert.match(panel.innerHTML, /Групи не призначено/);
  assert.doesNotMatch(panel.innerHTML, /Немає зв’язку/);
  coach.useStore(async () => data);
  await click('retry');
  assert.match(panel.innerHTML, /Тестова група/);
  assert.match(panel.innerHTML, /Журнал внесків/);
});

test('the scoped roster stays readable when activity access fails, without invented statuses', async t => {
  const { panel, click } = setup(t, async method => {
    if (method === 'activityLoad') throw Error('Відмовлено в доступі');
    assert.equal(method, 'hubMyGroups');
    return {groups:[{...group, players:[{firstName:'Приклад <1>'}]}]};
  });
  await coach.hydrateCoach(profile);
  assert.match(panel.innerHTML, /Тестова група/);
  assert.match(panel.innerHTML, /Приклад &lt;1&gt;/);
  assert.doesNotMatch(panel.innerHTML, /Групи не призначено|Відвідано|Нове тренування/);
  await click('tab','dues');
  assert.match(panel.innerHTML, /Відмовлено в доступі/);
  assert.doesNotMatch(panel.innerHTML, /Оплачено|Без нарахувань/);
  coach.useStore(async () => data);
  await click('retry');
  assert.match(panel.innerHTML, /Журнал внесків/);
  assert.doesNotMatch(panel.innerHTML, /Відмовлено в доступі/);
});

test('a previous session cannot replace the current coach’s groups', async t => {
  let finish;
  const { panel } = setup(t, () => new Promise(resolve => { finish = resolve; }));
  const previous = coach.hydrateCoach(profile);
  coach.clearCoach();
  coach.useStore(async () => ({groups:[]}));
  await coach.hydrateCoach({firstName:'Інший'});
  finish(data);
  await previous;
  assert.match(panel.innerHTML, /Групи не призначено/);
  assert.doesNotMatch(panel.innerHTML, /Тестова група/);
});
