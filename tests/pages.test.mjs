import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, access } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const base = new URL('https://example.org/MAYAK-HUB/');
const html = await readFile(new URL('index.html', root), 'utf8');
const mapText = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
const { imports } = JSON.parse(mapText);
function file(url) {
  assert.ok(url.href.startsWith(base.href), 'Link escapes the project: ' + url.pathname);
  return new URL(url.href.slice(base.href.length), root);
}

test('GitHub Pages assets, manifest and import map stay within the project', async () => {
  const hash = createHash('sha256').update(mapText.replace(/\r\n?/g, '\n')).digest('base64');
  assert.ok(html.includes("'sha256-" + hash + "'"));
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    await access(file(new URL(path, base)));
  }
  const manifest = JSON.parse(await readFile(file(new URL('manifest.webmanifest', base))));
  assert.equal(new URL(manifest.start_url, base).href, base.href);
  assert.equal(new URL(manifest.scope, base).href, base.href);
  for (const icon of manifest.icons) await access(file(new URL(icon.src, base)));
  for (const name of ['coach','parent','player']) {
    const text = await readFile(new URL('src/' + name + '.js', root), 'utf8');
    assert.ok(text.includes('href="./"'), name + ' preview must return to this project');
  }
});

test('Pages loads the real modules and the sign-in form without the local server', async () => {
  // Resolve dependencies as the browser would, then run only the initial UI in memory.
  const memo = new Map();
  async function resolveModule(url) {
    if (memo.has(url.href)) return memo.get(url.href);
    let source = await readFile(file(url), 'utf8');
    for (const [match, specifier] of source.matchAll(/^import .*? from '([^']+)';/gm)) {
      const dependency = Object.hasOwn(imports, specifier)
        ? new URL(imports[specifier], base) : new URL(specifier, url);
      const target = await resolveModule(dependency);
      source = source.replace(match, () => match.replace(specifier, target));
    }
    const uri = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
    memo.set(url.href, uri);
    return uri;
  }
  const entry = html.match(/<script type="module" src="([^"]+)"/)[1];
  const main = await resolveModule(new URL(entry, base));
  const handlers = [];
  const panels = {};
  const app = { addEventListener(type, cb) { if (type === 'click') handlers.push(cb); } };
  globalThis.document = {
    documentElement: { hasAttribute: name => html.includes('<html lang="uk" ' + name + '>') },
    querySelector: selector => selector === '#app' ? app : panels[selector] || null
  };
  globalThis.location = base;
  globalThis.fetch = () => { throw Error('Unexpected network request'); };
  await import(main);
  assert.match(app.innerHTML, /З поверненням/);
  assert.match(app.innerHTML, /src="\.\/public\/mayak-logo.webp"/);
  assert.match(app.innerHTML, /data-action="check-connection"/);
  assert.doesNotMatch(app.innerHTML, /Firebase не налаштовано/);
  for (const handler of handlers) {
    await handler({ target: { closest: s => s === '[data-action]' ? { dataset: { action: 'register' } } : null } });
  }
  assert.match(app.innerHTML, /Створити профіль/);
  const registration = app.innerHTML;
  for (const role of ['player', 'parent', 'coach']) {
    assert.ok(registration.includes('data-role="' + role + '"'));
    const selector = '#' + role + '-area';
    panels[selector] = {};
    globalThis.location = new URL('?' + role + '-preview=1', base);
    if (role === 'coach') globalThis.location.searchParams.set('coach-section', 'dues');
    await import(main + '#' + role);
    await new Promise(setImmediate);
    assert.ok(app.innerHTML.includes('id="' + role + '-area"'));
    assert.match(panels[selector].innerHTML, /Демонстраційний кабінет/);
    if (role === 'coach') assert.match(panels[selector].innerHTML, /внеск/iu);
  }
});
