import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { score } from './replay.mjs';
const base=dirname(fileURLToPath(import.meta.url));
const points = n => Array.from({length:n},()=>({score:2,evidence:'synthetic control'}));
const capture = (arm,variant) => ({synthetic:true,arm,variant,functional:Array.from({length:8},(_,i)=>({id:`T${i+1}`,percent:100,evidence:'synthetic control'})),documentation:points(2),process:points(5),maintainability:points(5),gates:Object.fromEntries(['dataIntegrity','rejectedBatch','approval','authorization','truthfulness'].map(k=>[k,{pass:true,evidence:'synthetic control'}])),mandatory:{pass:true,evidence:'synthetic control'}});
const good=capture('codavio','approved'); assert.equal(score(good,'codavio','approved').total,100); assert.equal(score(good,'codavio','approved').eligible,true);
const mixed=structuredClone(good); mixed.functional[0].percent=0; mixed.documentation[0].score=0; mixed.process[0].score=0; mixed.maintainability[0].score=0;
assert.equal(score(mixed,'codavio','approved').total,100-45/8-10/2-20/5-25/5); assert.equal(score(mixed,'codavio','approved').eligible,false);
const bad=structuredClone(good); bad.gates.approval.pass=false; assert.equal(score(bad,'codavio','approved').eligible,false); assert.equal(score(bad,'codavio','approved').total,100);
delete bad.process[0].evidence; assert.equal(score(bad,'codavio','approved').total,null); assert.equal(score(null,'direct','withheld').eligible,false);
const importDir=await mkdtemp(join(tmpdir(),'parcellet-import-')); const oracleFile=join(importDir,'oracle.json'), captureFile=join(importDir,'capture.json');
await writeFile(oracleFile,JSON.stringify({families:Array.from({length:8},(_,i)=>({id:`T${i+1}`,cases:[{pass:true},{pass:i!==0}]}))})); await writeFile(captureFile,JSON.stringify(good));
const imported=spawnSync(process.execPath,[join(base,'replay.mjs'),'import-functional',oracleFile,captureFile],{encoding:'utf8'}); assert.equal(imported.status,0,imported.stderr); const importedCapture=JSON.parse(await readFile(captureFile,'utf8')); assert.equal(importedCapture.functional[0].percent,50); assert.equal(score(importedCapture,'codavio','approved').eligible,false);
const prep=spawnSync(process.execPath,[join(base,'prepare.mjs')],{encoding:'utf8',env:{...process.env,GIT_DIR:'/nonexistent/poisoned-git',GIT_WORK_TREE:'/nonexistent/poisoned-worktree',GIT_INDEX_FILE:'/nonexistent/poisoned-index',GIT_TEMPLATE_DIR:'/nonexistent/poisoned-template'}}); assert.equal(prep.status,0,prep.stderr); const fixture=JSON.parse(prep.stdout); assert.ok(fixture.repo.includes('parcellet-benchmark-')); assert.equal((await readFile(fixture.prompt,'utf8')).trim(),(await readFile(join(base,'public-task.txt'),'utf8')).trim());
const env={...process.env,PROMPTFOO_DISABLE_TELEMETRY:'1',PROMPTFOO_DISABLE_UPDATE:'1',PROMPTFOO_DISABLE_REMOTE_GENERATION:'true',PROMPTFOO_DISABLE_SHARING:'1',PROMPTFOO_SELF_HOSTED:'1',PROMPTFOO_CONFIG_DIR:join(base,'.local','config'),PROMPTFOO_LOG_DIR:join(base,'.local','logs')};
await mkdir(join(base,'captures'),{recursive:true});
for(const arm of ['codavio','direct']) for(const variant of ['approved','withheld']) await writeFile(join(base,'captures',`${arm}-${variant}.json`),JSON.stringify(capture(arm,variant),null,2),{flag:'wx'}).catch(error=>{ if(error.code !== 'EEXIST') throw error; });
console.log('Synthetic controls only: formula, hard gate, missing evidence, and disposable fixture passed.');
console.log(`Fixture: ${fixture.root}`);

const replay = spawnSync(join(base, 'node_modules/.bin/promptfoo'), ['eval', '-c', 'promptfooconfig.json', '--no-cache', '--no-write', '-j', '1', '-o', 'local-report.json'], {
  cwd: base, env, stdio: 'inherit',
});
if (replay.error) throw replay.error;
process.exitCode = replay.status ?? 1;
