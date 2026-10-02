import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import AdmZip from 'adm-zip';
const require=createRequire(import.meta.url),express=require('../../node_modules/express'),exec=promisify(execFile);
const {createSafety}=require('../dist-server/safety.cjs');
const {registerBackups,validateBackupEntries}=require('../dist-server/backups.cjs');
const {createTaskStore}=require('../dist-server/tasks.cjs');
const {recommendedJava,installedJava,ensureJava,prepareJava,managedProperties}=require('../dist-server/java-runtime.cjs');
const {syncInstalledIndex,needsIndex}=require('../dist-server/extension-index.cjs');
const {registerPower}=require('../dist-server/power.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'atherpanel-repair-test-'));
  const server={id:'fixture',name:'Fixture',dir:path.join(root,'minecraft'),serviceName:'fixture',software:'Paper',version:'1.19.2',port:25567,rconPort:25577,rconPassword:'fixture-only'};
  fs.mkdirSync(server.dir);fs.writeFileSync(path.join(server.dir,'server.properties'),'motd=before\nserver-port=25567\n');fs.writeFileSync(path.join(server.dir,'server.jar'),'jar');
  t.after(()=>{assert.equal(path.dirname(root),os.tmpdir());assert.ok(path.basename(root).startsWith('atherpanel-repair-test-'));fs.rmSync(root,{recursive:true,force:true});});
  const d={panelDir:root,getServerDir:()=>server.dir,getServerContext:()=>server,getServersRegistry:()=>[server],getSoftwareState:()=>server,isMinecraftRunning:async()=>false,requireAuth:(_req,_res,next)=>next()};
  return {root,server,d};
}
async function mirrorExec(command,args){
  assert.equal(command,'rsync');
  const source=args.at(-2),target=args.at(-1);
  assert.ok(args.includes('--modify-window=-1'));
  assert.ok(!args.some(arg=>arg==='--link-dest='+source),'Never hardlink to mutable live files');
  await fs.promises.cp(source,target,{recursive:true,preserveTimestamps:true,filter:file=>!['backups','logs'].includes(path.basename(file))});
  return {stdout:''};
}
async function terminal(tasks,id){for(let i=0;i<500;i++){const task=tasks.list().find(task=>task.id===id);if(['complete','failed'].includes(task.state))return task;await sleep(10);}throw Error('Task did not settle');}
test('FIFO gate hands each waiter exclusive ownership and preserves complete before-images',async t=>{
  const {server,d}=fixture(t);d.safetyExec=mirrorExec;const safety=createSafety(d),order=[];
  const release=safety.acquire(server.id);
  const jobs=[1,2,3].map(async number=>{const done=await safety.lock(server.id);order.push(number);await sleep(3);done();});
  release();await Promise.all(jobs);assert.deepEqual(order,[1,2,3]);assert.equal(safety.busy(server.id),false);
  const first=await safety.checkpoint(server,'before first edit');
  fs.writeFileSync(path.join(server.dir,'server.properties'),'motd=after\n');
  const second=await safety.checkpoint(server,'before second edit');
  assert.match(fs.readFileSync(path.join(first,'server/server.properties'),'utf8'),/motd=before/);
  assert.match(fs.readFileSync(path.join(second,'server/server.properties'),'utf8'),/motd=after/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(second,'metadata.json'))).complete,true);
});
test('Full backups include root configuration and custom worlds, release the compression gate, and restore exact files',async t=>{
  const {root,server,d}=fixture(t);d.safetyExec=mirrorExec;
  for(const file of ['SMP2/level.dat','plugins/Example/config.yml','ops.json']){fs.mkdirSync(path.dirname(path.join(server.dir,file)),{recursive:true});fs.writeFileSync(path.join(server.dir,file),'original-'+file);}
  const safety=createSafety(d),tasks=createTaskStore(root),app=express();app.use(express.json());let restored=false;
  d.backupExec=async(command,args,options)=>{
    if(args.includes('-I')){assert.equal(safety.busy(server.id),false,'Compression must not hold the server gate');if(process.platform==='win32')args=['-czf',...args.slice(3)];}
    return exec(command,args,options);
  };
  registerBackups(app,d,safety,tasks,()=>restored=true);
  const listener=app.listen(0,'127.0.0.1');await new Promise(resolve=>listener.once('listening',resolve));t.after(()=>new Promise(resolve=>listener.close(resolve)));
  const post=async(action,body={})=>{const response=await fetch(`http://127.0.0.1:${listener.address().port}/api/backups/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(response.status,202);return response.json();};
  const queued=await post('create'),done=await terminal(tasks,queued.task.id);assert.equal(done.state,'complete',done.detail);
  const name=fs.readdirSync(path.join(server.dir,'backups')).find(name=>name.endsWith('.tar.gz'));
  const listing=await exec('tar',['-tzf',path.join(server.dir,'backups',name)]);
  for(const entry of ['server.jar','server.properties','ops.json','SMP2/level.dat','plugins/Example/config.yml'])assert.ok(listing.stdout.includes(entry),entry);
  fs.writeFileSync(path.join(server.dir,'ops.json'),'changed');fs.writeFileSync(path.join(server.dir,'new-only.txt'),'new');fs.unlinkSync(path.join(server.dir,'SMP2/level.dat'));
  const restore=await post('restore',{name}),result=await terminal(tasks,restore.task.id);assert.equal(result.state,'complete',result.detail);
  assert.equal(restored,true);assert.equal(fs.readFileSync(path.join(server.dir,'ops.json'),'utf8'),'original-ops.json');assert.equal(fs.existsSync(path.join(server.dir,'new-only.txt')),false);
  assert.ok(fs.existsSync(path.join(server.dir,'SMP2/level.dat')));assert.ok(fs.existsSync(path.join(server.dir,'backups',name)));
  assert.ok(fs.existsSync(path.join(server.dir+'.pre-restore-'+restore.task.id,'new-only.txt')));
});
test('Restore rejects traversal, symlinks and special files before extraction',()=>{
  assert.throws(()=>validateBackupEntries('../world/level.dat\n','-rw-r--r-- x'),/unsafe/);
  assert.throws(()=>validateBackupEntries('/tmp/server.properties\n','-rw-r--r-- x'),/unsafe/);
  assert.throws(()=>validateBackupEntries('./link\n','lrwxrwxrwx x'),/links/);
});
test('Java selection matches old/current server versions and installs missing runtimes once',async t=>{
  const {root,d}=fixture(t);d.javaDirectory=path.join(root,'jvm');fs.mkdirSync(d.javaDirectory);let calls=0;
  const install=major=>{const home=path.join(d.javaDirectory,'java-'+major);fs.mkdirSync(path.join(home,'bin'),{recursive:true});fs.writeFileSync(path.join(home,'release'),`JAVA_VERSION="${major}.0.1"\n`);fs.writeFileSync(path.join(home,'bin/java'),'fixture',{mode:0o755});};
  assert.equal(recommendedJava('1.19.2'),17);assert.equal(recommendedJava('1.21.11'),21);assert.equal(recommendedJava('26.2'),25);assert.equal(recommendedJava('1.16.5','Forge'),8);assert.throws(()=>recommendedJava('latest'));
  d.javaExec=async(_command,args)=>{calls++;assert.ok(args.includes('openjdk-17-jre-headless'));await sleep(10);install(17);};
  const runtimes=await Promise.all([ensureJava('1.19.2','Paper',d),ensureJava('1.19.2','Paper',d)]);
  assert.equal(calls,1);assert.equal(runtimes[0].major,17);assert.equal(installedJava(d.javaDirectory).length,1);
  await ensureJava('1.19.2','Paper',d);assert.equal(calls,1);
});
test('Per-server Java pinning preserves hardware flags and backs up the previous unit',async t=>{
  const {root,server,d}=fixture(t);d.javaDirectory=path.join(root,'jvm');d.javaUnitDirectory=path.join(root,'units');
  const home=path.join(d.javaDirectory,'java-17');fs.mkdirSync(path.join(home,'bin'),{recursive:true});fs.writeFileSync(path.join(home,'release'),'JAVA_VERSION="17.0.1"\n');fs.writeFileSync(path.join(home,'bin/java'),'fixture',{mode:0o755});fs.mkdirSync(d.javaUnitDirectory);
  const unit=path.join(d.javaUnitDirectory,'fixture.service'),original='[Service]\nCPUQuota=400%\nExecStart=/usr/local/bin/java -Xms4G -Xmx6G -XX:ActiveProcessorCount=4 -jar server.jar nogui\n';fs.writeFileSync(unit,original);
  d.javaExec=async(_command,args)=>{if(args[0]==='cp')fs.copyFileSync(args[2],args[3]);return {stdout:''};};
  await prepareJava(server,d);const updated=fs.readFileSync(unit,'utf8');assert.ok(updated.includes(home+path.sep+'bin'+path.sep+'java'));assert.ok(updated.includes('-Xms4G -Xmx6G -XX:ActiveProcessorCount=4'));assert.ok(updated.includes('CPUQuota=400%'));
  const directory=path.join(root,'data/java-unit-backups');assert.equal(fs.readFileSync(path.join(directory,fs.readdirSync(directory)[0]),'utf8'),original);
  const properties=managedProperties('motd=keep\nserver-port=25456\nenable-rcon=false\n',server);assert.ok(properties.includes('motd=keep'));assert.ok(properties.includes('server-port=25567'));assert.ok(properties.includes('enable-rcon=true'));assert.ok(properties.includes('rcon.port=25577'));
});
test('Imported JARs gain verified icons, changed binaries are rehashed, and deleted files are pruned',async t=>{
  const {server}=fixture(t),dir=path.join(server.dir,'plugins');fs.mkdirSync(dir);
  const write=(version)=>{const zip=new AdmZip();zip.addFile('plugin.yml',Buffer.from(`name: Example\nversion: ${version}\n`));fs.writeFileSync(path.join(dir,'odd-file.jar'),zip.toBuffer());};
  write('1.0');let hashes=0;
  const fetcher=async url=>{if(String(url).includes('version_files')){hashes++;const sha=crypto.createHash('sha1').update(fs.readFileSync(path.join(dir,'odd-file.jar'))).digest('hex');return Response.json({[sha]:{project_id:'example',id:'version',version_number:'publisher'}});}return Response.json([{id:'example',slug:'example',title:'Example',icon_url:'https://cdn.modrinth.com/example.png'}]);};
  const one=await syncInstalledIndex(dir,false,false,{fetch:fetcher});assert.equal(one.byFilename['odd-file.jar'].iconUrl,'https://cdn.modrinth.com/example.png');assert.equal(one.byFilename['odd-file.jar'].verifiedOnModrinth,true);assert.equal(needsIndex(dir,['odd-file.jar'],one),false);
  await syncInstalledIndex(dir,false,false,{fetch:fetcher});assert.equal(hashes,1);
  await sleep(10);write('2.0');const two=await syncInstalledIndex(dir,false,false,{fetch:fetcher});assert.equal(hashes,2);assert.notEqual(two.byFilename['odd-file.jar'].sha1,one.byFilename['odd-file.jar'].sha1);
  fs.unlinkSync(path.join(dir,'odd-file.jar'));const empty=await syncInstalledIndex(dir,false,false,{fetch:fetcher});assert.deepEqual(empty.items,{});assert.deepEqual(empty.byFilename,{});
});
test('Unverified name matches show an icon without claiming a verified release; ambiguous names stay custom',async t=>{
  const {server}=fixture(t),dir=path.join(server.dir,'plugins');fs.mkdirSync(dir);const zip=new AdmZip();zip.addFile('plugin.yml',Buffer.from('name: Example\nversion: 1.0\n'));fs.writeFileSync(path.join(dir,'example.jar'),zip.toBuffer());
  let ambiguous=false;const fetcher=async url=>String(url).includes('search?')?Response.json({hits:[{project_id:'one',title:'Example',slug:'example',icon_url:'https://cdn.modrinth.com/one.png'},...(ambiguous?[{project_id:'two',title:'Example'}]:[])]}):Response.json({});
  const one=await syncInstalledIndex(dir,false,false,{fetch:fetcher});assert.equal(one.byFilename['example.jar'].source,'name-match');assert.equal(one.byFilename['example.jar'].verifiedOnModrinth,false);assert.ok(one.byFilename['example.jar'].iconUrl);
  ambiguous=true;const two=await syncInstalledIndex(dir,false,true,{fetch:fetcher});assert.equal(two.byFilename['example.jar'].projectId,null);
});
test('Startup failures produce failed jobs rather than a false started notification',async t=>{
  const {root,d}=fixture(t),app=express();app.use(express.json());const tasks=createTaskStore(root),events=[];
  d.preparePower=async()=>{};d.powerExec=async()=>{};d.powerReady=async()=>{throw Error('Minecraft exited during startup');};
  registerPower(app,d,createSafety(d),tasks,{expectedStop(){},completed(){events.push('complete');}});
  const listener=app.listen(0,'127.0.0.1');await new Promise(resolve=>listener.once('listening',resolve));t.after(()=>new Promise(resolve=>listener.close(resolve)));
  const response=await fetch(`http://127.0.0.1:${listener.address().port}/api/server/power`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"start"}'});assert.equal(response.status,202);const data=await response.json();
  const task=await terminal(tasks,tasks.list()[0].id);assert.equal(task.state,'failed');assert.match(task.detail,/exited/);assert.deepEqual(events,[]);assert.ok(data.job.id);
});
