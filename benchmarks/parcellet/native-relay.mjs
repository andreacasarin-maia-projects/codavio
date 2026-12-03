#!/usr/bin/env node
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
const {PARCELLET_REAL_CODEX: binary, PARCELLET_PROFILE_CONFIG: profile, PARCELLET_FIXTURE_ROOT: fixture} = process.env;
if (!binary || !profile || !fixture) throw Error('Isolation relay requires a configured native executable and permission profile.');
const child = spawn(binary, [...process.argv.slice(2), '-c', 'default_permissions="parcellet"', '-c', `permissions.parcellet.filesystem=${profile}`, '-c', 'permissions.parcellet.network.enabled=false'], {cwd:fixture, stdio:['pipe','pipe','inherit'], env:process.env});
const pending = new Set();
const input = createInterface({input:process.stdin});
input.on('line', line => {
  let message; try { message=JSON.parse(line); } catch { child.stdin.write(line+'\n'); return; }
  if (message.method === 'thread/start' || message.method === 'thread/resume') { delete message.params.sandbox; pending.add(message.id); }
  if (message.method === 'turn/start') delete message.params.sandboxPolicy;
  child.stdin.write(JSON.stringify(message)+'\n');
});
input.on('close',()=>child.stdin.end());
createInterface({input:child.stdout}).on('line', line => {
  let message; try { message=JSON.parse(line); } catch { process.stdout.write(line+'\n'); return; }
  if (pending.delete(message.id) && message.result && message.result.activePermissionProfile?.id !== 'parcellet') {
    process.stderr.write('Refusing thread: expected parcellet permission profile.\n'); child.kill(); process.exitCode=1; return;
  }
  process.stdout.write(line+'\n');
});
child.on('exit',(code,signal)=>{ if (signal) process.kill(process.pid,signal); else process.exitCode=code ?? 1; });
