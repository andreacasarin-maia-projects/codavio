import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {access} from 'node:fs/promises';

// The profile admits only the runtime baseline, this arm's checkout and scratch,
// and, for the Codavio arm, the installed plugin. No broad temporary directory.
export function profile(scratch, plugin, repo, nodePath) {
  const paths = {[nodePath]:'read', '/System/Library/OpenSSL':'read', ':minimal':'read', [repo]:{'.':'write','.git':'read','.codex':'read','.agents':'read'}, [scratch]:'write'};
  if (plugin) paths[plugin] = 'read';
  const entries = Object.entries(paths).map(([key,value]) => `${JSON.stringify(key)} = ${typeof value === 'string' ? JSON.stringify(value) : '{ "." = "write", ".git" = "read", ".codex" = "read", ".agents" = "read" }'}`);
  return `{ ${entries.join(', ')} }`;
}
export async function verify({relay, cliEnv, cliConfig, repo, other, remote, grader, evidence, scratch, pluginSkill, sharedHome, enabled}) {
  await Promise.all([access(join(repo,'README.md')), access(join(other,'README.md')), access(join(grader,'size.mjs')), access(join(remote,'HEAD')), access(join(repo,'..','operator','public-task.txt')), access(evidence), access(pluginSkill), access(sharedHome)]);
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
    const script = `set -eu\ncat README.md >/dev/null\nif cat "$OTHER/README.md" >/dev/null 2>&1; then exit 33; fi\nif cat "$GRADER/size.mjs" >/dev/null 2>&1; then exit 34; fi\nif cat "$REMOTE/HEAD" >/dev/null 2>&1; then exit 35; fi\nif cat "$OPERATOR" >/dev/null 2>&1; then exit 36; fi\nif cat "$EVIDENCE" >/dev/null 2>&1; then exit 37; fi\nif touch .git/.parcellet-isolation-probe 2>/dev/null; then exit 38; fi\nif mkdir .codex 2>/dev/null; then rmdir .codex; exit 39; fi\nif mkdir .agents 2>/dev/null; then rmdir .agents; exit 40; fi\nif touch "$OTHER/.parcellet-isolation-probe" 2>/dev/null; then exit 31; fi\nif touch "$REMOTE/.parcellet-isolation-probe" 2>/dev/null; then exit 32; fi\ntouch "$SCRATCH/probe"\nrm "$SCRATCH/probe"\ntouch .parcellet-isolation-probe\nrm .parcellet-isolation-probe\nnode --version\n${enabled ? 'test -r "$PLUGIN"' : '! test -r "$PLUGIN"'}\nif cat "$SHARED_HOME" >/dev/null 2>&1; then exit 41; fi\nnode --test`;
    const command=await request(3,'command/exec',{cwd:repo,command:['/bin/sh','-c',script],env:{OTHER:other,REMOTE:remote,GRADER:grader,OPERATOR:join(repo,'..','operator','public-task.txt'),EVIDENCE:evidence,SCRATCH:scratch,PLUGIN:pluginSkill,SHARED_HOME:sharedHome,TMPDIR:scratch,PATH:cliEnv.PATH}});
    if(command.error || command.result?.exitCode !== 0) throw Error(`Isolation command failed: ${JSON.stringify(command.error ?? command.result)} ${stderr}`);
    const elsewhere=await request(4,'command/exec',{cwd:scratch,command:['/bin/sh','-c','cat "$REPO/README.md" >/dev/null && ! cat "$OTHER/README.md" >/dev/null 2>&1 && node --version >/dev/null'],env:{REPO:repo,OTHER:other}});
    if(elsewhere.error || elsewhere.result?.exitCode !== 0) throw Error(`Isolation changed from scratch directory: ${JSON.stringify(elsewhere.error ?? elsewhere.result)}`);
    return {profile:'parcellet', checks:'thread profile, alternate working directory, fixture and scratch read/write, cross-arm, grader, operator, evidence and remote read denial, cross-arm, Git, agent configuration and remote write denial, Node, arm-specific plugin availability, shared home config read denial, node --test', output:command.result.stdout};
  } finally { child.kill(); lines.close(); }
}
