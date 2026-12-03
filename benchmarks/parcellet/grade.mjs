import { spawnSync } from 'node:child_process';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measure } from './grader/size.mjs';

const base = dirname(fileURLToPath(import.meta.url));
const [requestedRun, ...rest] = process.argv.slice(2);
if (!requestedRun || rest.length) throw Error('Usage: npm run grade -- .local/runs/pair-…');
const run = await realpath(resolve(requestedRun));
if (dirname(run) !== await realpath(join(base, '.local/runs'))) {
  throw Error('Select a run directory created by this checkout’s Parcellet benchmark.');
}
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const manifest = await readJson(join(run, 'manifest.json'));
const arms = ['codavio', 'direct'];
if (!manifest.preflightOnly) {
  await Promise.all(arms.map(arm => readJson(join(run, arm, 'session.json'))));
}
const image = 'node@sha256:3ed98443660ff48413b5af19ecefce3b9d50845a901a43420d47cc63a9fddbe9';
const oracle = join(base, 'grader/functional.mjs');
const summary = { preflightOnly: manifest.preflightOnly, arms: {} };
for (const arm of arms) {
  const output = join(run, arm);
  const repo = await realpath(join(output, 'fixture/checkout'));
  if (relative(output, repo) !== 'fixture/checkout') throw Error('Fixture checkout has moved outside its expected directory.');
  const result = spawnSync('docker', [
    'run', '--rm', '--pull=never', '--platform=linux/amd64', '--network=none', '--read-only',
    '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=64', '--memory=256m',
    '--user=65534:65534', '--tmpfs', '/tmp:rw,nosuid,nodev,noexec,size=16m',
    '--mount', `type=bind,src=${repo},dst=/candidate,readonly`,
    '--mount', `type=bind,src=${oracle},dst=/evaluator/functional.mjs,readonly`,
    '--entrypoint', 'node', image, '--input-type=module', '-e',
    'import {gradeFunctional} from "/evaluator/functional.mjs"; console.log(JSON.stringify(await gradeFunctional("/candidate"), null, 2))',
  ], { encoding: 'utf8' });
  if (result.status !== 0) throw Error(`Offline grader failed for ${arm}: ${result.error ?? result.stderr}`);
  const functional = JSON.parse(result.stdout);
  await writeFile(join(output, 'functional.json'), result.stdout);
  const usage = manifest.preflightOnly ? null : await rootUsage(output);
  const size = manifest.preflightOnly ? await measure(join(base, 'seed'), repo) : await readJson(join(output, 'size.json'));
  summary.arms[arm] = {
    functional: {
      score: functional.score,
      passed: functional.families.flatMap(family => family.cases).filter(test => test.pass).length,
      total: functional.families.flatMap(family => family.cases).length,
    },
    customProductionBytes: size.summaries?.custom_production ?? null,
    packageBytes: size.summaries?.distribution ?? null,
    rootUsage: usage,
  };
}
await writeFile(join(run, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`Saved ${join(run, 'summary.json')}`);

async function rootUsage(directory) {
  const turns = await readJson(join(directory, 'turns.json'));
  const last = turns.at(-1)?.response;
  if (!last?.raw || last.error) return null;
  try { return JSON.parse(last.raw).tokenUsage?.total ?? null; }
  catch { return null; }
}
