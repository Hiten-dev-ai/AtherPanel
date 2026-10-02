import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url),express=require('../../node_modules/express'),register=require('../dist-server/operations.cjs');
test('Native Hono adapter preserves auth, parsed JSON, identity and stopped-server command restrictions',async()=>{
 const root=mkdtempSync(path.join(tmpdir(),'atherpanel-adapter-')),server={id:'fixture',name:'Fixture',dir:path.join(root,'minecraft'),serviceName:'fixture'};
 mkdirSync(server.dir);writeFileSync(path.join(server.dir,'server.properties'),'motd=Original\n');
 const user={id:'fixture-user',username:'fixture',role:'Admin'},app=express();app.use(express.json());
 const accounts={current:req=>req.headers['x-fixture-auth']==='yes'?user:null};
 register(app,{panelDir:root,accounts,getServerContext:()=>server,getServersRegistry:()=>[server],saveServersRegistry:()=>{},getServerDir:()=>server.dir,resolveSafePath:(relative,base)=>path.resolve(base,relative),isBlockedPath:()=>false,isMinecraftRunning:async()=>false,loadInstalledIndex:()=>({}),requireAuth:(_req,_res,next)=>next()});
 const listener=app.listen(0,'127.0.0.1');await new Promise(resolve=>listener.once('listening',resolve));
 const base=`http://127.0.0.1:${listener.address().port}`,headers={'x-fixture-auth':'yes','x-server-id':'fixture','Content-Type':'application/json'};
 try{
  assert.equal((await fetch(base+'/api/v2/identity')).status,401);
  assert.equal((await fetch(base+'/api/v2/files/search?q=properties')).status,401);
  assert.equal((await fetch(base+'/api/v2/files/search?q=properties',{headers:{...headers,'x-server-id':'missing'}})).status,404);
  const files=await fetch(base+'/api/v2/files/search?q=properties',{headers});
  assert.equal(files.status,200);
  assert.deepEqual((await files.json()).items.map(item=>item.path),['server.properties']);
  assert.equal((await fetch(base+'/api/v2/files/search?q='+ 'x'.repeat(257),{headers})).status,400);
  const result=await fetch(base+'/api/v2/identity',{method:'PATCH',headers,body:JSON.stringify({motd:'Updated fixture'})});assert.equal(result.status,200,await result.text());
  assert.equal(readFileSync(path.join(server.dir,'server.properties'),'utf8'),'motd=Updated fixture\n');
  assert.equal((await fetch(base+'/api/v2/console/command',{method:'POST',headers,body:JSON.stringify({command:'list'})})).status,409);
  assert.equal((await fetch(base+'/api/v2/console/tail',{headers})).status,200);
  const settings=await fetch(base+'/api/v2/email-settings',{method:'PATCH',headers,body:JSON.stringify({smtpHost:'smtp.example.com',smtpPort:587,smtpSecure:false,smtpUsername:'fixture@example.com',smtpPassword:'synthetic-fixture-password',mailFrom:'Fixture <fixture@example.com>'})});assert.equal(settings.status,200,await settings.text());
  assert.ok(!readFileSync(path.join(root,'data/smtp.json'),'utf8').includes('synthetic-fixture-password'));
 }finally{await new Promise(resolve=>listener.close(resolve));if(path.dirname(path.resolve(root))!==path.resolve(tmpdir())||!path.basename(root).startsWith('atherpanel-adapter-'))throw new Error('Unexpected fixture path');rmSync(root,{recursive:true,force:true});}
});
