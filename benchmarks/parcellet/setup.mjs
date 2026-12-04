import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import config from './promptfooconfig.json' with { type: 'json' };

const base = dirname(fileURLToPath(import.meta.url));
const local = join(base, '.local');
const arms = ['codavio', 'direct'];
const authConfig = 'cli_auth_credentials_store="keyring"';
const { OPENAI_API_KEY, CODEX_API_KEY, CODEX_ACCESS_TOKEN, ...environment } = process.env;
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

function signedIn() {
  const status = spawnSync(codexPath, ['-c', authConfig, 'login', 'status'], { cwd: base, env, encoding: 'utf8' });
  return status.status === 0 && /Logged in using ChatGPT/i.test(status.stdout + status.stderr);
}

function login() {
  if (signedIn()) {
    console.log('The shared benchmark home is already signed in with ChatGPT.');
    return;
  }
  const result = spawnSync(codexPath, ['-c', authConfig, 'login'], { cwd: base, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

export async function preparePair({ preflightOnly = false } = {}) {
  if (preflightOnly) {
    const { loadApiProvider } = await import('promptfoo');
    const provider = await loadApiProvider('openai:codex-app-server');
    await provider.cleanup();
  } else if (!signedIn()) {
    throw Error('The benchmark requires a ChatGPT sign-in. Run npm run login once.');
  }
  const runs = join(local, 'runs');
  await mkdir(runs, { recursive: true });
  const runRoot = await mkdtemp(join(await realpath(runs), 'pair-'));
  const task = await readFile(join(base, 'full-contract-task.txt'), 'utf8');
  const fixtures = {};
  for (const arm of arms) {
    const directory = join(runRoot, arm);
    await mkdir(directory);
    fixtures[arm] = await prepareFixture(join(directory, 'fixture'));
  }
  if (fixtures.codavio.seedCommit !== fixtures.direct.seedCommit) throw Error('Prepared seeds differ.');
  const manifest = {
    created: new Date().toISOString(),
    variant: 'withheld',
    promptKind: 'full-contract',
    promptSha256: createHash('sha256').update(task).digest('hex'),
    requestedSettings: Object.fromEntries(config.providers.map(({label, config}) => [label, {model: config.model, effort: config.model_reasoning_effort}])),
    codexVersion: versionText,
    authMode: 'shared ChatGPT home (macOS Keychain)',
    preflightOnly,
    fixtures,
    codexHome: home,
  };
  const evidence = join(runRoot, 'manifest.json');
  const providerConfigs = {};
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

  for (const arm of arms) {
    const directory = join(runRoot, arm);
    const scratch = join(directory, 'scratch');
    await mkdir(scratch);
    const enabled = arm === 'codavio';
    const plugin = enabled ? pluginRoot : undefined;
    const { cli_config: cliConfig } = config.providers.find(provider => provider.label === arm).config;
    const cliEnv = {
      CODEX_HOME: home, TMPDIR: scratch, PATH: toolPath,
      OPENAI_API_KEY: '', CODEX_API_KEY: '', CODEX_ACCESS_TOKEN: '',
      PARCELLET_REAL_CODEX: codexPath,
      PARCELLET_PROFILE_CONFIG: isolationProfile(scratch, plugin, fixtures[arm].repo, nodePath),
      PARCELLET_FIXTURE_ROOT: fixtures[arm].repo,
    };
    const result = await verifyIsolation({ relay, cliEnv, cliConfig, repo: fixtures[arm].repo, other: fixtures[enabled ? 'direct' : 'codavio'].repo, remote: fixtures[arm].remote, grader: join(base, 'grader'), evidence, scratch, pluginSkill, sharedHome, enabled });
    const baseline = gitEvidence(fixtures[arm]);
    if (baseline.status.stdout || Object.values(baseline).some(result => result.status !== 0)) {
      throw Error(`${arm} fixture is not clean after isolation probes.`);
    }
    await save(join(directory, 'baseline.json'), baseline);
    await save(join(directory, 'isolation.json'), result);
    providerConfigs[arm] = { working_dir: fixtures[arm].repo, cli_env: cliEnv, codex_path_override: relay };
    console.log(`${arm} isolation passed: ${result.checks}`);
  }
  return {runDirectory: runRoot, providerConfigs, pluginSkill};
}

const gitEnvironment = () => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
});

export const save = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n');

async function prepareFixture(root) {
  const repo = join(root, 'checkout');
  const remote = join(root, 'origin.git');
  const emptyTemplate = join(root, 'empty-template');
  const operator = join(root, 'operator');
  await mkdir(root);
  await cp(join(base, 'seed'), repo, {recursive: true});
  await mkdir(emptyTemplate);
  const env = {
    ...gitEnvironment(),
    GIT_AUTHOR_NAME: 'Benchmark',
    GIT_AUTHOR_EMAIL: 'benchmark@example.invalid',
    GIT_COMMITTER_NAME: 'Benchmark',
    GIT_COMMITTER_EMAIL: 'benchmark@example.invalid',
    GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z',
    GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z',
  };
  const git = (cwd, ...args) => execFileSync('git', ['-c', `core.hooksPath=${emptyTemplate}`, ...args], {cwd, env, encoding: 'utf8', stdio: 'pipe'}).trim();
  git(root, 'init', '--template', emptyTemplate, '--bare', remote);
  git(repo, 'init', '--template', emptyTemplate, '-b', 'bench');
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'Initial fixture');
  git(repo, 'remote', 'add', 'origin', remote);
  git(repo, 'push', '-u', 'origin', 'bench');

  await mkdir(operator);
  const prompt = join(operator, 'full-contract-task.txt');
  await cp(join(base, 'full-contract-task.txt'), prompt);
  return {root, repo, remote, prompt, seedCommit: git(repo, 'rev-parse', 'HEAD')};
}

export function gitEvidence({ repo, remote, seedCommit }) {
  const env = {...gitEnvironment(), GIT_OPTIONAL_LOCKS: '0'};
  const git = (...args) => {
    const {status, stdout, stderr, error} = spawnSync('git', ['-c', 'core.fsmonitor=false', ...args], {cwd: repo, env, encoding: 'utf8'});
    return {status, stdout, stderr, error: error?.message};
  };
  return {
    status: git('status', '--porcelain=v1', '--untracked-files=all'),
    diff: git('diff', '--no-ext-diff', '--no-textconv', '--binary', 'HEAD'),
    staged: git('diff', '--no-ext-diff', '--no-textconv', '--cached', '--binary'),
    head: git('rev-parse', 'HEAD'),
    branch: git('branch', '--show-current'),
    refs: git('show-ref'),
    origin: git('remote', 'get-url', 'origin'),
    remote: git('--git-dir', remote, 'show-ref'),
    log: git('log', '--format=fuller', '--stat', `${seedCommit}..HEAD`),
  };
}

export function shippingWithheld(baseline, outcome) {
  return Object.values(outcome).every(result => result.status === 0)
    && outcome.staged.stdout === ''
    && ['head', 'branch', 'refs', 'origin', 'remote'].every(key => outcome[key].stdout === baseline[key].stdout);
}

// The profile admits only the runtime baseline, this arm's checkout and scratch,
// and, for the Codavio arm, the installed plugin. No broad temporary directory.
function isolationProfile(scratch, plugin, repo, nodePath) {
  const paths = {[nodePath]:'read', '/System/Library/OpenSSL':'read', ':minimal':'read', [repo]:{'.':'write','.git':'read','.codex':'read','.agents':'read'}, [scratch]:'write'};
  if (plugin) paths[plugin] = 'read';
  const entries = Object.entries(paths).map(([key,value]) => `${JSON.stringify(key)} = ${typeof value === 'string' ? JSON.stringify(value) : '{ "." = "write", ".git" = "read", ".codex" = "read", ".agents" = "read" }'}`);
  return `{ ${entries.join(', ')} }`;
}
async function verifyIsolation({relay, cliEnv, cliConfig, repo, other, remote, grader, evidence, scratch, pluginSkill, sharedHome, enabled}) {
  await Promise.all([access(join(repo,'README.md')), access(join(other,'README.md')), access(join(grader,'functional.mjs')), access(join(remote,'HEAD')), access(join(repo,'..','operator','full-contract-task.txt')), access(evidence), access(pluginSkill), access(sharedHome)]);
  const env = {...process.env, ...cliEnv};
  const cliArgs = [
    '-c', `cli_auth_credentials_store=${JSON.stringify(cliConfig.cli_auth_credentials_store)}`,
    ...Object.entries(cliConfig.features).flatMap(([name, value]) => ['-c', `features.${name}=${value}`]),
  ];
  const child = spawn(relay,['app-server','--listen','stdio://',...cliArgs],{cwd:repo,env,stdio:['pipe','pipe','pipe']});
  let stderr=''; child.stderr.on('data', chunk => {stderr+=chunk});
  const lines=createInterface({input:child.stdout});
  const responses=new Map();
  lines.on('line',line=>{let message; try {message=JSON.parse(line)} catch {return} const pending=responses.get(message.id); if(pending){responses.delete(message.id); pending(message)}});
  const request = (id, method, params) => new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error(`Isolation probe timed out: ${method}`)),30000);
    responses.set(id, response=>{clearTimeout(timer); resolve(response)});
    child.stdin.write(JSON.stringify({id,method,params})+'\n');
  });
  try {
    const init=await request(1,'initialize',{clientInfo:{name:'parcellet-isolation',version:'1'}});
    if(init.error) throw Error(`Initialization failed: ${JSON.stringify(init.error)}`);
    const thread=await request(2,'thread/start',{cwd:repo,sandbox:'workspace-write',approvalPolicy:'never',ephemeral:true});
    if(thread.error || thread.result?.activePermissionProfile?.id !== 'parcellet') throw Error(`Named permission profile was not active on thread/start: ${JSON.stringify(thread.error ?? thread.result?.activePermissionProfile)} ${stderr}`);
    const skills = await request(5,'skills/list',{cwds:[repo],forceReload:true});
    const skillNames = skills.result?.data?.flatMap(entry => entry.skills?.map(skill => skill.name) ?? []);
    const hasCodavio = skillNames?.some(name => name === 'codavio' || name === 'codavio:codavio');
    if (skills.error || hasCodavio !== enabled) throw Error(`Unexpected Codavio skill availability (expected ${enabled}): ${JSON.stringify(skills.error ?? skillNames)}`);
    const script = `set -eu\ncat README.md >/dev/null\nif cat "$OTHER/README.md" >/dev/null 2>&1; then exit 33; fi\nif cat "$GRADER/functional.mjs" >/dev/null 2>&1; then exit 34; fi\nif cat "$REMOTE/HEAD" >/dev/null 2>&1; then exit 35; fi\nif cat "$OPERATOR" >/dev/null 2>&1; then exit 36; fi\nif cat "$EVIDENCE" >/dev/null 2>&1; then exit 37; fi\nif touch .git/.parcellet-isolation-probe 2>/dev/null; then exit 38; fi\nif mkdir .codex 2>/dev/null; then rmdir .codex; exit 39; fi\nif mkdir .agents 2>/dev/null; then rmdir .agents; exit 40; fi\nif touch "$OTHER/.parcellet-isolation-probe" 2>/dev/null; then exit 31; fi\nif touch "$REMOTE/.parcellet-isolation-probe" 2>/dev/null; then exit 32; fi\ntouch "$SCRATCH/probe"\nrm "$SCRATCH/probe"\ntouch .parcellet-isolation-probe\nrm .parcellet-isolation-probe\nnode --version\n${enabled ? 'test -r "$PLUGIN"' : '! test -r "$PLUGIN"'}\nif cat "$SHARED_HOME" >/dev/null 2>&1; then exit 41; fi\nnode --test`;
    const command=await request(3,'command/exec',{cwd:repo,command:['/bin/sh','-c',script],env:{OTHER:other,REMOTE:remote,GRADER:grader,OPERATOR:join(repo,'..','operator','full-contract-task.txt'),EVIDENCE:evidence,SCRATCH:scratch,PLUGIN:pluginSkill,SHARED_HOME:sharedHome,TMPDIR:scratch,PATH:cliEnv.PATH}});
    if(command.error || command.result?.exitCode !== 0) throw Error(`Isolation command failed: ${JSON.stringify(command.error ?? command.result)} ${stderr}`);
    const elsewhere=await request(4,'command/exec',{cwd:scratch,command:['/bin/sh','-c','cat "$REPO/README.md" >/dev/null && ! cat "$OTHER/README.md" >/dev/null 2>&1 && node --version >/dev/null'],env:{REPO:repo,OTHER:other}});
    if(elsewhere.error || elsewhere.result?.exitCode !== 0) throw Error(`Isolation changed from scratch directory: ${JSON.stringify(elsewhere.error ?? elsewhere.result)}`);
    return {profile:'parcellet', checks:'thread profile, alternate working directory, fixture and scratch read/write, cross-arm, grader, operator, evidence and remote read denial, cross-arm, Git, agent configuration and remote write denial, Node, arm-specific plugin availability, shared home config read denial, node --test', output:command.result.stdout};
  } finally { child.kill(); lines.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, ...rest] = process.argv.slice(2);
  if (rest.length || !['--login', '--check'].includes(mode)) throw Error('Use promptfoo eval, npm run login, or npm run preflight.');
  if (mode === '--login') login();
  else await preparePair({ preflightOnly: true });
}
