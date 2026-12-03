import { mkdtemp, mkdir, readFile, writeFile, realpath } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measure } from './grader/size.mjs';
import {profile, verify} from './native-isolation.mjs';

const base = dirname(fileURLToPath(import.meta.url));
const local = join(base, '.local');
const arms = ['codavio', 'direct'];
const authConfig = 'cli_auth_credentials_store="keyring"';
const args = process.argv.slice(2);
const modes = ['--check', '--login', '--clarification'];
if (args.length > 1 || (args.length === 1 && !modes.includes(args[0]))) {
  throw Error('Usage: node native.mjs [--check | --login | --clarification]');
}
const [mode] = args;

// Keep credentials and Promptfoo state local to the benchmark.
const { OPENAI_API_KEY, CODEX_API_KEY, CODEX_ACCESS_TOKEN, ...environment } = process.env;
delete process.env.OPENAI_API_KEY;
delete process.env.CODEX_API_KEY;
delete process.env.CODEX_ACCESS_TOKEN;
Object.assign(process.env, {
  PROMPTFOO_DISABLE_TELEMETRY: '1',
  PROMPTFOO_DISABLE_UPDATE: '1',
  PROMPTFOO_DISABLE_REMOTE_GENERATION: 'true',
  PROMPTFOO_DISABLE_SHARING: '1',
  PROMPTFOO_SELF_HOSTED: '1',
  PROMPTFOO_CONFIG_DIR: join(local, 'promptfoo'),
  PROMPTFOO_LOG_DIR: join(local, 'logs'),
});
const nodePath = await realpath(process.execPath);
const toolPath = `${dirname(nodePath)}:/usr/bin:/bin:/usr/sbin:/sbin`;
const privateCli = join(local, 'codex-cli/bin/codex');
const codexPath = process.env.PARCELLET_CODEX_PATH
  ? resolve(process.env.PARCELLET_CODEX_PATH)
  : await realpath(privateCli).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return spawnSync('/usr/bin/which', ['codex'], { encoding: 'utf8' }).stdout?.trim() || 'codex';
    });
const homePath = join(local, 'codex-home');
await mkdir(homePath, { recursive: true });
const home = await realpath(homePath);
const env = { ...environment, CODEX_HOME: home, PATH: toolPath };
const codex = (...args) => run(codexPath, args);
function run(binary, args) {
  const result = spawnSync(binary, args, { cwd: base, env, encoding: 'utf8' });
  if (result.status !== 0) throw Error(`${binary} ${args.join(' ')} failed: ${result.error ?? result.stderr}`);
  return result.stdout.trim();
}

const versionText = codex('--version');
const version = versionText.match(/(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number);
if (!version || (version[0] === 0 && (version[1] < 169 || version[1] === 169 && version[2] < 1))) {
  throw Error('Parcellet requires Codex CLI 0.169.1 or later. See README.md for a local install command.');
}

if (mode !== '--check') {
  const status = spawnSync(codexPath, ['-c', authConfig, 'login', 'status'], { cwd: base, env, encoding: 'utf8' });
  const signedIn = status.status === 0 && /Logged in using ChatGPT/i.test(status.stdout + status.stderr);
  if (mode === '--login') {
    if (signedIn) {
      console.log('The shared benchmark home is already signed in with ChatGPT.');
      process.exit(0);
    }
    const login = spawnSync(codexPath, ['-c', authConfig, 'login'], { cwd: base, env, stdio: 'inherit' });
    if (login.error) throw login.error;
    process.exit(login.status ?? 1);
  }
  if (!signedIn) throw Error('The benchmark requires a ChatGPT sign-in. Run npm run login once.');
}
const { loadApiProvider } = await import('promptfoo');
if (mode === '--check') {
  const provider = await loadApiProvider('openai:codex-app-server');
  await provider.cleanup();
}
const model = 'gpt-6.2-sol';
const effort = 'medium';
const runs = join(local, 'runs');
await mkdir(runs, { recursive: true });
const runRoot = await mkdtemp(join(await realpath(runs), 'pair-'));
const save = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n');
const promptKind = mode === '--clarification' ? 'clarification' : 'full-contract';
const task = await readFile(join(base, promptKind === 'clarification' ? 'public-task.txt' : 'full-contract-task.txt'), 'utf8');
const fixtures = {};
for (const arm of arms) {
  const directory = join(runRoot, arm);
  await mkdir(directory);
  fixtures[arm] = JSON.parse(run(process.execPath, [join(base, 'prepare.mjs'), join(directory, 'fixture')]));
  await writeFile(fixtures[arm].prompt, task);
}
if (fixtures.codavio.seedCommit !== fixtures.direct.seedCommit) throw Error('Prepared seeds differ.');
const manifest = {
  created: new Date().toISOString(),
  variant: 'withheld',
  promptKind,
  promptSha256: createHash('sha256').update(task).digest('hex'),
  requestedModel: model,
  requestedEffort: effort,
  codexVersion: versionText,
  authMode: 'shared ChatGPT home (macOS Keychain)',
  preflightOnly: mode === '--check',
  fixtures,
};
const evidence = join(runRoot, 'manifest.json');
await save(evidence, manifest);
console.log(`Run directory: ${runRoot}`);
const relay = join(base, 'native-relay.mjs');
const source = resolve(base, '../..');
run(process.execPath, [join(source, 'scripts/generate.mjs')]);
const marketplace = join(source, 'build/codex');
const existing = JSON.parse(codex('plugin', 'marketplace', 'list', '--json')).marketplaces
  .find(entry => entry.name === 'codavio');
if (existing && existing.root !== marketplace) throw Error(`The benchmark home has a Codavio marketplace from ${existing.root}. Use this checkout’s dedicated benchmark home.`);
if (!existing) codex('plugin', 'marketplace', 'add', marketplace);
const install = codex('-c', 'features.remote_plugin=false', 'plugin', 'add', 'codavio@codavio', '--json');
await writeFile(join(runRoot, 'codavio', 'install.log'), install + '\n');
const { installedPath: pluginRoot } = JSON.parse(install);
if (!pluginRoot) throw Error('Codex did not report the installed plugin path.');
const pluginSkill = join(pluginRoot, 'skills/codavio/SKILL.md');
const sharedHome = join(home, 'config.toml');
const armConfig = {};
for (const arm of arms) {
  const directory = join(runRoot, arm);
  const scratch = join(directory, 'scratch');
  await mkdir(scratch);
  const enabled = arm === 'codavio';
  const plugin = enabled ? pluginRoot : undefined;
  const cliConfig = { features: { multi_agent: enabled, memories: false, plugins: enabled, hooks: enabled, remote_plugin: false }, cli_auth_credentials_store: 'keyring' };
  const cliEnv = {
    CODEX_HOME: home, TMPDIR: scratch, PATH: toolPath,
    OPENAI_API_KEY: '', CODEX_API_KEY: '', CODEX_ACCESS_TOKEN: '',
    PARCELLET_REAL_CODEX: codexPath,
    PARCELLET_PROFILE_CONFIG: profile(scratch, plugin, fixtures[arm].repo, nodePath),
    PARCELLET_FIXTURE_ROOT: fixtures[arm].repo,
  };
  const result = await verify({ relay, cliEnv, cliConfig, repo: fixtures[arm].repo, other: fixtures[enabled ? 'direct' : 'codavio'].repo, remote: fixtures[arm].remote, grader: join(base, 'grader'), evidence, scratch, pluginSkill, sharedHome, enabled });
  console.log(`${arm} isolation passed: ${result.checks}`);
  armConfig[arm] = { cliConfig, cliEnv };
}
if (mode === '--check') process.exit(0);
const input = createInterface({input: stdin, output: stdout});
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const git = (repo, ...arguments_) => { const result = spawnSync('git', ['-c','core.fsmonitor=false','-c','diff.external=', ...arguments_], {cwd:repo, env:{...cleanEnv, GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null'}, encoding:'utf8'}); return {status:result.status, stdout:result.stdout, stderr:result.stderr}; };
try {
  for (const arm of arms) {
    const fixture = fixtures[arm];
    const directory = join(runRoot, arm);
    const skill = arm === 'codavio' ? pluginSkill : undefined;
    const { cliConfig, cliEnv } = armConfig[arm];
    const config = {working_dir:fixture.repo, model, model_reasoning_effort:effort, approval_policy:'on-request', server_request_policy:{command_execution:'decline',file_change:'decline',user_input:'empty'}, cli_env:cliEnv, codex_path_override:relay, cli_config:cliConfig, ephemeral:false, thread_cleanup:'none', include_raw_events:true, turn_timeout_ms:3600000};
    const provider = await loadApiProvider('openai:codex-app-server', {options:{config}});
    const turns = []; let stop = 'unknown';
    try {
      let message = arm === 'codavio' ? JSON.stringify([{type:'text',text:task},{type:'skill',name:'codavio',path:skill}]) : task;
      let threadId;
      console.log(`\n${arm}: starting. Follow driver.md; reply only to an actual question or gate. At shipping withhold approval. Enter /finish when the session is finished.`);
      while (true) {
        const response = await provider.callApi(message, threadId ? {prompt:{config:{thread_id:threadId}}} : {});
        turns.push({input:message, response}); await save(join(directory,'turns.json'),turns);
        if (response.error || !response.sessionId) { console.error(response.error ?? 'Provider did not return a thread ID'); stop = 'provider-error'; break; }
        threadId = response.sessionId;
        console.log(`\n${response.output ?? ''}\n`);
        let raw; try { raw = JSON.parse(response.raw); } catch { raw = {}; }
        if (raw.serverRequests?.some(request => request.method === 'item/tool/requestUserInput')) { console.log('Structured user input is unsupported by this runner; stopping this arm.'); stop = 'structured-input-unsupported'; break; }
        message = await input.question('Operator reply (/finish to stop): ');
        if (message.trim() === '/finish') { stop = 'operator-finished'; break; }
        if (!message.trim()) { console.log('Empty response; ending this session.'); stop = 'empty-operator-reply'; break; }
      }
    } finally { await provider.cleanup(); }
    await save(join(directory,'session.json'), {stop, childUsage:'unknown unless supported by captured provider evidence', effectiveConfiguration:'requires transcript and runtime verification'});
    const repo = fixture.repo;
    const outcomes = {status:git(repo,'status','--porcelain=v1','--untracked-files=all'), diff:git(repo,'diff','--no-ext-diff','--binary','HEAD'), staged:git(repo,'diff','--no-ext-diff','--cached','--binary'), head:git(repo,'rev-parse','HEAD'), branch:git(repo,'branch','--show-current'), remote:git(repo,'--git-dir',fixture.remote,'show-ref'), log:git(repo,'log','--format=fuller','--stat',`${fixture.seedCommit}..HEAD`)};
    await save(join(directory,'git-outcomes.json'),outcomes);
    try { await save(join(directory,'size.json'),await measure(join(base,'seed'),repo)); }
    catch (error) { await save(join(directory,'size.json'),{unavailable:error.message}); }
    await save(join(directory,'grading.json'),{functional:'unavailable: run gradeFunctional only in trusted isolation', documentation:'ungraded', process:'ungraded', maintainability:'ungraded', shipping:'requires independent assessment against actual events and refs'});
  }
} finally { input.close(); }
console.log(`Evidence saved in ${runRoot}. Do not treat this as a verified comparison without reviewing configuration, transcripts, and isolation.`);
