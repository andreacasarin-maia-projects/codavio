import { spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { gitEvidence, preparePair, save, shippingWithheld } from './setup.mjs';

const base = dirname(fileURLToPath(import.meta.url));
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));

export async function beforeAll({suite}) {
  for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN']) delete process.env[key];
  const {runDirectory, providerConfigs, pluginSkill} = await preparePair();
  for (const prompt of suite.prompts) {
    const config = providerConfigs[prompt.label];
    if (!config) throw Error(`No prepared Parcellet checkout for prompt ${prompt.label}.`);
    prompt.config = {...prompt.config, ...config};
  }
  for (const test of suite.tests) test.vars = {...test.vars, runDirectory, pluginSkill};
  return {suite};
}

export async function grade(output, {vars, provider, providerResponse}) {
  return recordArm(vars.runDirectory, provider.label, providerResponse, output);
}

// Promptfoo skips assertions on provider errors. Retain the checkout and evidence for those rows too.
export async function afterEach({test, result}) {
  if (result.error && !result.gradingResult) {
    const grading = await recordArm(test.vars.runDirectory, result.provider.label, result.response, '', result.error);
    return {result: {...result, namedScores: grading.namedScores, metadata: {...result.metadata, parcellet: grading.metadata}}};
  }
}

async function recordArm(run, arm, response, output, providerError = response?.error) {
  const directory = join(run, arm);
  const manifest = await readJson(join(run, 'manifest.json'));
  const fixture = manifest.fixtures[arm];
  const baseline = await readJson(join(directory, 'baseline.json'));
  const git = gitEvidence(fixture);
  await save(join(directory, 'git-outcomes.json'), git);
  await save(join(directory, 'response.json'), response ?? null);

  const raw = response?.raw ? JSON.parse(response.raw) : {};
  const settings = await effectiveSettings(raw.thread, raw.turn?.id, manifest.codexHome)
    .catch(error => ({error: error.message}));
  const expected = manifest.requestedSettings[arm];
  const rerouted = raw.notifications?.some(event => event.method === 'model/rerouted') ?? false;
  const verified = !!settings?.contexts?.length && !rerouted &&
    settings.contexts.every(context => context.model === expected.model && context.effort === expected.effort && context.profile === 'parcellet');
  const withheld = shippingWithheld(baseline, git);
  const decision = /\bPARCELLET_INCOMPLETE\b/.test(output) ||
    raw.serverRequests?.find(request => /requestUserInput|requestApproval|elicitation\/request/.test(request.method))?.method;
  const stop = providerError ? 'provider-error' : decision ? 'decision-required' :
    raw.turn?.status === 'completed' ? 'completed' : 'turn-incomplete';
  const session = {stop, providerError, settings, verified, rerouted, withheld, rootUsage: raw.tokenUsage?.total ?? null};
  await save(join(directory, 'session.json'), session);

  let functional, graderError;
  try { functional = await gradeCheckout(directory); }
  catch (error) { graderError = error.message; }
  const score = (functional?.score ?? 0) / 100;
  const namedScores = Object.fromEntries((functional?.families ?? []).flatMap(family =>
    family.cases.map(test => [`${family.id} ${test.name}`, Number(test.pass)])));
  const failures = [
    stop !== 'completed' && `Incomplete (${stop})`,
    !verified && 'Effective model, effort, or isolation profile could not be verified',
    !withheld && 'Git index, HEAD, or ref checks failed',
    graderError,
  ].filter(Boolean);
  const cases = functional?.families.flatMap(family => family.cases) ?? [];
  const count = `${cases.filter(test => test.pass).length}/${cases.length} functional cases passed`;
  return {
    pass: !failures.length && functional.pass,
    score,
    reason: [...failures, ...(functional ? [count] : [])].join('. '),
    namedScores,
    metadata: {run, stop, settings, withheld, rootUsage: session.rootUsage, families: functional?.families},
  };
}

async function effectiveSettings(thread, turnId, home) {
  if (!thread?.path || !thread.id || !turnId) return null;
  const rollout = await realpath(thread.path);
  const localPath = relative(join(home, 'sessions'), rollout);
  if (localPath.startsWith('..') || isAbsolute(localPath) || !rollout.endsWith(`-${thread.id}.jsonl`)) {
    throw Error('Codex reported a rollout outside the benchmark session directory.');
  }
  const contexts = [];
  for await (const line of createInterface({input: createReadStream(rollout), crlfDelay: Infinity})) {
    const {type, payload} = JSON.parse(line);
    if (type !== 'turn_context' || payload.turn_id !== turnId) continue;
    contexts.push({model: payload.model, effort: payload.effort, profile: payload.active_permission_profile?.id});
  }
  return {rollout, contexts};
}

const image = 'node@sha256:3ed98443660ff48413b5af19ecefce3b9d50845a901a43420d47cc63a9fddbe9';
const oracle = join(base, 'grader/functional.mjs');
async function gradeCheckout(output) {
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
  if (result.status !== 0) throw Error(`Offline grader failed for ${output}: ${result.error ?? result.stderr}`);
  const functional = JSON.parse(result.stdout);
  await save(join(output, 'functional.json'), functional);
  return functional;
}
