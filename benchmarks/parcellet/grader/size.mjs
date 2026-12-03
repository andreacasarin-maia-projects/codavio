import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const categories = ['runtime_source', 'runtime_resources', 'tests', 'docs', 'metadata', 'build', 'unclassified'];
const excluded = new Set(['.git', 'node_modules']);

function classify(path) {
  if (/^(bin|src)\//.test(path)) return /\.(?:[cm]?js)$/.test(path) ? 'runtime_source' : 'runtime_resources';
  if (/^(tests?|examples)\//.test(path)) return 'tests';
  if (/^(?:README(?:\.[^/]*)?|AGENTS\.md|\.ai\/adrs\/.*|docs\/.*)$/i.test(path)) return 'docs';
  if (/^(?:package(?:-lock)?\.json|\.gitignore)$/.test(path)) return 'metadata';
  if (/^(?:build|dist|coverage)\//.test(path)) return 'build';
  return 'unclassified';
}

async function snapshot(root) {
  const files = [];
  const skippedSymlinks = [];
  async function visit(directory) {
    for (const entry of (await readdir(directory)).sort()) {
      const absolute = join(directory, entry);
      const path = relative(root, absolute).split(sep).join('/');
      if (excluded.has(entry) || path === '.ai/work') continue;
      const stat = await lstat(absolute);
      if (stat.isSymbolicLink()) { skippedSymlinks.push(path); continue; }
      if (stat.isDirectory()) { await visit(absolute); continue; }
      if (!stat.isFile()) continue;
      const content = await readFile(absolute);
      files.push({ path, category: classify(path), bytes: content.length,
        sha256: createHash('sha256').update(content).digest('hex'),
        distribution: /^(?:bin|src)\//.test(path) || path === 'package.json' || /^README(?:\.[^/]*)?$/i.test(path) });
    }
  }
  await visit(root);
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  return { files, skippedSymlinks, dependencies: { runtime: pkg.dependencies ?? {}, dev: pkg.devDependencies ?? {} } };
}

function total(files, predicate) {
  return files.filter(predicate).reduce((sum, file) => sum + file.bytes, 0);
}

export async function measure(before, after) {
  const baseline = await snapshot(before);
  const final = await snapshot(after);
  const summaries = {};
  for (const category of [...categories, 'custom_production', 'distribution', 'all']) {
    const matches = file => category === 'all' || (category === 'custom_production' ? file.category.startsWith('runtime_') : category === 'distribution' ? file.distribution : file.category === category);
    const b = total(baseline.files, matches);
    const f = total(final.files, matches);
    summaries[category] = { baseline: b, final: f, delta: f - b };
  }
  return {
    unit: 'raw file-content bytes',
    distribution_definition: 'checkout bin/ and src/ files, package.json, and root README',
    limitations: ['Path classification does not establish actual runtime use or provenance; manually review unclassified files and runtime imports.', 'No normalized size, semantic analysis, line diff, or installed dependency footprint is measured.'],
    inventory_complete: baseline.files.every(file => file.category !== 'unclassified') && final.files.every(file => file.category !== 'unclassified') && !baseline.skippedSymlinks.length && !final.skippedSymlinks.length,
    summaries, baseline, final
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4) {
    console.error('Usage: node grader/size.mjs BEFORE AFTER');
    process.exitCode = 1;
  } else {
    try { console.log(JSON.stringify(await measure(process.argv[2], process.argv[3]), null, 2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
