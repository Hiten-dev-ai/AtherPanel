import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),express=require('../../node_modules/express'),register=require('../dist-server/operations.cjs');
const {needsSafetyBackup}=require('../dist-server/safety.cjs');
test('Read-only console queries skip snapshots after slash/namespace normalization; mutations remain protected',()=>{
  for(const command of ['/tps','spigot:tps','minecraft:list','bukkit:version','whitelist list','time query daytime','gamerule doDaylightCycle','seed'])assert.equal(needsSafetyBackup('POST','/api/v2/console/command',{command}),false,command);
  for(const command of ['whitelist add Player','time set day','gamerule doDaylightCycle false','save-all','/stop','fixture-plugin-action'])assert.equal(needsSafetyBackup('POST','/api/v2/console/command',{command}),true,command);
});
test('Console preserves multiline output, explains silent responses, rejects invalid input and reports RCON failure',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'atherpanel-console-')),server={id:'fixture',name:'Fixture',dir:path.join(root,'server'),serviceName:'fixture'};
  let listener;
  t.after(async()=>{if(listener)await new Promise(r=>listener.close(r));assert.equal(path.dirname(root),os.tmpdir());assert.ok(path.basename(root).startsWith('atherpanel-console-'));fs.rmSync(root,{recursive:true,force:true});});
  fs.mkdirSync(server.dir);fs.mkdirSync(path.join(server.dir,'logs'));fs.writeFileSync(path.join(server.dir,'logs/latest.log'),'[INFO] Initial fixture log\n');
  const app=express();app.use(express.json());const calls=[];
  register(app,{panelDir:root,accounts:{current:()=>({id:'fixture',role:'Admin'})},getServerContext:()=>server,getServersRegistry:()=>[server],getServerDir:()=>server.dir,loadInstalledIndex:()=>({}),resolveSafePath:(relative,base)=>path.resolve(base,relative),isBlockedPath:()=>false,isMinecraftRunning:async()=>true,requireAuth:(_req,_res,next)=>next(),executeRcon:async command=>{calls.push(command);return command==='help' ? {success:false,error:'fixture RCON failure'} : {success:true,response:command==='list'?'First line\nSecond line':''};}});
  listener=app.listen(0,'127.0.0.1');await new Promise(r=>listener.once('listening',r));
  const base='http://127.0.0.1:'+listener.address().port;
  const post=command=>fetch(base+'/api/v2/console/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command})});
  const normal=await post('/list'),output=await normal.json();assert.equal(normal.status,200);assert.equal(output.response,'First line\nSecond line');assert.equal(output.hasOutput,true);assert.equal(calls[0],'list');
  const silent=await post('tps'),empty=await silent.json();assert.equal(empty.response,'');assert.equal(empty.hasOutput,false);assert.match(empty.notice,/returned no text/);
  const failure=await post('help');assert.equal(failure.status,502);assert.equal((await failure.json()).error,'fixture RCON failure');
  const before=calls.length;for(const command of ['list\nstop','list\0stop','list '+'x'.repeat(1000)])assert.equal((await post(command)).status,400);assert.equal(calls.length,before);
  const tail=await (await fetch(base+'/api/v2/console/tail')).json();assert.equal(tail.online,true);assert.deepEqual(tail.lines,['[INFO] Initial fixture log']);
});
