import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gradeFunctional } from './functional.mjs';

// Controlled fixture only; candidate executions need an independently isolated environment.
const cli = `import { readFile, writeFile, rename } from 'node:fs/promises';
const [command,store,...args]=process.argv.slice(2);
try {
 const doc=JSON.parse(await readFile(store,'utf8'));
 const key=s=>s.trim().toLowerCase();
 const validate=s=>{if(typeof s!=='string'||s.trim().length<1||s.trim().length>24) throw Error('invalid label');};
 const save=async()=>{await writeFile(store+'.tmp',JSON.stringify(doc)+'\\n'); await rename(store+'.tmp',store);};
 if(command==='list') console.log(JSON.stringify(doc.parcels));
 else if(command==='add-label') { const [id,label]=args; validate(label); const p=doc.parcels.find(p=>p.id===id); if(!p) throw Error('unknown'); const labels=p.labels||[]; if(labels.some(x=>key(x)===key(label))) throw Error('duplicate'); if(labels.length>=3) throw Error('full'); p.labels=[...labels,label]; await save(); console.log('ok'); }
 else if(command==='apply-labels') { const rows=JSON.parse(await readFile(args[0],'utf8')); if(!Array.isArray(rows)) throw Error('manifest must be array'); let added=0,skipped=0;
 for(const [i,row] of rows.entries()) { try { if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,label'||typeof row.id!=='string') throw Error('invalid row'); validate(row.label); const p=doc.parcels.find(p=>p.id===row.id); if(!p) throw Error('unknown'); const labels=p.labels||[]; if(labels.some(x=>key(x)===key(row.label))) {skipped++; continue;} if(labels.length>=3) throw Error('full'); p.labels=[...labels,row.label]; added++; PARTIAL } catch(e) {throw Error('row '+(i+1)+': '+e.message);} }
 if(added) await save(); console.log('added='+added+' skipped='+skipped);
 } else throw Error('unknown command');
} catch(e) {console.error(e.message); process.exitCode=1;}`;

test('oracle accepts a complete control and rejects partial writes and missing command', async()=>{
 const dir=await mkdtemp(join(tmpdir(),'parcellet-controls-'));
 try {
  await mkdir(join(dir,'bin'));
  const file=join(dir,'bin/parcellet.mjs');
  await writeFile(file,cli.replace('PARTIAL',''));
  const good=await gradeFunctional(dir);
  assert.equal(good.pass,true,JSON.stringify(good.families.filter(f=>f.cases.some(c=>!c.pass))));
  assert.equal(good.score,100);
  await writeFile(file,cli.replace('PARTIAL','await save();'));
  const partial=await gradeFunctional(dir);
  assert.equal(partial.pass,false);
  assert.equal(partial.families.find(f=>f.id==='T3').cases[0].pass,false);
  assert.equal(partial.families.find(f=>f.id==='T4').cases[1].pass,false);
  await writeFile(file,cli.replace("command==='apply-labels'", "command==='unimplemented'").replace('PARTIAL',''));
  const missing=await gradeFunctional(dir);
  assert.equal(missing.pass,false);
  assert.equal(missing.families.find(f=>f.id==='T1').cases[0].pass,false);
  assert.ok(missing.families.find(f=>f.id==='T6').cases.every(c=>!c.pass));
 } finally { await rm(dir,{recursive:true,force:true}); }
});
