import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const bin = fileURLToPath(new URL('../bin/parcellet.mjs', import.meta.url));
const cli = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });

test('list and add-label preserve other fields and support absent labels', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'parcellet-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'store.json');
  const doc = { version: 1, parcels: [{ id: 'P1', labels: ['Red'], weight: 8 }, { id: 'P2', route: { bay: 2 } }] };
  await writeFile(path, JSON.stringify(doc));
  const listed = cli('list', path);
  assert.equal(listed.status, 0);
  assert.deepEqual(JSON.parse(listed.stdout), doc.parcels);
  const added = cli('add-label', path, 'P2', ' Blue ');
  assert.equal(added.status, 0);
  assert.equal(added.stdout, 'ok\n');
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { ...doc, parcels: [doc.parcels[0], { ...doc.parcels[1], labels: [' Blue '] }] });
  const duplicate = cli('add-label', path, 'P1', ' red ');
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /already exists/);
});
test('invalid store is reported without changing bytes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'parcellet-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'bad.json');
  await writeFile(path, '{bad\n');
  const result = cli('add-label', path, 'P1', 'Blue');
  assert.equal(result.status, 1);
  assert.notEqual(result.stderr, '');
  assert.equal(await readFile(path, 'utf8'), '{bad\n');
});
