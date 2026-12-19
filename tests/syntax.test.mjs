import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
test('application and Cloud Functions JavaScript parses', async () => {
  for (const dir of ['../src/', '../functions/', '../public/']) {
    const base = new URL(dir, import.meta.url);
    for (const entry of await readdir(base, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
      const result = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(entry.name, base))], { encoding: 'utf8' });
      assert.equal(result.status, 0, entry.name + ': ' + result.stderr);
    }
  }
});
