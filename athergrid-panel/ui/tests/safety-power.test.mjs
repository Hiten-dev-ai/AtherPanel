import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), express = require('../../node_modules/express');
const { createSafety, registerSafety, needsSafetyBackup } = require('../dist-server/safety.cjs');
const { registerPower } = require('../dist-server/power.cjs');
const { createTaskStore } = require('../dist-server/tasks.cjs');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'atherpanel-safety-'));
  const server={id:'one',name:'One',dir:path.join(root,'minecraft'),serviceName:'fixture'};
  fs.mkdirSync(server.dir);fs.writeFileSync(path.join(server.dir,'server.properties'),'before');
  t.after(()=>{assert.ok(path.basename(root).startsWith('atherpanel-safety-'));assert.equal(path.dirname(root),os.tmpdir());fs.rmSync(root,{recursive:true,force:true});});
  const d={panelDir:root,getServerDir:()=>server.dir,getServerContext:()=>server,getServersRegistry:()=>[server],isMinecraftRunning:async()=>false,requireAuth:(_req,_res,next)=>next()};
  return {root,server,d};
}
test('A verified full safety archive survives server deletion and includes registry metadata',async t=>{
  const {root,server,d}=fixture(t), safety=createSafety(d);
  const dir=await safety.checkpoint(server,'Before deletion');
  assert.ok(fs.statSync(path.join(dir,'server.tar.gz')).size>0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'metadata.json'))).server.id,'one');
  assert.ok(!path.relative(server.dir,dir).startsWith('data'));
  fs.unlinkSync(path.join(server.dir,'server.properties'));fs.rmdirSync(server.dir);
  assert.ok(fs.existsSync(dir));
  assert.ok(dir.startsWith(root+path.sep));
});
test('A failed backup blocks mutations, resumes saving, and releases the gate',async t=>{
  const {server,d}=fixture(t), calls=[];
  d.isMinecraftRunning=async()=>true;d.executeRcon=async command=>{calls.push(command);return {success:true};};d.safetyExec=async()=>{throw Error('disk full');};
  const safety=createSafety(d),app=express();app.use(express.json());registerSafety(app,d,safety);
  let changed=false;app.post('/api/files/save',(_req,res)=>{changed=true;res.json({success:true});});
  const listener=app.listen(0,'127.0.0.1');await new Promise(r=>listener.once('listening',r));
  try {const response=await fetch(`http://127.0.0.1:${listener.address().port}/api/files/save`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(response.status,409);assert.match((await response.json()).error,/no change was applied/);assert.equal(changed,false);assert.deepEqual(calls,['save-off','save-all flush','save-on']);assert.equal(safety.busy(server.id),false);}finally{await new Promise(r=>listener.close(r));}
});
test('Power returns 202 immediately, waits for mutations, preserves order, skips full backups and reports command errors',async t=>{
  const {root,d}=fixture(t),app=express();app.use(express.json());const safety=createSafety(d),tasks=createTaskStore(root),calls=[];
  const resume=safety.acquire('one');let backups=0,running=false;
  safety.checkpoint=async()=>{backups++;throw Error('Routine power must not archive the server');};
  d.isMinecraftRunning=async()=>running;
  d.powerExec=async(_cmd,args)=>{if(args[1]==='restart')throw Error('systemctl failed');calls.push(args[1]);running=args[1]==='start';};
  registerPower(app,d,safety,tasks,{expectedStop:()=>{},completed:()=>{}});
  const listener=app.listen(0,'127.0.0.1');await new Promise(r=>listener.once('listening',r));const base=`http://127.0.0.1:${listener.address().port}`;
  const post=action=>fetch(base+'/api/server/power',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
  try {
    const one=await post('start');assert.equal(one.status,202);const id=(await one.json()).job.id;
    assert.equal((await (await post('start')).json()).job.id,id);assert.equal((await post('stop')).status,202);assert.deepEqual(calls,[]);
    assert.notEqual((await (await post('start')).json()).job.id,id,'Alternating start/stop/start must preserve the final start');
    resume();let jobs;for(let i=0;i<100;i++){jobs=(await fetch(base+'/api/v2/power/jobs').then(r=>r.json())).jobs;if(jobs.every(j=>j.state==='complete'))break;await sleep(10);}
    assert.deepEqual(calls,['start','stop','start']);assert.equal(jobs.length,3);
    await post('restart');for(let i=0;i<100;i++){jobs=(await fetch(base+'/api/v2/power/jobs').then(r=>r.json())).jobs;if(jobs.at(-1).state==='failed')break;await sleep(10);}
    assert.equal(jobs.at(-1).state,'failed');assert.deepEqual(calls,['start','stop','start']);assert.equal(backups,0);
    assert.ok(tasks.list().some(task=>task.kind==='restart'&&task.state==='failed'));
    await post('start');for(let i=0;i<100;i++){jobs=(await fetch(base+'/api/v2/power/jobs').then(r=>r.json())).jobs;if(jobs.at(-1).state==='complete')break;await sleep(10);}
    assert.deepEqual(calls,['start','stop','start'],'Already running start is a no-op');
  } finally {resume();await new Promise(r=>listener.close(r));}
});
test('Risky route families require backups; read-only requests and index refresh do not',()=>{
  for(const route of ['/api/files/delete','/api/config','/api/worlds/reset-dimension','/api/modrinth/install','/api/backups/restore','/api/v2/identity','/api/players/action'])assert.ok(needsSafetyBackup('POST',route),route);
  assert.ok(needsSafetyBackup('DELETE','/api/servers/one'));
  assert.ok(needsSafetyBackup('POST','/api/v2/console/command',{command:'kill @a'}));
  assert.equal(needsSafetyBackup('POST','/api/v2/console/command',{command:'list'}),false);
  assert.equal(needsSafetyBackup('GET','/api/files/read'),false);
  assert.equal(needsSafetyBackup('POST','/api/plugins/sync-index'),false);
  assert.equal(needsSafetyBackup('POST','/api/server/hardware'),false);
});
