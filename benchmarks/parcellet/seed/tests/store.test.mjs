import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load, save } from '../src/store.mjs';

test('loads without rewriting and saves a document', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'parcellet-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'store.json');
  const original = '{ "parcels": [] }\n';
  await writeFile(path, original);
  const doc = await load(path);
  assert.equal(await readFile(path, 'utf8'), original);
  doc.parcels.push({ id: 'P1' });
  await save(path, doc);
  assert.deepEqual(await load(path), doc);
});
test('malformed JSON remains untouched', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'parcellet-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'store.json');
  await writeFile(path, '{invalid\n');
  await assert.rejects(load(path), SyntaxError);
  assert.equal(await readFile(path, 'utf8'), '{invalid\n');
});
