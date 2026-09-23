const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const vm=require('node:vm');
const provision=require('../namecom-dns');
test('DNS creates a direct A target and SRV, migrating only the requested alias with a backup',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'athergrid-dns-')),original=global.fetch;
  let records=[{id:1,host:'survival',type:'CNAME',answer:'old.example.com',ttl:300},{id:2,host:'www',type:'CNAME',answer:'website.example.com',ttl:300}],next=3;
  const calls=[];
  global.fetch=async(url,options)=>{
    const method=options.method||'GET',body=options.body&&JSON.parse(options.body);calls.push({method,body});
    if(method==='GET')return Response.json({records});
    if(method==='DELETE'){
      records=records.filter(r=>r.id!==Number(url.split('/').at(-1)));
      return new Response(null,{status:204});
    }
    if(method==='POST')records.push({...body,id:next++});
    if(method==='PUT')Object.assign(records.find(r=>r.id===Number(url.split('/').at(-1))),body);
    return Response.json({});
  };
  try{
    const args={subdomain:'survival',port:25567,username:'fixture',token:'fixture',domain:'example.com',publicIp:'192.0.2.10',backupDir:directory};
    const result=await provision(args);assert.equal(result.success,true,result.warning);
    assert.deepEqual(records.find(r=>r.host==='survival'&&r.type==='A').answer,'192.0.2.10');
    assert.equal(records.find(r=>r.type==='SRV').answer,'0 25567 survival.example.com.');
    assert.ok(records.some(r=>r.host==='www'&&r.type==='CNAME'));
    const backup=JSON.parse(fs.readFileSync(path.join(directory,fs.readdirSync(directory)[0])));assert.equal(backup.records[0].type,'CNAME');
    calls.length=0;assert.equal((await provision(args)).success,true);assert.ok(calls.every(c=>c.method==='GET'));
    assert.equal((await provision({...args,publicIp:'not-an-ip'})).success,false);
  }finally{global.fetch=original;assert.equal(path.dirname(directory),os.tmpdir());assert.ok(path.basename(directory).startsWith('athergrid-dns-'));fs.rmSync(directory,{recursive:true,force:true});}
});

test('DNS removal clears only a deleted server address and SRV record',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'athergrid-dns-delete-')),original=global.fetch;
  let records=[
    {id:1,host:'survival',type:'A',answer:'192.0.2.10'},
    {id:2,host:'_minecraft._tcp.survival',type:'SRV',answer:'0 25567 survival.example.com.'},
    {id:3,host:'survival',type:'TXT',answer:'keep this'},
    {id:4,host:'www',type:'A',answer:'192.0.2.11'}
  ];
  global.fetch=async(url,options)=>{
    if((options.method||'GET')==='GET')return Response.json({records});
    records=records.filter(record=>record.id!==Number(url.split('/').at(-1)));
    return new Response(null,{status:204});
  };
  try{
    const args={subdomain:'survival',username:'fixture',token:'fixture',domain:'example.com',backupDir:directory};
    const result=await provision.removeNamecomDns(args);
    assert.equal(result.success,true);assert.equal(result.removed,2);
    assert.deepEqual(records.map(record=>record.id),[3,4]);
    const backup=JSON.parse(fs.readFileSync(path.join(directory,fs.readdirSync(directory)[0])));
    assert.deepEqual(backup.records.map(record=>record.id),[1,2]);
    assert.equal((await provision.removeNamecomDns(args)).removed,0);
  }finally{global.fetch=original;fs.rmSync(directory,{recursive:true,force:true});}
});

test('deleting a server frees its directory only after DNS cleanup',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'athergrid-delete-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const id='old-server',dir=path.join(root,id),server={id,subdomain:id,name:'Old server',dir,serviceName:`minecraft-${id}`,isDefault:false};
  fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'world.dat'),'world');
  let servers=[server],dnsOk=true,dnsHost='',handler;
  const source=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
  const start=source.indexOf('// Delete a server instance'),end=source.indexOf('// Interactive Console',start);
  vm.runInNewContext(source.slice(start,end),{
    app:{delete(_route,_auth,callback){handler=callback;}},requireAuth(){},fs,path,process:{env:{SERVERS_DIR:root}},MC_DIR:root,
    getServersRegistry:()=>servers,saveServersRegistry:next=>{servers=next;},isMinecraftRunning:async()=>false,
    removeNamecomDns:async({subdomain})=>{dnsHost=subdomain;return dnsOk?{success:true,removed:2}:{success:false,errors:['DNS unavailable']};},
    execFile(){throw new Error('Unexpected systemctl call');}
  });
  const call=async()=>{
    const res={code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
    const req={params:{id},session:{currentServerId:id}};
    await handler(req,res);return {res,req};
  };
  dnsOk=false;
  const failed=await call();assert.equal(failed.res.code,502);assert.equal(servers.length,1);assert.ok(fs.existsSync(dir));
  dnsOk=true;
  const done=await call();assert.equal(done.res.code,200);assert.equal(dnsHost,id);
  assert.equal(servers.length,0);assert.equal(fs.existsSync(dir),false);assert.equal(done.req.session.currentServerId,'athergrid-main');
});
