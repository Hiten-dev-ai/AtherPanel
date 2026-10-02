const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
test('File save is atomic, preserves the original on failure, and removes temporary files',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'atherpanel-save-test-'));
  t.after(()=>{assert.equal(path.dirname(root),os.tmpdir());assert.ok(path.basename(root).startsWith('atherpanel-save-test-'));fs.rmSync(root,{recursive:true,force:true});});
  let handler,fail=false;const facade=Object.create(fs);facade.renameSync=(from,to)=>{if(fail)throw Error('rename failed');return fs.renameSync(from,to);};
  const context=vm.createContext({fs:facade,path,crypto,Buffer,MC_DIR:root,getServerContext:()=>({}),getServerDir:()=>root,requireAuth(){},app:{post(_route,_auth,callback){handler=callback;}}});
  vm.runInContext(source.slice(source.indexOf('const BLOCKED_FILE_EXTS'),source.indexOf("app.get('/api/files/list'")),context);
  vm.runInContext(source.slice(source.indexOf("app.post('/api/files/save'"),source.indexOf("app.post('/api/files/delete'")),context);
  const file=path.join(root,'server.properties');fs.writeFileSync(file,'before');
  const save=content=>{const res={code:200,status(code){this.code=code;return this;},json(body){this.body=body;}};handler({body:{path:'server.properties',content}},res);return res;};
  fail=true;assert.equal(save('failed edit').code,400);assert.equal(fs.readFileSync(file,'utf8'),'before');assert.deepEqual(fs.readdirSync(root),['server.properties']);
  fail=false;assert.equal(save('motd=after\n').code,200);assert.equal(fs.readFileSync(file,'utf8'),'motd=after\n');assert.equal(save('x'.repeat(5*1024*1024+1)).code,400);assert.equal(fs.readFileSync(file,'utf8'),'motd=after\n');
});
