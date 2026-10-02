const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const functions=source.slice(source.indexOf('function cleanMcColors('),source.indexOf('// JVM Memory Allocation'));
function fixture(responses){
  const calls=[],client={send:async command=>{calls.push(command);const response=responses.shift();if(response instanceof Error)throw response;return response;},end:async()=>calls.push('end')};
  const context={Rcon:{connect:async()=>client},RCON_HOST:'127.0.0.1',RCON_PORT:25575,RCON_PASSWORD:'fixture'};
  vm.runInNewContext(functions+'\nthis.run=executeRcon;',context);
  return {calls,run:context.run};
}
test('Empty plugin TPS response falls back to the built-in command on the same connection',async()=>{
  const {calls,run}=fixture(['','§6TPS from last 1m, 5m, 15m: §a19.9, §a20.0, §a20.0\n']);
  const result=await run('tps');assert.equal(result.success,true);assert.equal(result.response,'TPS from last 1m, 5m, 15m: 19.9, 20.0, 20.0');assert.deepEqual(calls,['tps','spigot:tps','end']);
});
test('Real TPS output is preserved and silent commands are not repeated',async()=>{
  const actual=fixture(['TPS from last 1m, 5m, 15m: 18.0, 19.0, 20.0']);assert.equal((await actual.run('tps')).success,true);assert.deepEqual(actual.calls,['tps','end']);
  const silent=fixture(['']);assert.equal((await silent.run('fixture-silent')).response,'');assert.deepEqual(silent.calls,['fixture-silent','end']);
  const unsupported=fixture(['','Unknown command.']);assert.equal((await unsupported.run('/tps')).response,'');
});
test('RCON failure remains an error and closes its connection',async()=>{
  const {calls,run}=fixture([new Error('fixture timeout')]);const result=await run('list');assert.equal(result.success,false);assert.equal(result.error,'fixture timeout');assert.deepEqual(calls,['list','end']);
});
