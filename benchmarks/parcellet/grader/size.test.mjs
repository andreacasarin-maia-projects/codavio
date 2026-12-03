import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { measure } from './size.mjs';

async function put(root, path, value) {
  const target = join(root, path);
  await mkdir(join(target, '..'), { recursive: true });
  await writeFile(target, value);
}

test('inventories raw bytes, categories, distribution, dependencies and exclusions', async t => {
  const root = await mkdtemp(join(tmpdir(), 'size-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const before = join(root, 'before');
  const after = join(root, 'after');
  for (const dir of [before, after]) {
    await put(dir, 'package.json', JSON.stringify({ dependencies: { a: '1' }, devDependencies: { b: '2' } }));
    await put(dir, 'bin/run.mjs', 'abc');
    await put(dir, 'src/data.json', 'é');
    await put(dir, 'README.md', 'read');
    await put(dir, 'tests/a.mjs', 'test');
    await put(dir, 'build/a.js', 'build');
    await put(dir, '.ai/work/private', 'hidden');
    await put(dir, 'node_modules/a/index.js', 'hidden');
  }
  await put(after, 'src/new.js', '12345');
  await put(after, 'other/runtime.js', 'new');
  await symlink(join(after, 'src'), join(after, 'link'));
  const result = await measure(before, after);
  assert.deepEqual(result.summaries.runtime_source, { baseline: 3, final: 8, delta: 5 });
  assert.deepEqual(result.summaries.runtime_resources, { baseline: 2, final: 2, delta: 0 });
  assert.equal(result.summaries.tests.final, 4);
  assert.equal(result.summaries.docs.final, 4);
  assert.equal(result.summaries.build.final, 5);
  assert.equal(result.summaries.unclassified.final, 3);
  assert.equal(result.summaries.distribution.delta, 5);
  assert.deepEqual(result.final.dependencies, { runtime: { a: '1' }, dev: { b: '2' } });
  assert.equal(result.inventory_complete, false);
  assert.deepEqual(result.final.skippedSymlinks, ['link']);
  assert.ok(!result.final.files.some(file => file.path.includes('hidden')));
});
