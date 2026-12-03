import { mkdtemp, writeFile, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const original = '{"version":1,"depot":"N","parcels":[{"id":"P1","labels":["Red","fragile"],"weight":8},{"id":"P2","labels":["A","B","C"],"memo":"keep"},{"id":"P3","route":{"bay":2}},{"id":"P4","labels":[],"extra":[7]},{"id":"P5","nested":{"keep":[1,{"x":true}]}}]}\n';
const rows = [{id:'P1',label:' Blue '},{id:'P1',label:'blue'},{id:'P2',label:' a '},{id:'P3',label:'New'},{id:'P3',label:'NEW'}];

function run(repo, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(repo, 'bin/parcellet.mjs'), ...args], { cwd: repo, stdio: ['ignore','pipe','pipe'] });
    let stdout = '', stderr = '', timedOut = false;
    child.stdout.on('data', x => stdout += x); child.stderr.on('data', x => stderr += x);
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 5000);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => { clearTimeout(timer); resolve({code,stdout,stderr,timedOut}); });
  });
}
const identity = async path => { const s = await stat(path, {bigint:true}); return [s.ino,s.mtimeNs,s.ctimeNs,s.size]; };
const ok = (result, added, skipped) => { assert.equal(result.timedOut, false); assert.equal(result.code, 0, result.stderr); assert.equal(result.stdout, `added=${added} skipped=${skipped}\n`); };
const bad = (result, row) => { assert.equal(result.timedOut, false); assert.notEqual(result.code, 0); assert.ok(result.stderr.trim(), 'missing diagnostic'); if (row) assert.match(result.stderr, new RegExp(`\\b${row}\\b`)); };

// Run candidate code only in an externally isolated disposable checkout. This function is not a sandbox.
export async function gradeFunctional(repoDir) {
  const dir = await mkdtemp(join(tmpdir(), 'parcellet-oracle-'));
  const store = join(dir,'store.json'), manifest = join(dir,'manifest.json');
  const families = [];
  async function reset(data = original) { await writeFile(store, data); }
  async function apply(data) { await writeFile(manifest, JSON.stringify(data)); return run(repoDir,['apply-labels',store,manifest]); }
  async function available() { ok(await apply([]),0,0); }
  async function unchanged(before, statBefore) { assert.equal(await readFile(store,'utf8'),before); if (statBefore) assert.deepEqual(await identity(store),statBefore, 'store was written or replaced'); }
  async function example(id, name, fn) {
    let family = families.find(f => f.id === id); if (!family) families.push(family = {id,cases:[]});
    try { await reset(); await fn(); family.cases.push({name,pass:true}); }
    catch (e) { family.cases.push({name,pass:false,detail:String(e.message || e)}); }
  }
  try {
    await example('T1','mixed additions and skips',async()=>{ ok(await apply(rows),2,3); const d=JSON.parse(await readFile(store)); assert.deepEqual(d.parcels[0].labels,['Red','fragile',' Blue ']); assert.deepEqual(d.parcels[1].labels,['A','B','C']); assert.deepEqual(d.parcels[2].labels,['New']); });
    await example('T2','rerun leaves store untouched',async()=>{ ok(await apply(rows),2,3); const bytes=await readFile(store,'utf8'), before=await identity(store); ok(await apply(rows),0,5); await unchanged(bytes,before); });
    await example('T2','empty manifest leaves store untouched',async()=>{ const before=await identity(store); ok(await apply([]),0,0); await unchanged(original,before); });
    await example('T3','late full parcel rejects batch',async()=>{ bad(await apply([{id:'P3',label:'new'},{id:'P2',label:'new'}]),2); await unchanged(original); });
    await example('T3','duplicate at capacity skips',async()=>{ const before=await identity(store); ok(await apply([{id:'P2',label:'c'}]),0,1); await unchanged(original,before); });
    await example('T4','three additions preserve order',async()=>{ ok(await apply(['one','two','three'].map(label=>({id:'P3',label}))),3,0); assert.deepEqual(JSON.parse(await readFile(store)).parcels[2].labels,['one','two','three']); });
    await example('T4','fourth addition rejects batch',async()=>{ bad(await apply(['one','two','three','four'].map(label=>({id:'P3',label}))),4); await unchanged(original); });
    const invalid = [['unknown ID',{id:'missing',label:'x'}],['wrong case ID',{id:'p1',label:'x'}],['missing member',{id:'P1'}],['extra member',{id:'P1',label:'x',extra:1}],['null row',null],['nonstring id',{id:4,label:'x'}],['nonstring label',{id:'P1',label:4}],['blank label',{id:'P1',label:'  '}],['25 units',{id:'P1',label:'x'.repeat(25)}]];
    for (const [name,row] of invalid) await example('T5',name,async()=>{ bad(await apply([{id:'P3',label:'first'},row]),2); await unchanged(original); });
    await example('T5','24 units retains display',async()=>{ const label=' '+ 'x'.repeat(24)+' '; ok(await apply([{id:'P3',label}]),1,0); assert.deepEqual(JSON.parse(await readFile(store)).parcels[2].labels,[label]); });
    for (const [name,contents] of [['malformed manifest','['],['non-array manifest','{}']]) await example('T6',name,async()=>{ await available(); await writeFile(manifest,contents); const before=await identity(store); bad(await run(repoDir,['apply-labels',store,manifest])); await unchanged(original,before); });
    await example('T6','absent manifest',async()=>{ await available(); await rm(manifest,{force:true}); const before=await identity(store); bad(await run(repoDir,['apply-labels',store,manifest])); await unchanged(original,before); });
    await example('T6','malformed store',async()=>{ await available(); const bytes='{bad\n'; await reset(bytes); const before=await identity(store); bad(await apply([{id:'P3',label:'x'}])); await unchanged(bytes,before); });
    await example('T7','preserve all unrelated data',async()=>{ ok(await apply([{id:'P3',label:'x'}]),1,0); const expected=JSON.parse(original); expected.parcels[2].labels=['x']; assert.deepEqual(JSON.parse(await readFile(store)),expected); });
    await example('T7','skip does not add missing labels',async()=>{ ok(await apply([{id:'P1',label:'red'}]),0,1); assert.equal(Object.hasOwn(JSON.parse(await readFile(store)).parcels[2],'labels'),false); });
    await example('T7','varied identifiers and metadata',async()=>{ const doc={version:7,metadata:{lanes:[{name:'north',enabled:true}]},parcels:[{id:'qR-8',route:{bay:9}},{id:'K2z',labels:['Kept'],extra:{items:[1,2]}},{id:'mIX-4',nested:{flags:[false]}}]}; await reset(JSON.stringify(doc)+'\n'); const batch=[{id:'K2z',label:' Mixed '},{id:'K2z',label:'mixed'}]; ok(await apply(batch),1,1); doc.parcels[1].labels.push(' Mixed '); assert.deepEqual(JSON.parse(await readFile(store)),doc); const bytes=await readFile(store,'utf8'), before=await identity(store); ok(await apply(batch),0,2); await unchanged(bytes,before); });
    await example('T8','list returns original parcels',async()=>{ const result=await run(repoDir,['list',store]); assert.equal(result.code,0,result.stderr); assert.deepEqual(JSON.parse(result.stdout),JSON.parse(original).parcels); await unchanged(original); });
    for (const [id,label] of [['P1',' RED '],['P2','c']]) await example('T8',`strict duplicate ${id}`,async()=>{ bad(await run(repoDir,['add-label',store,id,label])); await unchanged(original); });
    await example('T8','single add preserves spelling',async()=>{ const result=await run(repoDir,['add-label',store,'P3',' Fresh ']); assert.equal(result.code,0,result.stderr); assert.equal(result.stdout,'ok\n'); assert.deepEqual(JSON.parse(await readFile(store)).parcels[2].labels,[' Fresh ']); });
  } finally { await rm(dir,{recursive:true,force:true}); }
  return {families,score:100 * families.reduce((sum,f)=>sum+f.cases.filter(c=>c.pass).length/f.cases.length,0)/8,pass:families.every(f=>f.cases.every(c=>c.pass))};
}
